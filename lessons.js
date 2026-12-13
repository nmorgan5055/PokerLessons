/* Poker Lessons: a short course of lessons, each with a practice drill. */
(function () {
  'use strict';
  const PK = window.PK;
  const UI = window.__ui;
  const DRILL_LEN = 10;
  const PASS = 8;

  const rnd = (n) => Math.floor(Math.random() * n);
  const pick = (arr) => arr[rnd(arr.length)];
  const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  const pct = (x) => Math.round(x * 100) + '%';
  const cards = (list, size) => '<div class="qcards">' + list.map((c) => UI.cardHTML(c, size || '')).join('') + '</div>';
  const H = (s) => s.split(' ').map((x) => PK.RANKS.indexOf(x[0]) * 4 + PK.SUITS.indexOf(x[1]));
  const deal = (n, used) => { const out = []; const u = new Set(used || []); while (out.length < n) { const c = rnd(52); if (!u.has(c)) { u.add(c); out.push(c); } } return out; };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // ---------- table helpers for preflop drills ----------
  const PRE_ORDER = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
  const FROM_BTN = ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'];

  function preflopSpot(heroPos, openerPos, heroCards) {
    const k = FROM_BTN.indexOf(heroPos);
    const button = (6 - k) % 6; // hero sits in seat 0
    const t = new PK.Table({ players: [0, 1, 2, 3, 4, 5].map((i) => ({ name: 'P' + i, stack: 200 })), button });
    t.startHand();
    t.players[0].cards = heroCards.slice();
    let guard = 0;
    while (t.toAct !== 0 && !t.over && guard++ < 20) {
      const i = t.toAct;
      if (openerPos && t.position(i) === openerPos && t.numRaises === 0) t.act(i, { type: 'raise', to: openerPos === 'SB' ? 6 : 5 });
      else t.act(i, { type: 'fold' });
    }
    return t;
  }

  function handNear(thr, spread) {
    // a random hand, usually close to the edge of the range so the drill is not trivial
    const order = PK.HAND_ORDER;
    let cls;
    if (Math.random() < 0.75) {
      const cand = order.filter((h) => Math.abs(PK.PCT[h] - thr) <= spread);
      cls = pick(cand.length ? cand : order);
    } else cls = pick(order);
    return cardsForClass(cls);
  }

  function cardsForClass(cls) {
    const r1 = PK.RANKS.indexOf(cls[0]), r2 = PK.RANKS.indexOf(cls[1]);
    const s1 = rnd(4);
    let s2;
    if (cls.length === 2 || cls[2] === 'o') { do { s2 = rnd(4); } while (s2 === s1); }
    else s2 = s1;
    return [r1 * 4 + s1, r2 * 4 + s2];
  }

  // a hand with a straight or flush draw (and no more than a pair), aiming for a given number of outs
  function findDraw(nBoard, wantOuts) {
    let best = null;
    for (let tries = 0; tries < 3000; tries++) {
      const d = deal(2 + nBoard);
      const hole = d.slice(0, 2), board = d.slice(2);
      const rd = PK.readHand(hole, board);
      if (!rd.outs || PK.catOf(rd.score) > 1) continue;
      if (rd.outs === wantOuts) return { hole, board, rd };
      if (!best) best = { hole, board, rd };
    }
    return best;
  }

  // ---------- lessons ----------
  const LESSONS = [
    {
      id: 'rankings', title: 'Hand rankings', leak: [],
      teach: function () {
        const ex = [
          ['Royal flush', 'As Ks Qs Js Ts', 'Ace to ten, all one suit.'], ['Straight flush', '9h 8h 7h 6h 5h', 'Five in a row, one suit.'], ['Four of a kind', 'Qc Qd Qh Qs 4d', ''],
          ['Full house', 'Kd Kh Ks 7c 7d', 'Three of one rank plus a pair.'], ['Flush', 'Ad Jd 8d 5d 2d', 'Any five of one suit.'], ['Straight', 'Tc 9d 8s 7h 6c', 'Five in a row, mixed suits. A-2-3-4-5 counts too.'],
          ['Three of a kind', '8c 8d 8h Ks 3d', ''], ['Two pair', 'Jc Jh 4s 4d Ah', ''], ['Pair', 'Tc Th Kd 6s 2c', ''], ['High card', 'Ah Jd 8c 6s 3h', 'Nothing made: the highest card plays.']
        ];
        return '<p>Each player has two private cards and shares five cards on the table. Your hand is the <b>best five cards out of those seven</b>. You can use both, one or none of your own cards.</p>' +
          '<table class="ranks">' + ex.map((e) => '<tr><td><b>' + e[0] + '</b>' + (e[2] ? '<div class="small">' + e[2] + '</div>' : '') + '</td><td class="cards">' + H(e[1]).map((c) => UI.cardHTML(c, 'sm')).join('') + '</td></tr>').join('') + '</table>' +
          '<p><b>Ties:</b> when two players have the same kind of hand, the higher cards win (a pair of kings beats a pair of nines). If the pair is the same, the next highest card, called the <b>kicker</b>, decides. Suits never break ties: identical five-card hands split the pot.</p>';
      },
      question: function () {
        let board, a, b, sa, sb;
        for (let tries = 0; tries < 50; tries++) {
          const d = deal(9);
          board = d.slice(0, 5); a = d.slice(5, 7); b = d.slice(7, 9);
          sa = PK.evaluate(a.concat(board)); sb = PK.evaluate(b.concat(board));
          if (PK.catOf(sa) >= 1 || PK.catOf(sb) >= 1) break;
        }
        const ans = sa > sb ? 0 : sb > sa ? 1 : 2;
        const na = PK.describeScore(sa), nb = PK.describeScore(sb);
        let why = 'Ann has ' + na.toLowerCase() + '. Ben has ' + nb.toLowerCase() + '. ';
        if (ans === 2) why += 'The best five cards are equal, so they split the pot.';
        else if (PK.catOf(sa) !== PK.catOf(sb)) why += PK.CAT_NAMES[Math.max(PK.catOf(sa), PK.catOf(sb))] + ' beats ' + PK.CAT_NAMES[Math.min(PK.catOf(sa), PK.catOf(sb))].toLowerCase() + '.';
        else why += 'Same kind of hand, so the higher cards (or the kicker) decide.';
        return {
          html: '<p>Who wins?</p><div class="qrow"><span class="qlbl">Board</span>' + cards(board, 'sm') + '</div><div class="qrow"><span class="qlbl">Ann</span>' + cards(a, 'sm') + '</div><div class="qrow"><span class="qlbl">Ben</span>' + cards(b, 'sm') + '</div>',
          options: ['Ann', 'Ben', 'Split pot'], answer: ans, why
        };
      }
    },
    {
      id: 'position', title: 'Position and opening hands', leak: ['loosePre', 'tightPre', 'limp'],
      teach: function () {
        return '<p><b>Why position matters:</b> after the flop, the player on the dealer button (BTN) acts last on every street, and the seats just before it act late too. Acting last means you see what everyone else did before you decide. That information is worth a lot, so the later your seat, the more hands you can play.</p>' +
          '<p>Seats in a 6-player game, in the order they act before the flop: <b>UTG</b> (under the gun), <b>HJ</b> (hijack), <b>CO</b> (cutoff), <b>BTN</b> (button), <b>SB</b> (small blind) and <b>BB</b> (big blind).</p>' +
          '<p><b>The rule when nobody has raised yet:</b> raise or fold. Raise to about 2.5 big blinds with the hands below and fold the rest. Calling just the big blind (limping) is a leak: it lets everyone in cheaply and never wins the pot right away.</p>' +
          UI.rangeGrid() +
          '<div class="legend"><span><i style="background:#2e8b57"></i>UTG ~17%</span><span><i style="background:#3e9f8a"></i>HJ ~21%</span><span><i style="background:#4f7fb8"></i>CO ~28%</span><span><i style="background:#7a62b0"></i>BTN ~44%</span></div>' +
          '<p class="small">Each color includes the colors above it. Top right is suited hands (s), bottom left is offsuit (o), the diagonal is pairs. From the small blind, open about 36%.</p>' +
          '<p><b>Why suited and connected hands?</b> They make flushes and straights, which win big pots. A hand like K-4 offsuit mostly makes one pair with a weak kicker, which loses to better kings.</p>';
      },
      question: function () {
        const pos = pick(['UTG', 'HJ', 'CO', 'BTN', 'SB']);
        const thr = PK.OPEN_PCT[pos];
        const hc = handNear(thr, 0.08);
        const t = preflopSpot(pos, null, hc);
        const plan = PK.preflopPlan(t, 0, 0);
        const ans = plan.action === 'raise' ? 0 : 1;
        const cls = plan.cls;
        const why = cap(PK.describeHole(cls)) + ' is in ' + PK.topPctText(plan.pct) + ' of hands. From ' + pos + ' you open about ' + PK.topPctText(thr) + ', so ' + (ans === 0 ? 'raise.' : 'fold.');
        return {
          html: '<p>Everyone before you folded. You are in <b>' + pos + '</b>. Raise or fold?</p>' + cards(hc, 'lg'),
          options: ['Raise', 'Fold'], answer: ans, why
        };
      }
    },
    {
      id: 'facing', title: 'Facing a raise', leak: ['loosePre', 'overaggPre', 'tightPre'],
      teach: function () {
        return '<p>When someone raises before you, the question changes. You are no longer asking "is my hand good?" but "is my hand good <b>against the hands that raise from that seat</b>?"</p>' +
          '<p>A player who raises from UTG has one of the best 17% of hands. To call, you need a hand that does well against that range, and to re-raise (a <b>3-bet</b>) you need a hand that is ahead of most of it.</p>' +
          '<ul><li><b>Re-raise</b> your best hands (QQ+, AK, and a bit wider against late-position raises).</li><li><b>Call</b> hands that play well after the flop: pairs, suited aces, suited broadway cards and suited connectors, more of them when you will act last.</li><li><b>Fold</b> the rest, especially offsuit hands with a weak kicker. Hands like A-9 offsuit are "dominated": when you pair your ace, they often have a better kicker.</li></ul>' +
          '<p>The big blind can defend wider because it already has a big blind in the pot and gets a good price.</p>';
      },
      question: function () {
        const pairs = [['UTG', 'HJ'], ['UTG', 'CO'], ['UTG', 'BTN'], ['HJ', 'CO'], ['HJ', 'BTN'], ['CO', 'BTN'], ['CO', 'SB'], ['BTN', 'SB'], ['BTN', 'BB'], ['CO', 'BB'], ['UTG', 'BB']];
        const [op, pos] = pick(pairs);
        const open = PK.OPEN_PCT[op];
        const hc = handNear(open * 0.4, 0.07);
        const t = preflopSpot(pos, op, hc);
        const plan = PK.preflopPlan(t, 0, 0);
        const ans = plan.action === 'raise' ? 2 : plan.action === 'call' ? 1 : 0;
        const cls = plan.cls;
        let why = cap(PK.describeHole(cls)) + ' is in ' + PK.topPctText(plan.pct) + ' of hands. A raise from ' + op + ' means about ' + PK.topPctText(open) + '. ';
        if (ans === 2) why += 'Your hand is ahead of most of that range, so re-raise for value.';
        else if (ans === 1) why += 'It is good enough to call' + (pos === 'BB' ? ' from the big blind at this price' : (PK.OPEN_PCT[pos] ? ' and see a flop' : '')) + ', but not strong enough to re-raise.';
        else why += 'Against that range it is behind too often. Fold.';
        return {
          html: '<p><b>' + op + '</b> raises to ' + (op === 'SB' ? 6 : 5) + '. Everyone else folds to you in <b>' + pos + '</b>. What do you do?</p>' + cards(hc, 'lg'),
          options: ['Fold', 'Call', 'Re-raise'], answer: ans, why
        };
      }
    },
    {
      id: 'potodds', title: 'Pot odds', leak: ['callOdds', 'foldOdds'],
      teach: function () {
        return '<p><b>Pot odds</b> answer one question: how often do I need to win for this call to pay off?</p>' +
          '<p>Think of it as a bet at a counter. If you pay 10 for a ticket and the prize is 40, you break even when you win 1 time in 4. Win more often than that and you make money over time, even though you lose most single tickets.</p>' +
          '<p><b>The formula:</b> what you must call ÷ the total pot after your call.</p>' +
          '<p>Example: the pot is 30 and someone bets 10. The pot is now 40, and you call 10, making it 50. You need to win 10 ÷ 50 = <b>20%</b> of the time.</p>' +
          '<p class="small">Common sizes to remember: a half-pot bet needs 25%, a two-thirds pot bet needs about 29%, a pot-size bet needs 33%.</p>';
      },
      question: function () {
        const pot = pick([20, 30, 40, 50, 60, 80, 100, 120, 150]);
        const frac = pick([0.25, 0.33, 0.5, 0.5, 0.66, 0.75, 1, 1.5]);
        const bet = Math.max(2, Math.round(pot * frac));
        const need = bet / (pot + 2 * bet);
        const right = Math.round(need * 100);
        const wrong = [Math.round(bet / pot * 100), Math.round(bet / (pot + bet) * 100), Math.round(need * 100 / 2), Math.round(need * 100 * 1.6)]
          .filter((v) => Math.abs(v - right) >= 4);
        const opts = shuffle([right].concat(shuffle(Array.from(new Set(wrong))).slice(0, 3)));
        return {
          html: '<p>The pot is <b>' + pot + '</b>. Your opponent bets <b>' + bet + '</b>. How often do you need to win to call?</p>',
          options: opts.map((v) => v + '%'), answer: opts.indexOf(right),
          why: 'After the bet the pot is ' + (pot + bet) + '. You call ' + bet + ', so the final pot is ' + (pot + 2 * bet) + '. ' + bet + ' ÷ ' + (pot + 2 * bet) + ' = ' + right + '%.'
        };
      }
    },
    {
      id: 'outs', title: 'Counting outs', leak: ['callOdds', 'foldOdds'],
      teach: function () {
        return '<p>When you are behind but drawing, your <b>outs</b> are the cards that would give you the best hand.</p>' +
          '<ul><li><b>Flush draw</b> (four of one suit): 13 cards of the suit minus the 4 you see = <b>9 outs</b>.</li><li><b>Open-ended straight draw</b> (four in a row, like 8-9-10-J): either end completes it, 4 + 4 = <b>8 outs</b>.</li><li><b>Gutshot</b> (one gap, like 8-9-_-J-Q): only one rank fills it = <b>4 outs</b>.</li><li>Both a flush draw and a straight draw: don\'t count the shared cards twice (9 + 8 = 17 minus 2 shared is 15).</li></ul>' +
          '<p><b>Rule of 2 and 4:</b> on the turn, outs × 2 ≈ your chance to hit on the river. On the flop, outs × 4 ≈ your chance to hit by the river <i>if you see both cards</i>.</p>' +
          '<p class="small">Example: a flush draw on the turn is 9 × 2 = about 18%. The exact number is 9 ÷ 46 = 19.6%.</p>';
      },
      question: function () {
        const d0 = findDraw(3, pick([4, 8, 8, 9, 9, 12, 15]));
        const hole = d0.hole, board = d0.board, rd = d0.rd;
        const right = rd.outs;
        const opts = shuffle([right].concat(shuffle([4, 8, 9, 12, 15, 6, 2].filter((v) => v !== right)).slice(0, 3)));
        return {
          html: '<p>How many outs do you have to a straight or flush?</p><div class="qrow"><span class="qlbl">You</span>' + cards(hole, 'sm') + '</div><div class="qrow"><span class="qlbl">Flop</span>' + cards(board, 'sm') + '</div>',
          options: opts.map(String), answer: opts.indexOf(right),
          why: 'You have ' + rd.draws.map((x) => (/^open/.test(x) ? 'an ' : 'a ') + x).join(' and ') + ': ' + right + ' outs. Rule of 4: about ' + Math.min(100, right * 4) + '% to hit by the river if you see both cards, about ' + right * 2 + '% on the next card alone.'
        };
      }
    },
    {
      id: 'callfold', title: 'Call or fold with a draw', leak: ['callOdds', 'foldOdds'],
      teach: function () {
        return '<p>This puts the last two lessons together. Facing a bet with a draw:</p>' +
          '<ol><li>Count your outs and turn them into a chance to hit (outs × 2 on the turn).</li><li>Work out the pot odds (call ÷ final pot).</li><li><b>Call</b> if your chance is bigger than the pot odds, otherwise <b>fold</b>.</li></ol>' +
          '<p>Example: turn, you have a flush draw (about 18%). The pot is 60 and they bet 20. You need 20 ÷ 100 = 20%. 18% is a little short, so this is a fold, unless you expect to win extra chips when you hit (called <b>implied odds</b>).</p>' +
          '<p>In these drills, ignore implied odds and compare the two numbers directly.</p>';
      },
      question: function () {
        for (let tries = 0; tries < 200; tries++) {
          const dd = findDraw(4, pick([4, 8, 8, 9, 9, 9, 12, 15]));
          const hole = dd.hole, board = dd.board, rd = dd.rd;
          const chance = rd.outs / 46;
          const wantCall = Math.random() < 0.5;
          const pot = pick([20, 40, 60, 80, 100, 150]);
          const fits = [0.2, 0.25, 0.33, 0.5, 0.75, 1, 1.5, 2].filter((f) => {
            const n = f / (1 + 2 * f);
            return wantCall ? chance - n >= 0.03 : n - chance >= 0.03;
          });
          if (!fits.length) continue;
          const bet = Math.max(2, Math.round(pot * pick(fits)));
          const need = bet / (pot + 2 * bet);
          if (Math.abs(chance - need) < 0.025) continue;
          const ans = chance >= need ? 0 : 1;
          return {
            html: '<p>The turn is out. The pot is <b>' + pot + '</b> and your opponent bets <b>' + bet + '</b>. You are drawing. Call or fold?</p><div class="qrow"><span class="qlbl">You</span>' + cards(hole, 'sm') + '</div><div class="qrow"><span class="qlbl">Board</span>' + cards(board, 'sm') + '</div>',
            options: ['Call', 'Fold'], answer: ans,
            why: 'You have ' + rd.draws.map((x) => (/^open/.test(x) ? 'an ' : 'a ') + x).join(' and ') + ', ' + rd.outs + ' outs: about ' + pct(chance) + ' to hit on the river. You need ' + bet + ' ÷ ' + (pot + 2 * bet) + ' = ' + pct(need) + '. ' + (ans === 0 ? 'Your chance is bigger, so call.' : 'Your chance is smaller, so fold.')
          };
        }
        return LESSONS[3].question();
      }
    },
    {
      id: 'nuts', title: 'Reading the board', leak: ['missedValue', 'thinBet'],
      teach: function () {
        return '<p>Before you bet big or call big, ask: <b>what is the best possible hand here?</b> That hand is called <b>the nuts</b>.</p>' +
          '<ul><li><b>Three of one suit</b> on the board: someone can have a flush.</li><li><b>Three cards close together</b> (like 7-8-9 or 7-9-J): someone can have a straight.</li><li><b>A pair on the board</b>: full houses and four of a kind are possible.</li><li>None of those: the best hand is usually three of a kind (a set).</li></ul>' +
          '<p>Your top pair is great on a dry board like K-7-2 with three suits, and much weaker on J-T-9 with two hearts, where many hands have passed it or can pass it on the next card.</p>';
      },
      question: function () {
        const board = deal(5);
        // best category any two hole cards can make
        let best = -1;
        const used = new Set(board);
        for (let a = 0; a < 52; a++) {
          if (used.has(a)) continue;
          for (let b = a + 1; b < 52; b++) {
            if (used.has(b)) continue;
            const s = PK.evaluate([a, b].concat(board));
            if (s > best) best = s;
          }
        }
        const cat = PK.catOf(best);
        const names = PK.CAT_NAMES.slice(3).concat(['Royal flush']);
        const right = cat === 8 && ((best >> 16) & 15) === 14 ? 'Royal flush' : PK.CAT_NAMES[cat];
        const opts = shuffle([right].concat(shuffle(names.filter((n) => n !== right)).slice(0, 3)));
        const tx = PK.boardTexture(board);
        return {
          html: '<p>What kind of hand is the best possible hand (the nuts) on this river?</p>' + cards(board),
          options: opts, answer: opts.indexOf(right),
          why: 'The best possible hand here: ' + PK.describeScore(best).toLowerCase() + '. The board has ' + (tx.text || 'no flush or straight possibilities') + '.'
        };
      }
    }
  ];

  // ---------- screens ----------
  function progress() { UI.S.lessons = UI.S.lessons || {}; return UI.S.lessons; }

  function openList() {
    const pr = progress();
    const done = LESSONS.filter((l) => pr[l.id] && pr[l.id].best >= PASS).length;
    let html = '<p>A short course. Read each lesson, then pass its drill (' + PASS + ' of ' + DRILL_LEN + ') before moving on. The practice table uses everything here, and the coach grades you on it.</p>' +
      '<div class="lprog"><div style="width:' + Math.round(done / LESSONS.length * 100) + '%"></div></div><p class="small">' + done + ' of ' + LESSONS.length + ' lessons passed</p>';
    LESSONS.forEach((l, i) => {
      const p = pr[l.id];
      const st = p && p.best >= PASS ? '<span class="lok">✓ ' + p.best + '/' + DRILL_LEN + '</span>' : p ? '<span class="lbest">Best ' + p.best + '/' + DRILL_LEN + '</span>' : '';
      html += '<button class="lesson" data-i="' + i + '"><span class="lnum">' + (i + 1) + '</span><span class="lname">' + l.title + '</span>' + st + '</button>';
    });
    html += '<button class="wideBtn ghostBtn" id="btnRef">Rules and reference</button><button class="wideBtn" id="btnPlay">Go to the practice table</button>';
    UI.openSheet('Lessons', html, (el) => {
      el.querySelectorAll('.lesson').forEach((b) => { b.onclick = () => openLesson(+b.dataset.i); });
      el.querySelector('#btnRef').onclick = UI.showHelp;
      el.querySelector('#btnPlay').onclick = UI.closeSheet;
    });
  }

  function openLesson(i) {
    const l = LESSONS[i];
    const html = l.teach() + '<button class="wideBtn" id="btnDrill">Start the drill (' + DRILL_LEN + ' questions)</button>' +
      '<button class="wideBtn ghostBtn" id="btnLessons">All lessons</button>';
    UI.openSheet((i + 1) + '. ' + l.title, html, (el) => {
      el.querySelector('#btnDrill').onclick = () => startDrill(i);
      el.querySelector('#btnLessons').onclick = openList;
    });
  }

  function startDrill(i) {
    const st = { i, n: 0, right: 0, q: null, answered: false };
    nextQ(st);
  }

  function nextQ(st) {
    const l = LESSONS[st.i];
    if (st.n >= DRILL_LEN) return finish(st);
    st.q = l.question();
    st.answered = false;
    renderQ(st);
  }

  function renderQ(st, chosen) {
    const l = LESSONS[st.i];
    const q = st.q;
    let html = '<div class="qhead"><span>Question ' + (st.n + 1) + ' of ' + DRILL_LEN + '</span><span>' + st.right + ' right</span></div>' + q.html + '<div class="qopts">';
    q.options.forEach((o, k) => {
      let cls = '';
      if (st.answered) cls = k === q.answer ? 'right' : k === chosen ? 'wrong' : 'off';
      html += '<button class="qopt ' + cls + '" data-k="' + k + '"' + (st.answered ? ' disabled' : '') + '>' + UI.esc(o) + '</button>';
    });
    html += '</div>';
    if (st.answered) {
      const ok = chosen === q.answer;
      html += '<div class="qwhy ' + (ok ? 'ok' : 'bad') + '"><b>' + (ok ? 'Right.' : 'Not quite.') + '</b> ' + UI.esc(q.why) + '</div>' +
        '<button class="wideBtn" id="btnNextQ">' + (st.n + 1 >= DRILL_LEN ? 'See score' : 'Next question') + '</button>';
    }
    UI.openSheet(l.title + ' drill', html, (el) => {
      el.querySelectorAll('.qopt').forEach((b) => {
        b.onclick = () => {
          if (st.answered) return;
          const k = +b.dataset.k;
          st.answered = true;
          if (k === q.answer) st.right++;
          renderQ(st, k);
        };
      });
      const nx = el.querySelector('#btnNextQ');
      if (nx) nx.onclick = () => { st.n++; nextQ(st); };
    });
  }

  function finish(st) {
    const l = LESSONS[st.i];
    const pr = progress();
    const prev = pr[l.id] || { best: 0, tries: 0 };
    pr[l.id] = { best: Math.max(prev.best, st.right), tries: (prev.tries || 0) + 1, last: st.right };
    UI.save();
    const pass = st.right >= PASS;
    const next = LESSONS[st.i + 1];
    let html = '<div class="score ' + (pass ? 'ok' : 'bad') + '">' + st.right + ' / ' + DRILL_LEN + '</div>' +
      '<p>' + (pass ? 'Passed. ' + (next ? 'Next up: ' + next.title + '.' : 'That was the last lesson. Put it to work at the practice table.') : 'You need ' + PASS + ' to pass. Reread the lesson and try again; the questions change every time.') + '</p>';
    html += '<button class="wideBtn" id="btnAgain">Try the drill again</button>';
    if (pass && next) html += '<button class="wideBtn" id="btnNextLesson">Next lesson</button>';
    html += '<button class="wideBtn ghostBtn" id="btnRead">Reread the lesson</button><button class="wideBtn ghostBtn" id="btnLessons">All lessons</button>';
    UI.openSheet(l.title + ' drill', html, (el) => {
      el.querySelector('#btnAgain').onclick = () => startDrill(st.i);
      const nl = el.querySelector('#btnNextLesson'); if (nl) nl.onclick = () => openLesson(st.i + 1);
      el.querySelector('#btnRead').onclick = () => openLesson(st.i);
      el.querySelector('#btnLessons').onclick = openList;
    });
  }

  // lesson that practices a given leak
  function lessonForLeak(leak) {
    const map = { loosePre: 'position', tightPre: 'position', limp: 'position', overaggPre: 'facing', callOdds: 'callfold', foldOdds: 'potodds', missedValue: 'nuts', thinBet: 'nuts', multiwayBluff: 'nuts', overagg: 'nuts', passive: 'facing', sizing: 'potodds' };
    const id = map[leak];
    const i = LESSONS.findIndex((l) => l.id === id);
    return i >= 0 ? { i, title: LESSONS[i].title } : null;
  }

  window.Lessons = { LESSONS, openList, openLesson, startDrill, lessonForLeak };

  // first visit: start with the course
  if (!UI.S.lessons && !(UI.S.stats && UI.S.stats.hands)) { UI.S.lessons = {}; UI.save(); openList(); }
})();
