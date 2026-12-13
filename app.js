/* Hold'em Coach UI */
(function () {
  'use strict';
  const PK = window.PK;
  const KEY = 'holdemcoach.v1';
  const START = 200; // 100 big blinds
  const $ = (id) => document.getElementById(id);

  const BOT_NAMES = ['Ava', 'Marco', 'Priya', 'Deshawn', 'Lena', 'Hugo', 'Mei', 'Tomas', 'Nadia', 'Oscar', 'Ruth', 'Kofi', 'Ines', 'Jasper', 'Yuki', 'Bram', 'Selma', 'Dante', 'Freya', 'Omar'];
  const STYLE_KEYS = ['rock', 'tag', 'lag', 'station', 'tag', 'maniac'];

  const SEAT_POS = [[50, 87], [13, 63], [13, 26], [50, 9], [87, 26], [87, 63]];
  const BET_POS = [[50, 67], [29, 59], [29, 35], [50, 25], [71, 35], [71, 59]];
  const DEALER_POS = [[31, 80], [22, 48], [26, 14], [67, 8], [74, 14], [81, 52]];

  // ---------- saved state ----------
  const defaults = {
    settings: { coach: 'after', pause: true, speed: 'normal', showFolded: false, fourColor: true },
    players: null, button: 0,
    stats: newStats(), mistakes: [], lastHand: null, reloads: 0
  };
  function newStats() {
    return { hands: 0, net: 0, vpip: 0, pfr: 0, won: 0, showdowns: 0, sdWon: 0, decisions: 0, good: 0, close: 0, mistake: 0, leaks: {}, cost: 0, since: Date.now() };
  }
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { S = null; }
  if (!S) S = JSON.parse(JSON.stringify(defaults));
  S.settings = Object.assign({}, defaults.settings, S.settings || {});
  S.stats = Object.assign(newStats(), S.stats || {});
  S.mistakes = S.mistakes || [];
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ } }

  function newBot(exclude) {
    const used = new Set(exclude || []);
    const free = BOT_NAMES.filter((n) => !used.has(n));
    const name = free[Math.floor(Math.random() * free.length)] || 'Bot';
    const style = STYLE_KEYS[Math.floor(Math.random() * STYLE_KEYS.length)];
    return { name, stack: START, style };
  }
  if (!S.players || S.players.length !== 6) {
    S.players = [{ name: 'You', stack: START, isHero: true }];
    for (let i = 1; i < 6; i++) S.players.push(newBot(S.players.map((p) => p.name)));
    S.button = Math.floor(Math.random() * 6);
  }

  const table = new PK.Table({ sb: 1, bb: 2, players: S.players.map((p) => ({ name: p.name, stack: p.stack, isHero: !!p.isHero, style: p.style })), button: S.button });
  table.handNo = 0;
  const HERO = 0;

  // ---------- per-hand state ----------
  let analysis = null; // analysis for the hero's current decision
  let decisions = []; // graded hero decisions this hand
  let lastVerdict = null;
  let waitingGotIt = false;
  let hintShown = false;
  let botTimer = null;
  let prevBoardLen = 0;
  let sizing = null;

  const delay = () => ({ slow: 1100, normal: 650, fast: 250 }[S.settings.speed] || 650);

  // ---------- rendering helpers ----------
  const SUIT_CLASS = ['s', 'h', 'd', 'c'];
  function cardHTML(c, size, extra) {
    if (c == null) return '<div class="card ' + (size || '') + ' slot"></div>';
    if (c === 'back') return '<div class="card ' + (size || '') + ' back"></div>';
    const r = PK.RANKS[PK.rankOf(c) - 2];
    const s = PK.suitOf(c);
    const cls = S.settings.fourColor ? SUIT_CLASS[s] : (s === 1 || s === 2 ? 'h' : 's');
    return '<div class="card ' + (size || '') + ' ' + cls + ' ' + (extra || '') + '"><span class="r">' + (r === 'T' ? '10' : r) + '</span><span class="s">' + PK.SUIT_SYM[s] + '</span></div>';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])); }
  const pct = (x) => Math.round(x * 100) + '%';

  function render() {
    const t = table;
    const active = !t.over;
    // seats
    let html = '';
    const winners = t.result ? t.result.winners.map((w) => w.i) : [];
    t.players.forEach((p, i) => {
      const [x, y] = SEAT_POS[i];
      const hero = i === HERO;
      const cls = ['seat'];
      if (hero) cls.push('hero');
      if (p.dealt && p.folded) cls.push('folded');
      if (!p.dealt) cls.push('out');
      if (active && t.toAct === i) cls.push('turn');
      let cards = '';
      const size = hero ? 'lg' : 'sm';
      const showdown = t.over && t.result && t.result.showdown && !p.folded && p.dealt;
      if (p.dealt && p.cards.length) {
        if (hero) cards = p.cards.map((c) => cardHTML(c, size, p.folded ? 'dim' : '')).join('');
        else if (showdown) cards = p.cards.map((c) => cardHTML(c, size, winners.indexOf(i) >= 0 ? 'win' : '')).join('');
        else if (t.over && p.folded && S.settings.showFolded) cards = p.cards.map((c) => cardHTML(c, size, 'dim')).join('');
        else if (!p.folded) cards = cardHTML('back', size) + cardHTML('back', size);
      }
      const pos = p.dealt ? t.position(i) : '';
      let act = p.lastAction || '';
      if (t.over && winners.indexOf(i) >= 0) {
        const w = t.result.winners.find((q) => q.i === i);
        act = 'Wins ' + w.amount;
      }
      let extra = '';
      if (hero) {
        let hn = '';
        if (p.dealt && p.cards.length === 2) {
          if (t.board.length >= 3) hn = PK.describeScore(PK.evaluate(p.cards.concat(t.board)));
          else { const cl = PK.handClass(p.cards[0], p.cards[1]); hn = cl + ' · ' + PK.topPctText(PK.PCT[cl]) + ' of hands'; }
        }
        extra = '<div class="handname">' + esc(hn) + '</div>';
      }
      const nm = hero ? 'You' : p.name + (S.settings.showStyles ? '' : '');
      html += '<div class="' + cls.join(' ') + '" style="left:' + x + '%;top:' + y + '%">' +
        (hero ? '<div class="cards">' + cards + '</div>' + extra : '<div class="cards">' + cards + '</div>') +
        '<div class="plate">' + (pos ? '<span class="pos">' + pos + '</span>' : '') +
        (hero ? '<div class="name">You \u00b7 <span class="stack">' + p.stack + '</span></div>' : '<div class="name">' + esc(nm) + '</div><div class="stack">' + p.stack + '</div>') +
        '<div class="act">' + esc(act) + '</div></div></div>';
    });
    $('seats').innerHTML = html;
    // bets and dealer button
    let b = '';
    t.players.forEach((p, i) => {
      if (p.bet > 0 && !t.over) {
        const [x, y] = BET_POS[i];
        b += '<div class="bet" style="left:' + x + '%;top:' + y + '%"><span class="chip"></span>' + p.bet + '</div>';
      }
    });
    const [dx, dy] = DEALER_POS[t.button];
    b += '<div class="seat" style="left:' + dx + '%;top:' + dy + '%;width:auto"><div class="dealer" style="position:static">D</div></div>';
    $('bets').innerHTML = b;
    // board
    let bd = '';
    for (let k = 0; k < 5; k++) {
      const c = t.board[k];
      bd += cardHTML(c == null ? null : c, '', k >= prevBoardLen && c != null ? 'new' : '');
    }
    $('board').innerHTML = bd;
    prevBoardLen = t.board.length;
    const pot = t.handNo ? t.pot() : 0;
    const inFront = t.players.reduce((s, p) => s + (t.over ? 0 : p.bet), 0);
    $('pot').textContent = t.over ? (t.result ? 'Pot ' + t.result.pots.reduce((s, q) => s + q.amount, 0) : '') : 'Pot ' + pot + (inFront && inFront !== pot ? ' (' + (pot - inFront) + ' + bets)' : '');
    $('resultLine').textContent = resultText();
    renderActions();
    renderCoach();
  }

  function resultText() {
    const t = table;
    if (!t.over || !t.result) return '';
    const parts = t.result.winners.map((w) => (w.i === HERO ? 'You win ' : t.players[w.i].name + ' wins ') + w.amount + (w.hand ? ' with ' + w.hand.toLowerCase() : ''));
    return parts.join(' · ');
  }

  function renderActions() {
    const t = table;
    const show = (id) => { ['mainActions', 'sizeActions', 'betweenActions', 'waitActions'].forEach((k) => $(k).classList.toggle('hidden', k !== id)); };
    const hero = t.players[HERO];
    if (!t.handNo) { show('betweenActions'); $('btnNext').textContent = 'Deal first hand'; $('btnReview').disabled = true; return; }
    if (t.over) {
      show('betweenActions');
      $('btnReview').disabled = !decisions.length;
      if (hero.stack <= 0) $('btnNext').textContent = 'Reload ' + START + ' chips';
      else $('btnNext').textContent = waitingGotIt ? 'Deal next hand' : 'Deal next hand';
      return;
    }
    if (t.toAct !== HERO || waitingGotIt) {
      show('waitActions');
      $('waitText').textContent = waitingGotIt ? 'Read the coach note, then tap Got it.' : hero.folded ? 'You folded. Finishing the hand…' : t.players[t.toAct] ? t.players[t.toAct].name + ' is thinking…' : '';
      if (hero.folded && !waitingGotIt) $('waitText').innerHTML = 'You folded. <button id="btnSkip" class="ghost" style="margin-left:8px">Skip to end</button>';
      const sk = document.getElementById('btnSkip');
      if (sk) sk.onclick = fastForward;
      return;
    }
    if (sizing) { show('sizeActions'); renderSizing(); $('coach').classList.add('hidden'); return; }
    show('mainActions');
    const lg = t.legal(HERO);
    $('btnFold').disabled = lg.toCall === 0;
    $('btnFold').innerHTML = 'Fold';
    $('btnCall').innerHTML = lg.toCall > 0 ? (lg.toCall >= hero.stack ? 'Call all-in<span class="sub">' + lg.toCall + '</span>' : 'Call ' + lg.toCall) : 'Check';
    const word = t.currentBet === 0 ? 'Bet' : 'Raise';
    $('btnRaise').disabled = !lg.canRaise;
    $('btnRaise').innerHTML = lg.canRaise ? word + '<span class="sub">' + (lg.minTo >= lg.maxTo ? 'all-in ' + lg.maxTo : 'from ' + lg.minTo) + '</span>' : word;
  }

  // ---------- coach panel ----------
  function coachOn() { return S.settings.coach !== 'off'; }

  function renderCoach() {
    const el = $('coach');
    el.classList.toggle('hidden', !coachOn() || !!sizing);
    if (!coachOn() || sizing) return;
    const t = table;
    let nums = '';
    let body = '';
    if (analysis && t.toAct === HERO && !t.over && !waitingGotIt) {
      const a = analysis;
      if (a.street === 'preflop') {
        nums += stat('Hand', a.cls) + stat('Rank', PK.topPctText(a.pct).replace('the ', ''));
        if (a.potOdds) nums += stat('Need', pct(a.potOdds));
        nums += stat('Pos', a.pos);
      } else {
        const good = a.potOdds ? a.equity >= a.potOdds : null;
        nums += stat('Win chance', pct(a.equity), good === null ? '' : good ? 'good' : 'bad');
        if (a.potOdds) nums += stat('Need', pct(a.potOdds));
        if (a.read.outs) nums += stat('Outs', a.read.outs);
        nums += stat(a.inPos ? 'In position' : 'Out of pos.', a.opps + (a.opps === 1 ? ' opp' : ' opps'));
      }
      const v = lastVerdict ? '<div class="lastv ' + lastVerdict.grade + '" id="lastV">Last move: <b>' + esc(lastVerdict.title) + '</b> \u00b7 tap to read</div>' : '';
      if (S.settings.coach === 'hints' || hintShown) body = v + '<div><b>Coach:</b> ' + esc(PK.hintText(a)) + '</div>';
      else body = v + '<div class="muted">' + esc(situationLine(a)) + '</div><button class="hintBtn" id="btnHint">Show hint</button>';
    } else if (lastVerdict) {
      body = verdictHTML(lastVerdict) + (waitingGotIt ? '<button class="hintBtn gotit" id="btnGotIt">Got it</button>' : '');
    } else if (t.over && t.handNo) {
      const g = decisions.filter((d) => d.grade === 'good').length, m = decisions.filter((d) => d.grade === 'mistake').length;
      body = decisions.length ? '<div class="muted">This hand: ' + decisions.length + ' decision' + (decisions.length > 1 ? 's' : '') + ', ' + g + ' good, ' + m + ' mistake' + (m === 1 ? '' : 's') + '. Tap Review hand for details.</div>' : '<div class="muted">You were not involved in this hand.</div>';
    } else if (!t.handNo) {
      body = '<div class="muted">No-Limit Texas Hold\'em, 6 players, blinds 1/2, everyone starts with 200 chips. The coach shows your chance to win and grades each decision you make.</div>';
    } else {
      body = '<div class="muted">' + (t.players[HERO].folded ? 'You are out of this hand.' : 'Waiting for your turn…') + '</div>';
    }
    $('coachNumbers').innerHTML = nums;
    $('coachBody').innerHTML = body;
    const lv = document.getElementById('lastV');
    if (lv) lv.onclick = () => openSheet('Last move', decisions.length ? decHTML(decisions[decisions.length - 1]) : verdictHTML(lastVerdict));
    const hb = document.getElementById('btnHint');
    if (hb) hb.onclick = () => { hintShown = true; renderCoach(); };
    const gi = document.getElementById('btnGotIt');
    if (gi) gi.onclick = () => { waitingGotIt = false; lastVerdict = lastVerdict ? Object.assign({}, lastVerdict, { dim: true }) : null; render(); loop(); };
  }

  function situationLine(a) {
    if (a.street === 'preflop') return a.sitText + ' ' + a.posText;
    const rd = a.read;
    const what = rd.detail && rd.detail !== 'no pair' && rd.detail !== rd.name.toLowerCase() ? rd.name + ' (' + rd.detail + ')' : rd.name;
    return 'You have ' + what.charAt(0).toLowerCase() + what.slice(1) + (rd.draws.length ? ' and ' + rd.draws.join(' + ') : '') + '. Board: ' + a.texture.text + '.';
  }

  function stat(k, v, cls) { return '<span class="stat ' + (cls || '') + '">' + k + ' <b>' + esc(v) + '</b></span>'; }

  function verdictHTML(v, small) {
    const label = v.grade === 'good' ? 'Good' : v.grade === 'close' ? 'Close' : 'Mistake';
    return '<div class="verdict ' + v.grade + '"' + (small ? ' style="font-size:12.5px"' : '') + '><div class="vtitle"><span class="tag">' + label + '</span>' + esc(v.title) + '</div><div>' + esc(v.text) + '</div></div>';
  }

  // ---------- game flow ----------
  function startHand() {
    const t = table;
    // replace busted bots
    t.players.forEach((p, i) => {
      if (i !== HERO && p.stack <= 0) {
        const nb = newBot(t.players.map((q) => q.name));
        toast(p.name + ' is out of chips. ' + nb.name + ' sits down.');
        p.name = nb.name; p.stack = nb.stack; p.style = nb.style;
      }
    });
    if (t.players[HERO].stack <= 0) {
      t.players[HERO].stack = START;
      S.reloads++;
      toast('Reloaded ' + START + ' chips.');
    }
    persistTable();
    decisions = [];
    lastVerdict = null;
    analysis = null;
    hintShown = false;
    waitingGotIt = false;
    sizing = null;
    prevBoardLen = 0;
    t._counted = false;
    t.startHand();
    S.button = t.button;
    persistTable(true);
    render();
    loop();
  }

  function persistTable(midHand) {
    // stacks saved at the start of each hand, so closing the app mid-hand restores the start of that hand
    const t = table;
    S.players = t.players.map((p) => ({ name: p.name, stack: midHand ? p.startStack : p.stack, isHero: !!p.isHero, style: p.style }));
    S.button = midHand ? prevButton(t.button) : t.button;
    save();
  }
  function prevButton(b) { return (b + 5) % 6; }

  function loop() {
    clearTimeout(botTimer);
    const t = table;
    if (t.over) { endHand(); return; }
    if (waitingGotIt) { render(); return; }
    const i = t.toAct;
    if (i === HERO) {
      analysis = PK.analyze(t, HERO);
      hintShown = false;
      render();
      return;
    }
    render();
    botTimer = setTimeout(() => {
      const a = PK.botDecide(t, i);
      try { t.act(i, a); } catch (e) { t.act(i, { type: t.legal(i).toCall ? 'call' : 'check' }); }
      loop();
    }, t.players[HERO].folded ? Math.min(delay(), 300) : delay());
  }

  function fastForward() {
    clearTimeout(botTimer);
    const t = table;
    let guard = 0;
    while (!t.over && t.toAct !== HERO && guard++ < 300) {
      const i = t.toAct;
      const a = PK.botDecide(t, i);
      try { t.act(i, a); } catch (e) { t.act(i, { type: t.legal(i).toCall ? 'call' : 'check' }); }
    }
    loop();
  }

  function heroAct(action) {
    const t = table;
    if (t.over || t.toAct !== HERO) return;
    const a = analysis || PK.analyze(t, HERO);
    const v = PK.grade(a, action);
    const hero = t.players[HERO];
    const rec = {
      street: t.street, grade: v.grade, title: v.title, text: v.text, leak: v.leak, cost: v.cost || 0,
      cards: hero.cards.slice(), board: t.board.slice(), action: describeAction(action, t), rec: a.rec,
      pot: a.pot, toCall: a.toCall, equity: a.equity, hint: PK.hintText(a), pos: a.pos
    };
    decisions.push(rec);
    recordDecision(rec);
    sizing = null;
    analysis = null;
    t.act(HERO, action);
    if (coachOn()) {
      lastVerdict = v;
      if (v.grade === 'mistake' && S.settings.pause) waitingGotIt = true;
    }
    render();
    loop();
  }

  function describeAction(action, t) {
    const lg = t.legal(HERO);
    if (action.type === 'fold') return lg.toCall ? 'Fold' : 'Check';
    if (action.type === 'check') return 'Check';
    if (action.type === 'call') return lg.toCall ? 'Call ' + lg.toCall : 'Check';
    return (t.currentBet === 0 ? 'Bet ' : 'Raise to ') + action.to;
  }

  function recordDecision(d) {
    const st = S.stats;
    st.decisions++;
    st[d.grade]++;
    if (d.leak && d.grade !== 'good') {
      const L = st.leaks[d.leak] || (st.leaks[d.leak] = { n: 0, cost: 0, close: 0 });
      if (d.grade === 'mistake') L.n++; else L.close++;
      L.cost += d.cost || 0;
    }
    if (d.grade === 'mistake') {
      st.cost += d.cost || 0;
      S.mistakes.unshift({ t: Date.now(), street: d.street, cards: d.cards, board: d.board, action: d.action, title: d.title, text: d.text, hint: d.hint, leak: d.leak });
      if (S.mistakes.length > 30) S.mistakes.length = 30;
    }
    save();
  }

  function endHand() {
    const t = table;
    const hero = t.players[HERO];
    if (!t._counted) {
      t._counted = true;
      if (hero.dealt) {
        const st = S.stats;
        st.hands++;
        st.net += hero.net;
        if (hero.vpip) st.vpip++;
        if (hero.pfr) st.pfr++;
        if (hero.net > 0) st.won++;
        if (t.result.showdown && !hero.folded) { st.showdowns++; if (hero.net > 0) st.sdWon++; }
      }
      S.lastHand = { decisions, cards: hero.cards, board: t.board, result: resultText(), log: handLog() };
      persistTable(false);
      if (!waitingGotIt && lastVerdict && lastVerdict.grade !== 'mistake') { /* keep the verdict on screen */ }
    }
    render();
  }

  function handLog() {
    const t = table;
    const lines = [];
    let street = '';
    for (const e of t.log) {
      if (e.type === 'deal') { lines.push({ street: e.street, board: e.board }); continue; }
      const who = e.i === HERO ? 'You' : t.players[e.i].name;
      let txt = '';
      if (e.type === 'post') txt = who + ' posts ' + e.label + ' ' + e.amount;
      else if (e.type === 'fold') txt = who + ' folds';
      else if (e.type === 'check') txt = who + ' checks';
      else if (e.type === 'call') txt = who + ' calls ' + e.amount;
      else if (e.type === 'bet') txt = who + ' bets ' + e.to;
      else if (e.type === 'raise') txt = who + ' raises to ' + e.to;
      if (street !== e.street) street = e.street;
      lines.push({ text: txt });
    }
    if (t.result && t.result.showdown) {
      t.players.forEach((p, i) => { if (p.dealt && !p.folded && i !== HERO) lines.push({ text: p.name + ' shows', cards: p.cards }); });
    }
    lines.push({ text: resultText() });
    return lines;
  }

  // ---------- bet sizing ----------
  function openSizing() {
    const t = table;
    const lg = t.legal(HERO);
    if (!lg.canRaise) return;
    if (lg.minTo >= lg.maxTo) { heroAct({ type: 'raise', to: lg.maxTo }); return; }
    sizing = { value: lg.minTo };
    const pre = presets();
    const def = pre.find((p) => p.def) || pre[0];
    if (def) sizing.value = def.to;
    render();
  }

  function presets() {
    const t = table;
    const lg = t.legal(HERO);
    const hero = t.players[HERO];
    const list = [];
    const add = (label, to, def) => {
      to = Math.max(lg.minTo, Math.min(lg.maxTo, Math.round(to)));
      if (!list.some((p) => p.to === to)) list.push({ label, to, def });
    };
    if (t.street === 'preflop') {
      if (t.numRaises === 0) {
        const limp = t.log.filter((e) => e.street === 'preflop' && e.type === 'call').length;
        add('2.5 BB', (2.5 + limp) * t.bb, true); add('3 BB', (3 + limp) * t.bb); add('4 BB', (4 + limp) * t.bb);
      } else {
        add('2.5x', t.currentBet * 2.5); add('3x', t.currentBet * 3, true); add('4x', t.currentBet * 4);
      }
    } else {
      const pot = t.pot() + lg.toCall;
      const base = t.currentBet;
      add('⅓ pot', base + pot / 3); add('½ pot', base + pot / 2, true); add('¾ pot', base + pot * 0.75); add('Pot', base + pot);
    }
    add('All-in', hero.bet + hero.stack);
    return list;
  }

  function renderSizing() {
    const t = table;
    const lg = t.legal(HERO);
    const pre = presets();
    $('presets').innerHTML = pre.map((p, k) => '<button data-k="' + k + '" class="' + (p.to === sizing.value ? 'on' : '') + '">' + p.label + '</button>').join('');
    $('presets').querySelectorAll('button').forEach((btn) => { btn.onclick = () => { sizing.value = pre[+btn.dataset.k].to; renderSizing(); }; });
    const sl = $('slider');
    sl.min = lg.minTo; sl.max = lg.maxTo; sl.step = 1; sl.value = sizing.value;
    const word = t.currentBet === 0 ? 'Bet ' : 'Raise to ';
    const allIn = sizing.value >= lg.maxTo;
    const potNow = t.pot();
    const frac = t.street !== 'preflop' ? ' (' + Math.round(((sizing.value - t.currentBet) / Math.max(1, potNow + lg.toCall)) * 100) + '% pot)' : ' (' + (sizing.value / t.bb).toFixed(1).replace('.0', '') + ' BB)';
    $('btnConfirm').innerHTML = (allIn ? 'All-in ' + sizing.value : word + sizing.value) + '<span class="sub">' + (allIn ? 'your whole stack' : frac.trim()) + '</span>';
  }

  // ---------- sheets ----------
  function openSheet(title, html, after) {
    $('sheetTitle').textContent = title;
    $('sheetBody').innerHTML = html;
    $('sheet').classList.remove('hidden');
    $('sheetBody').scrollTop = 0;
    if (after) after($('sheetBody'));
  }
  function closeSheet() { $('sheet').classList.add('hidden'); }

  function decHTML(d) {
    const label = d.grade === 'good' ? 'Good' : d.grade === 'close' ? 'Close' : 'Mistake';
    return '<div class="dec ' + d.grade + '"><div class="dh"><span>' + cap(d.street) + ': ' + esc(d.action) + '</span><span>' + label + '</span></div>' +
      '<div class="dcards">' + d.cards.map((c) => cardHTML(c, 'sm')).join('') + (d.board && d.board.length ? '<span class="sep"></span>' + d.board.map((c) => cardHTML(c, 'sm')).join('') : '') + '</div>' +
      '<div><b>' + esc(d.title) + '.</b> ' + esc(d.text) + '</div>' +
      (d.grade !== 'good' && d.hint ? '<div class="muted" style="margin-top:4px;color:var(--muted)">Better: ' + esc(d.hint) + '</div>' : '') + '</div>';
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function showReview() {
    const h = table.over ? { decisions, log: handLog() } : S.lastHand;
    if (!h) return;
    let html = '';
    if (h.decisions && h.decisions.length) html += '<h3>Your decisions</h3>' + h.decisions.map(decHTML).join('');
    else html += '<p class="muted">You made no decisions this hand.</p>';
    html += '<h3>What happened</h3>';
    for (const l of h.log) {
      if (l.board) html += '<div class="dcards" style="display:flex;gap:3px;margin:8px 0 4px"><b style="width:44px">' + cap(l.street) + '</b>' + l.board.map((c) => cardHTML(c, 'sm')).join('') + '</div>';
      else if (l.cards) html += '<div style="display:flex;gap:6px;align-items:center;margin:2px 0">' + esc(l.text) + l.cards.map((c) => cardHTML(c, 'sm')).join('') + '</div>';
      else if (l.text) html += '<div>' + esc(l.text) + '</div>';
    }
    openSheet('Hand review', html);
  }

  function showStats() {
    const st = S.stats;
    const hands = st.hands || 0;
    const bb100 = hands ? (st.net / 2 / hands * 100) : 0;
    const tile = (k, v) => '<div class="tile"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>';
    let html = '<div class="grid2">' +
      tile('Hands played', hands) +
      tile('Chips won/lost', (st.net >= 0 ? '+' : '') + st.net) +
      tile('Big blinds per 100 hands', hands ? (bb100 >= 0 ? '+' : '') + bb100.toFixed(1) : '–') +
      tile('Hands won', hands ? pct(st.won / hands) : '–') +
      tile('Hands you played (VPIP)', hands ? pct(st.vpip / hands) : '–') +
      tile('Hands you raised (PFR)', hands ? pct(st.pfr / hands) : '–') +
      tile('Decisions graded', st.decisions) +
      tile('Good / close / mistake', st.decisions ? pct(st.good / st.decisions) + ' / ' + pct(st.close / st.decisions) + ' / ' + pct(st.mistake / st.decisions) : '–') +
      '</div>';
    if (hands >= 20) {
      const v = st.vpip / hands, p = st.pfr / hands;
      html += '<h3>Your style</h3><p>' + styleRead(v, p) + '</p>';
    }
    const leaks = Object.keys(st.leaks).map((k) => Object.assign({ k }, st.leaks[k])).filter((l) => l.n + l.close > 0)
      .sort((a, b) => (b.n * 2 + b.close + b.cost / 20) - (a.n * 2 + a.close + a.cost / 20));
    html += '<h3>Your biggest leaks</h3>';
    if (!leaks.length) html += '<p class="muted">No leaks yet. Play some hands and the coach will track the mistakes you repeat.</p>';
    leaks.slice(0, 6).forEach((l) => {
      const info = PK.LEAKS[l.k] || { name: l.k, tip: '' };
      html += '<div class="leak"><div class="ln"><span>' + esc(info.name) + '</span><span>' + l.n + ' mistake' + (l.n === 1 ? '' : 's') + (l.close ? ', ' + l.close + ' close' : '') + '</span></div><div class="lt">' + esc(info.tip) + (l.cost ? ' Estimated cost so far: ' + l.cost + ' chips.' : '') + '</div>' + practiceBtn(l.k) + '</div>';
    });
    if (S.mistakes.length) {
      html += '<h3>Recent mistakes</h3>' + S.mistakes.slice(0, 12).map((m) => decHTML(Object.assign({ grade: 'mistake' }, m))).join('');
    }
    html += '<button class="wideBtn danger" id="btnResetStats">Reset stats</button>';
    openSheet('Your stats', html, (el) => {
      el.querySelectorAll('.practice').forEach((b) => { b.onclick = () => window.Lessons.openLesson(+b.dataset.i); });
      el.querySelector('#btnResetStats').onclick = () => {
        if (!confirm('Reset all stats and mistakes?')) return;
        S.stats = newStats(); S.mistakes = []; save(); showStats();
      };
    });
  }

  function practiceBtn(k) {
    const m = window.Lessons && window.Lessons.lessonForLeak(k);
    return m ? '<button class="practice" data-i="' + m.i + '">Practice: ' + esc(m.title) + '</button>' : '';
  }

  function styleRead(v, p) {
    const parts = [];
    if (v > 0.32) parts.push('You play ' + pct(v) + ' of hands. Strong 6-handed players play about 22–28%, so you are playing too many.');
    else if (v < 0.16) parts.push('You play ' + pct(v) + ' of hands, which is tight. About 22–28% is normal for 6 players; you can open more from the cutoff and button.');
    else parts.push('You play ' + pct(v) + ' of hands, a normal amount for 6 players.');
    if (v > 0 && p / v < 0.6) parts.push('You raise in only ' + pct(p / v) + ' of the hands you play. Good players raise most hands they enter (about 75% or more), so call less and raise more.');
    else if (v > 0) parts.push('You raise most hands you play, which is good.');
    return parts.join(' ');
  }

  function showSettings() {
    const o = S.settings;
    const opt = (key, val, label) => '<button data-key="' + key + '" data-val="' + val + '" class="' + (String(o[key]) === String(val) ? 'on' : '') + '">' + label + '</button>';
    const html = '<h3>Coach</h3><p class="muted" style="color:var(--muted)">How much help you get while playing. Your decisions are graded for your stats in every mode.</p>' +
      '<div class="opt">' + opt('coach', 'hints', 'Hints and grades') + opt('coach', 'after', 'Grades after I act') + opt('coach', 'off', 'Off') + '</div>' +
      '<h3>Stop after a mistake</h3><div class="opt">' + opt('pause', true, 'Yes, wait for Got it') + opt('pause', false, 'No, keep playing') + '</div>' +
      '<h3>Bot speed</h3><div class="opt">' + opt('speed', 'slow', 'Slow') + opt('speed', 'normal', 'Normal') + opt('speed', 'fast', 'Fast') + '</div>' +
      '<h3>Show folded cards after each hand</h3><p class="muted" style="color:var(--muted)">Lets you see what the bots folded. Good for learning ranges.</p><div class="opt">' + opt('showFolded', true, 'Show') + opt('showFolded', false, 'Hide') + '</div>' +
      '<h3>Card colors</h3><div class="opt">' + opt('fourColor', true, 'Four colors') + opt('fourColor', false, 'Red and black') + '</div>' +
      '<h3>Table</h3><button class="wideBtn" id="btnNewTable">New table (fresh bots, you back to ' + START + ')</button>' +
      '<p class="muted" style="color:var(--muted);font-size:12px;margin-top:14px">Your stats and settings are saved on this device only.</p>';
    openSheet('Settings', html, (el) => {
      el.querySelectorAll('.opt button').forEach((b) => {
        b.onclick = () => {
          let v = b.dataset.val;
          if (v === 'true') v = true; else if (v === 'false') v = false;
          o[b.dataset.key] = v;
          save();
          showSettings();
          render();
        };
      });
      el.querySelector('#btnNewTable').onclick = () => {
        if (!table.over && !confirm('Leave the current hand?')) return;
        clearTimeout(botTimer);
        const names = ['You'];
        table.players.forEach((p, i) => {
          if (i === HERO) { p.stack = START; return; }
          const nb = newBot(names); names.push(nb.name);
          p.name = nb.name; p.stack = nb.stack; p.style = nb.style;
        });
        table.over = true; table.result = null; table.handNo = 0; table.board = [];
        table.players.forEach((p) => { p.cards = []; p.dealt = false; p.folded = false; p.bet = 0; p.totalIn = 0; p.lastAction = ''; });
        decisions = []; lastVerdict = null; waitingGotIt = false; analysis = null;
        persistTable(false);
        closeSheet();
        render();
      };
    });
  }

  function showHelp() {
    const H = (s) => s.split(' ').map((x) => PK.RANKS.indexOf(x[0]) * 4 + PK.SUITS.indexOf(x[1]));
    const ex = [
      ['Royal flush', 'As Ks Qs Js Ts'], ['Straight flush', '9h 8h 7h 6h 5h'], ['Four of a kind', 'Qc Qd Qh Qs 4d'],
      ['Full house', 'Kd Kh Ks 7c 7d'], ['Flush', 'Ad Jd 8d 5d 2d'], ['Straight', 'Tc 9d 8s 7h 6c'],
      ['Three of a kind', '8c 8d 8h Ks 3d'], ['Two pair', 'Jc Jh 4s 4d Ah'], ['Pair', 'Tc Th Kd 6s 2c'], ['High card', 'Ah Jd 8c 6s 3h']
    ];
    let html = '<h3>The basics</h3><p>Each player gets two cards. Five shared cards come out in three steps: the flop (3), the turn (1) and the river (1). Your best five cards out of seven make your hand. You win by having the best hand at the end or by making everyone else fold.</p>' +
      '<p>Betting goes around the table four times: before the flop, after the flop, after the turn and after the river. On your turn you can fold, check (if nobody bet), call, or bet/raise any amount up to your whole stack.</p>';
    html += '<h3>Hand rankings, best first</h3><table class="ranks">' + ex.map((e) => '<tr><td>' + e[0] + '</td><td class="cards">' + H(e[1]).map((c) => cardHTML(c, 'sm')).join('') + '</td></tr>').join('') + '</table>';
    html += '<h3>Position</h3><p>Acting last is a big advantage, because you see what everyone else does first. The button (BTN) acts last after the flop, so it can play the most hands. Under the gun (UTG) acts first and should play the fewest.</p>' +
      '<p>Seats in order: <b>UTG</b>, <b>HJ</b> (hijack), <b>CO</b> (cutoff), <b>BTN</b> (button), <b>SB</b> (small blind, pays 1), <b>BB</b> (big blind, pays 2).</p>';
    html += '<h3>Opening ranges</h3><p>When nobody has raised before you, raise these hands and fold the rest. Each color includes the colors above it: the button plays everything colored.</p>' + rangeGrid() +
      '<div class="legend"><span><i style="background:#2e8b57"></i>UTG ~17%</span><span><i style="background:#3e9f8a"></i>HJ ~21%</span><span><i style="background:#4f7fb8"></i>CO ~28%</span><span><i style="background:#7a62b0"></i>BTN ~44%</span></div>' +
      '<p style="font-size:13px;color:var(--muted)">Top right of the grid is suited hands (s), bottom left is offsuit (o), the diagonal is pairs.</p>';
    html += '<h3>Pot odds</h3><p>Pot odds tell you how often you must win for a call to pay off. Divide what you must call by the total pot after your call.</p>' +
      '<p>Example: the pot is 30 and someone bets 10. You call 10 to win 40 total, so you need to win 10 ÷ 40 = <b>25%</b> of the time. If your chance to win is higher than that, calling makes money over time.</p>';
    html += '<h3>Outs: counting your draws</h3><p>Outs are the cards that improve you to a likely winner. A flush draw has 9 outs, an open-ended straight draw has 8, a gutshot has 4.</p>' +
      '<p>Quick estimate: on the flop, outs × 4 is your chance to hit by the river. On the turn, outs × 2 is your chance on the river. A flush draw on the turn is about 9 × 2 = 18%.</p>';
    html += '<h3>Bet sizing</h3><p>Before the flop, open to about 2.5 big blinds (add 1 big blind per limper). Re-raise to about 3 times the raise in position, 4 times out of position. After the flop, most bets should be half to three quarters of the pot.</p>';
    html += '<h3>What the coach grades</h3><p><b>Good</b> means a standard play. <b>Close</b> means a reasonable play with a better option. <b>Mistake</b> means a play that loses chips over time. Win chances are estimates against the hands an opponent would usually play the way they did, not a peek at their cards.</p>';
    html += '<button class="wideBtn ghostBtn" id="btnLessons">Back to lessons</button>';
    openSheet('Rules and reference', html, (el) => { el.querySelector('#btnLessons').onclick = () => window.Lessons.openList(); });
  }

  function rangeGrid() {
    const R = 'AKQJT98765432';
    const tierOf = {};
    PK.HAND_ORDER.forEach((h, idx) => {
      let tier = -1;
      for (let k = 0; k < PK.TIER_ENDS.length; k++) if (idx < PK.TIER_ENDS[k]) { tier = k; break; }
      tierOf[h] = tier;
    });
    let g = '<div class="rangeGrid">';
    for (let i = 0; i < 13; i++) {
      for (let j = 0; j < 13; j++) {
        let h;
        if (i === j) h = R[i] + R[j];
        else if (j > i) h = R[i] + R[j] + 's';
        else h = R[j] + R[i] + 'o';
        const t = tierOf[h];
        g += '<div class="' + (t >= 0 ? 't' + t : '') + '">' + h.replace(/o$|s$/, (m) => m) + '</div>';
      }
    }
    return g + '</div>';
  }

  // ---------- toast ----------
  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  // ---------- wiring ----------
  $('btnFold').onclick = () => {
    const lg = table.legal(HERO);
    if (lg.toCall === 0) { heroAct({ type: 'check' }); return; }
    heroAct({ type: 'fold' });
  };
  $('btnCall').onclick = () => { const lg = table.legal(HERO); heroAct({ type: lg.toCall ? 'call' : 'check' }); };
  $('btnRaise').onclick = openSizing;
  $('btnBack').onclick = () => { sizing = null; render(); };
  $('btnConfirm').onclick = () => { if (sizing) heroAct({ type: 'raise', to: +sizing.value }); };
  $('slider').oninput = (e) => { sizing.value = +e.target.value; renderSizing(); };
  const nudge = (dir) => {
    const lg = table.legal(HERO);
    const step = table.street === 'preflop' ? 1 : Math.max(1, Math.round(table.pot() * 0.05));
    sizing.value = Math.max(lg.minTo, Math.min(lg.maxTo, sizing.value + dir * step));
    renderSizing();
  };
  $('btnLess').onclick = () => nudge(-1);
  $('btnMore').onclick = () => nudge(1);
  $('btnNext').onclick = () => { if (waitingGotIt) { waitingGotIt = false; } startHand(); };
  $('btnReview').onclick = showReview;
  $('btnStats').onclick = showStats;
  $('btnSettings').onclick = showSettings;
  $('btnHelp').onclick = () => (window.Lessons ? window.Lessons.openList() : showHelp());
  $('sheetClose').onclick = closeSheet;
  $('sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });

  // stop double-tap zoom on iOS outside scrollable text
  let lastTouch = 0;
  document.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastTouch < 350 && !e.target.closest('input')) e.preventDefault();
    lastTouch = now;
  }, { passive: false });
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

  // keep the table from scrolling the page on iOS
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length === 1 && !e.target.closest('#sheetBody') && !e.target.closest('#coachBody') && !e.target.closest('input')) e.preventDefault();
  }, { passive: false });

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  window.__hc = { table, S, startHand, heroAct, fastForward }; // for testing
  window.__ui = { S, save, cardHTML, openSheet, closeSheet, esc, rangeGrid, showHelp };
  render();
})();
