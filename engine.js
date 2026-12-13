/* Hold'em Coach engine: cards, hand evaluation, equity, table rules, bots and coach.
   Works in the browser (window.PK) and in Node (module.exports). */
(function (root) {
  'use strict';

  // ---------- cards ----------
  // card = 0..51, rank = (c >> 2) + 2 (2..14), suit = c & 3
  const RANKS = '23456789TJQKA';
  const SUITS = ['s', 'h', 'd', 'c'];
  const SUIT_SYM = ['♠', '♥', '♦', '♣'];
  const rankOf = (c) => (c >> 2) + 2;
  const suitOf = (c) => c & 3;
  const rankChar = (r) => RANKS[r - 2];
  const cardStr = (c) => rankChar(rankOf(c)) + SUITS[suitOf(c)];
  const RANK_NAME = { 2: 'deuce', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' };
  const RANK_PLURAL = { 2: 'deuces', 3: 'threes', 4: 'fours', 5: 'fives', 6: 'sixes', 7: 'sevens', 8: 'eights', 9: 'nines', 10: 'tens', 11: 'jacks', 12: 'queens', 13: 'kings', 14: 'aces' };

  function makeRng(seed) {
    if (seed == null) return Math.random;
    let s = seed >>> 0;
    return function () { // mulberry32
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffledDeck(rng) {
    const d = [];
    for (let i = 0; i < 52; i++) d.push(i);
    for (let i = 51; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = d[i]; d[i] = d[j]; d[j] = t;
    }
    return d;
  }

  // ---------- hand evaluation (5 to 7 cards) ----------
  const CAT_NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];

  function straightHigh(m) {
    if (m & (1 << 14)) m |= 2; // ace plays low
    for (let h = 14; h >= 5; h--) {
      if (((m >> (h - 4)) & 31) === 31) return h;
    }
    return 0;
  }

  function pack(cat, k) {
    return (cat << 20) | ((k[0] || 0) << 16) | ((k[1] || 0) << 12) | ((k[2] || 0) << 8) | ((k[3] || 0) << 4) | (k[4] || 0);
  }

  const rc = new Int8Array(15);
  function evaluate(cards) {
    rc.fill(0);
    const sc = [0, 0, 0, 0];
    const sm = [0, 0, 0, 0];
    let mask = 0;
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      const r = (c >> 2) + 2, s = c & 3;
      rc[r]++; sc[s]++; sm[s] |= 1 << r; mask |= 1 << r;
    }
    let fs = -1;
    for (let s = 0; s < 4; s++) if (sc[s] >= 5) fs = s;
    if (fs >= 0) {
      const sf = straightHigh(sm[fs]);
      if (sf) return pack(8, [sf]);
    }
    let quad = 0;
    const trips = [], pairs = [], singles = [];
    for (let r = 14; r >= 2; r--) {
      const n = rc[r];
      if (n === 4) quad = r;
      else if (n === 3) trips.push(r);
      else if (n === 2) pairs.push(r);
      else if (n === 1) singles.push(r);
    }
    if (quad) {
      let k = 0;
      for (let r = 14; r >= 2; r--) if (r !== quad && rc[r]) { k = r; break; }
      return pack(7, [quad, k]);
    }
    if (trips.length && (trips.length > 1 || pairs.length)) {
      const t = trips[0];
      const p = Math.max(trips.length > 1 ? trips[1] : 0, pairs.length ? pairs[0] : 0);
      return pack(6, [t, p]);
    }
    if (fs >= 0) {
      const k = [];
      for (let r = 14; r >= 2 && k.length < 5; r--) if (sm[fs] & (1 << r)) k.push(r);
      return pack(5, k);
    }
    const st = straightHigh(mask);
    if (st) return pack(4, [st]);
    if (trips.length) {
      const t = trips[0];
      const k = [t];
      for (let r = 14; r >= 2 && k.length < 3; r--) if (r !== t && rc[r]) k.push(r);
      return pack(3, k);
    }
    if (pairs.length >= 2) {
      const a = pairs[0], b = pairs[1];
      let k = 0;
      for (let r = 14; r >= 2; r--) if (r !== a && r !== b && rc[r]) { k = r; break; }
      return pack(2, [a, b, k]);
    }
    if (pairs.length === 1) {
      const a = pairs[0];
      const k = [a];
      for (let r = 14; r >= 2 && k.length < 4; r--) if (r !== a && rc[r]) k.push(r);
      return pack(1, k);
    }
    const k = [];
    for (let r = 14; r >= 2 && k.length < 5; r--) if (rc[r]) k.push(r);
    return pack(0, k);
  }

  const catOf = (score) => score >> 20;

  function describeScore(score) {
    const cat = score >> 20;
    const k1 = (score >> 16) & 15, k2 = (score >> 12) & 15;
    switch (cat) {
      case 8: return k1 === 14 ? 'Royal flush' : 'Straight flush, ' + RANK_NAME[k1] + ' high';
      case 7: return 'Four ' + RANK_PLURAL[k1];
      case 6: return 'Full house, ' + RANK_PLURAL[k1] + ' full of ' + RANK_PLURAL[k2];
      case 5: return 'Flush, ' + RANK_NAME[k1] + ' high';
      case 4: return 'Straight, ' + RANK_NAME[k1] + ' high';
      case 3: return 'Three ' + RANK_PLURAL[k1];
      case 2: return 'Two pair, ' + RANK_PLURAL[k1] + ' and ' + RANK_PLURAL[k2];
      case 1: return 'Pair of ' + RANK_PLURAL[k1];
      default: return RANK_NAME[k1].charAt(0).toUpperCase() + RANK_NAME[k1].slice(1) + ' high';
    }
  }

  // ---------- starting hands ----------
  // 169 classes ordered from best to worst for 6-max play. Built from nested
  // opening ranges (UTG, HJ, CO, BTN) and, inside each tier, equity against a random hand.
  const HAND_ORDER = ["AA","KK","QQ","JJ","TT","99","88","AKs","AQs","77","AJs","AKo","AQo","ATs","AJo","KQs","66","KJs","A9s","A8s","KQo","KTs","A7s","K9s","QJs","A6s","A5s","55","QTs","A4s","A3s","44","Q9s","A2s","JTs","J9s","33","T9s","T8s","98s","87s","76s","ATo","KJo","K8s","QJo","22","97s","86s","65s","A9o","A8o","KTo","QTo","K7s","K6s","K5s","Q8s","JTo","J8s","75s","54s","A7o","K9o","A5o","A6o","K8o","A3o","A4o","Q9o","A2o","K4s","K3s","Q7s","K2s","J9o","Q6s","J7s","Q5s","Q4s","T9o","T7s","J6s","T6s","98o","96s","85s","74s","64s","53s","43s","K7o","K6o","Q8o","K5o","K4o","Q7o","Q6o","K3o","Q3s","J8o","Q2s","K2o","Q5o","J5s","T8o","J7o","Q4o","J4s","T7o","Q3o","J3s","J6o","T5s","J2s","Q2o","97o","T4s","J4o","J5o","T6o","T3s","T2s","95s","87o","J3o","96o","J2o","T5o","94s","93s","T4o","86o","95o","T3o","84s","76o","92s","85o","T2o","94o","83s","82s","93o","75o","73s","63s","65o","84o","92o","74o","72s","52s","64o","54o","83o","62s","82o","42s","53o","73o","63o","32s","43o","72o","62o","52o","42o","32o"];
  const TIER_ENDS = [42,50,62,91]; // index (exclusive) where each tier ends in HAND_ORDER

  function handClass(c1, c2) {
    let r1 = rankOf(c1), r2 = rankOf(c2);
    if (r2 > r1) { const t = r1; r1 = r2; r2 = t; }
    if (r1 === r2) return rankChar(r1) + rankChar(r2);
    return rankChar(r1) + rankChar(r2) + (suitOf(c1) === suitOf(c2) ? 's' : 'o');
  }
  const combosOf = (cls) => (cls.length === 2 ? 6 : cls[2] === 's' ? 4 : 12);

  // percentile = share of all 1326 combos at least as good as this hand (0..1)
  const PCT = {};
  const PCT_START = {};
  (function () {
    let cum = 0;
    for (const cls of HAND_ORDER) {
      PCT_START[cls] = cum / 1326;
      cum += combosOf(cls);
      PCT[cls] = cum / 1326;
    }
  })();
  const handPct = (c1, c2) => PCT[handClass(c1, c2)];
  const tierPct = (t) => PCT[HAND_ORDER[TIER_ENDS[t] - 1]];

  // Index from a 2-card pair to its percentile, for fast range checks
  const PCT_TABLE = new Float32Array(52 * 52);
  for (let a = 0; a < 52; a++) for (let b = 0; b < 52; b++) if (a !== b) PCT_TABLE[a * 52 + b] = handPct(a, b);

  // Opening thresholds by position (percent of hands, as 0..1)
  const OPEN_PCT = {
    UTG: tierPct(0), HJ: tierPct(1), CO: tierPct(2), BTN: tierPct(3), SB: 0.36, BB: 0.12
  };

  // ---------- board reading ----------
  function straightOuts(mask) {
    // ranks that would complete a straight that the current mask does not have
    const have = straightHigh(mask);
    let n = 0;
    for (let r = 2; r <= 14; r++) {
      if (mask & (1 << r)) continue;
      const h = straightHigh(mask | (1 << r));
      if (h && h > have) n++;
    }
    return n;
  }

  // Describes a hole-card holding on a board: made hand, draws and a strength class.
  // cls: 3 strong, 2 medium made hand, 1 drawing, 0 nothing
  function readHand(hole, board) {
    const all = hole.concat(board);
    const score = evaluate(all);
    const cat = score >> 20;
    const boardScore = board.length >= 5 ? evaluate(board) : -1;
    const boardCat = board.length ? evalPartialCat(board) : 0;
    const boardRanks = board.map(rankOf).sort((a, b) => b - a);
    const topBoard = boardRanks[0] || 0;
    const h1 = rankOf(hole[0]), h2 = rankOf(hole[1]);
    const out = { score, cat, name: describeScore(score), draws: [], outs: 0, cls: 0, detail: '' };

    // draws (not on the river)
    if (board.length < 5 && board.length >= 3) {
      const sc = [0, 0, 0, 0];
      for (const c of all) sc[suitOf(c)]++;
      let flushDraw = false, nutFlushDraw = false;
      for (let s = 0; s < 4; s++) {
        if (sc[s] === 4 && (suitOf(hole[0]) === s || suitOf(hole[1]) === s) && cat < 5) {
          flushDraw = true;
          const hiHole = Math.max(suitOf(hole[0]) === s ? h1 : 0, suitOf(hole[1]) === s ? h2 : 0);
          nutFlushDraw = hiHole === 14;
        }
      }
      let mask = 0, bmask = 0;
      for (const c of all) mask |= 1 << rankOf(c);
      for (const c of board) bmask |= 1 << rankOf(c);
      let so = cat < 4 ? straightOuts(mask) : 0;
      if (so && straightOuts(bmask) >= so) so = 0; // the board alone makes this draw
      let outs = 0;
      if (flushDraw) { out.draws.push(nutFlushDraw ? 'nut flush draw' : 'flush draw'); outs += 9; }
      if (so >= 2) { out.draws.push('open-ended straight draw'); outs += flushDraw ? 6 : 8; }
      else if (so === 1) { out.draws.push('gutshot straight draw'); outs += flushDraw ? 3 : 4; }
      out.outs = outs;
    }

    // what the made hand means relative to the board
    const pairOnBoard = boardCat >= 1;
    if (cat >= 4) {
      // straight or better: make sure hole cards are part of it
      out.cls = boardScore === score ? 1 : 3;
      out.detail = boardScore === score ? 'the board plays (everyone shares it)' : '';
    } else if (cat === 3) {
      const t = (score >> 16) & 15;
      const usesHole = h1 === t || h2 === t;
      if (!usesHole) { out.cls = 0; out.detail = 'the three of a kind is on the board'; }
      else if (h1 === h2) { out.cls = 3; out.detail = 'a set, using your pocket pair'; }
      else { out.cls = 3; out.detail = 'trips, with one card from your hand'; }
    } else if (cat === 2) {
      const a = (score >> 16) & 15, b = (score >> 12) & 15;
      const uses = (r) => h1 === r || h2 === r;
      if (uses(a) && uses(b)) { out.cls = 3; out.detail = 'both your cards paired'; }
      else if (uses(a) || uses(b) || (h1 === h2 && (h1 === a || h1 === b))) {
        out.cls = pairOnBoard && !(h1 === h2) ? 2 : 3;
        out.detail = pairOnBoard ? 'one pair is on the board' : '';
        if (h1 === h2 && h1 > topBoard) { out.cls = 3; out.detail = 'overpair with a paired board'; }
      } else { out.cls = 0; out.detail = 'both pairs are on the board'; }
    } else if (cat === 1) {
      const p = (score >> 16) & 15;
      const usesHole = h1 === p || h2 === p;
      if (!usesHole) { out.cls = 0; out.detail = 'the pair is on the board'; }
      else if (h1 === h2) {
        if (p > topBoard) { out.cls = 3; out.detail = 'an overpair, above every board card'; }
        else if (p > (boardRanks[1] || 0)) { out.cls = 2; out.detail = 'a pocket pair below the top board card'; }
        else { out.cls = 1.5; out.detail = 'a small pocket pair'; }
      } else if (p === topBoard) {
        const kick = h1 === p ? h2 : h1;
        if (kick >= 12 || (kick === 11 && p === 14)) { out.cls = 3; out.detail = 'top pair, strong kicker'; }
        else { out.cls = 2; out.detail = kick >= 9 ? 'top pair, medium kicker' : 'top pair, weak kicker'; }
      } else if (p === boardRanks[1]) { out.cls = 1.5; out.detail = 'second pair'; }
      else { out.cls = 1.2; out.detail = 'a weak pair'; }
    } else {
      out.cls = 0;
      out.detail = h1 === 14 || h2 === 14 ? 'ace high' : 'no pair';
    }
    if (out.cls < 2 && out.outs >= 8) out.cls = Math.max(out.cls, 1);
    else if (out.cls < 1 && out.outs >= 4) out.cls = 0.6;
    return out;
  }

  function evalPartialCat(cards) {
    // simple category for 3-5 board cards: 0 none, 1 pair, 2 two pair, 3 trips+
    const cnt = {};
    let mx = 0, pairs = 0;
    for (const c of cards) { const r = rankOf(c); cnt[r] = (cnt[r] || 0) + 1; }
    for (const r in cnt) { mx = Math.max(mx, cnt[r]); if (cnt[r] === 2) pairs++; }
    if (mx >= 3) return 3;
    return pairs >= 2 ? 2 : pairs;
  }

  function boardTexture(board) {
    if (board.length < 3) return '';
    const sc = [0, 0, 0, 0];
    let mask = 0;
    for (const c of board) { sc[suitOf(c)]++; mask |= 1 << rankOf(c); }
    const maxSuit = Math.max.apply(null, sc);
    const notes = [];
    if (maxSuit >= 3) notes.push(board.length >= 3 && maxSuit >= 3 ? (maxSuit >= 4 ? 'four to a flush' : 'three of one suit') : '');
    else if (maxSuit === 2 && board.length === 3) notes.push('two of one suit');
    if (straightHigh(mask)) notes.push('a straight on board');
    else {
      // how connected: count ranks within a 5-rank window
      let best = 0;
      const m = mask & (1 << 14) ? mask | 2 : mask;
      for (let lo = 1; lo <= 10; lo++) {
        let n = 0;
        for (let r = lo; r < lo + 5; r++) if (m & (1 << r)) n++;
        best = Math.max(best, n);
      }
      if (best >= 3) notes.push('connected cards');
    }
    if (evalPartialCat(board) >= 1) notes.push('a paired board');
    const wet = maxSuit >= 3 || notes.indexOf('connected cards') >= 0 || (maxSuit === 2 && board.length === 3);
    return { wet, text: notes.filter(Boolean).join(', ') || 'a dry board' };
  }

  // ---------- equity ----------
  // ranges: array of {pctMax, aggr, calls} per opponent (or null for any hand)
  function rangeAccept(rg, a, b, board, rng) {
    if (!rg) return true;
    const pct = PCT_TABLE[a * 52 + b];
    if (pct > rg.pctMax + 1e-6) return false;
    if (board.length >= 3 && (rg.aggr || rg.calls)) {
      const cls = readHand([a, b], board).cls;
      let p = 1;
      const aw = cls >= 3 ? 1 : cls >= 2 ? 0.6 : cls >= 1 ? 0.5 : cls > 0 ? 0.35 : 0.15;
      const cw = cls >= 3 ? 1 : cls >= 2 ? 0.95 : cls >= 1 ? 0.75 : cls > 0 ? 0.5 : 0.25;
      for (let i = 0; i < (rg.aggr || 0); i++) p *= aw;
      for (let i = 0; i < (rg.calls || 0); i++) p *= cw;
      if (rng() > p) return false;
    }
    return true;
  }

  // Precompute an opponent's possible holdings once, weighted by how likely they are.
  function buildCombos(rg, dead, board, rng) {
    const list = [];
    const deadSet = new Uint8Array(52);
    for (const c of dead) deadSet[c] = 1;
    for (let a = 0; a < 52; a++) {
      if (deadSet[a]) continue;
      for (let b = a + 1; b < 52; b++) {
        if (deadSet[b]) continue;
        if (rg) {
          if (PCT_TABLE[a * 52 + b] > rg.pctMax + 1e-6) continue;
        }
        let w = 1;
        if (rg && board.length >= 3 && (rg.aggr || rg.calls)) {
          const cls = readHand([a, b], board).cls;
          const aw = cls >= 3 ? 1 : cls >= 2 ? 0.6 : cls >= 1 ? 0.5 : cls > 0 ? 0.35 : 0.15;
          const cw = cls >= 3 ? 1 : cls >= 2 ? 0.95 : cls >= 1 ? 0.75 : cls > 0 ? 0.5 : 0.25;
          w = Math.pow(aw, rg.aggr || 0) * Math.pow(cw, rg.calls || 0);
        }
        list.push(a, b, w);
      }
    }
    // cumulative weights for sampling
    const n = list.length / 3;
    const cum = new Float64Array(n);
    let t = 0;
    for (let i = 0; i < n; i++) { t += list[i * 3 + 2]; cum[i] = t; }
    return { list, cum, total: t, n };
  }

  function sampleCombo(cb, used, rng) {
    for (let tries = 0; tries < 60; tries++) {
      const x = rng() * cb.total;
      let lo = 0, hi = cb.n - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (cb.cum[mid] < x) lo = mid + 1; else hi = mid; }
      const a = cb.list[lo * 3], b = cb.list[lo * 3 + 1];
      if (!used[a] && !used[b]) return [a, b];
    }
    return null;
  }

  function equity(hero, board, ranges, iters, rng) {
    rng = rng || Math.random;
    iters = iters || 1500;
    const dead = hero.concat(board);
    const combos = ranges.map((rg) => buildCombos(rg, dead, board, rng));
    for (let i = 0; i < combos.length; i++) if (combos[i].n === 0 || combos[i].total <= 0) combos[i] = buildCombos(null, dead, board, rng);
    let win = 0, n = 0;
    const used = new Uint8Array(52);
    const cards = new Array(7);
    for (let it = 0; it < iters; it++) {
      used.fill(0);
      for (const c of dead) used[c] = 1;
      const opp = [];
      let ok = true;
      // sample opponents in a random order so tight ranges do not always pick first
      const order = ranges.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
      for (const oi of order) {
        let h = sampleCombo(combos[oi], used, rng);
        if (!h) { h = sampleCombo(buildCombos(null, dead, board, rng), used, rng); }
        if (!h) { ok = false; break; }
        used[h[0]] = 1; used[h[1]] = 1;
        opp.push(h);
      }
      if (!ok) continue;
      const b = board.slice();
      while (b.length < 5) {
        const c = Math.floor(rng() * 52);
        if (!used[c]) { used[c] = 1; b.push(c); }
      }
      cards.length = 0;
      const hs = evaluate(hero.concat(b));
      let best = hs, ties = 1, heroBest = true;
      for (const h of opp) {
        const s = evaluate([h[0], h[1]].concat(b));
        if (s > best) { best = s; heroBest = false; ties = 1; }
        else if (s === best) { ties++; }
      }
      if (heroBest && best === hs) win += 1 / ties;
      n++;
    }
    return n ? win / n : 0;
  }

  // ---------- table ----------
  const STREETS = ['preflop', 'flop', 'turn', 'river'];

  function positionNames(n) {
    // positions in seat order starting at the button
    if (n === 2) return ['BTN', 'BB'];
    if (n === 3) return ['BTN', 'SB', 'BB'];
    if (n === 4) return ['BTN', 'SB', 'BB', 'CO'];
    if (n === 5) return ['BTN', 'SB', 'BB', 'HJ', 'CO'];
    return ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'];
  }

  const POS_PLAIN = {
    UTG: 'under the gun (first to act, five players behind you)',
    HJ: 'the hijack (four players behind you)',
    CO: 'the cutoff (three players behind you)',
    BTN: 'the button (you act last after the flop)',
    SB: 'the small blind (you act first after the flop)',
    BB: 'the big blind (you already put in a full bet)'
  };

  class Table {
    constructor(opts) {
      opts = opts || {};
      this.sb = opts.sb || 1;
      this.bb = opts.bb || 2;
      this.rng = opts.rng || Math.random;
      this.players = (opts.players || []).map((p, i) => Object.assign({
        seat: i, name: 'P' + i, stack: 200, isHero: false, style: null
      }, p));
      this.button = opts.button != null ? opts.button : 0;
      this.handNo = 0;
      this.log = [];
      this.board = [];
      this.result = null;
      this.currentBet = 0;
      this.street = 'preflop';
      this.toAct = -1;
      for (const p of this.players) { p.cards = []; p.bet = 0; p.totalIn = 0; p.dealt = false; p.folded = false; p.lastAction = ''; }
      this.over = true;
    }

    next(i) { return (i + 1) % this.players.length; }
    inHand(i) { const p = this.players[i]; return p.dealt && !p.folded; }
    canAct(i) { const p = this.players[i]; return p.dealt && !p.folded && !p.allIn; }

    position(i) {
      const n = this.players.filter((p) => p.dealt).length;
      const names = positionNames(n);
      let k = 0, j = this.button;
      for (let s = 0; s < this.players.length; s++) {
        if (j === i) return names[k] || '';
        if (this.players[j].dealt) k++;
        j = this.next(j);
      }
      return '';
    }

    startHand(opts) {
      opts = opts || {};
      this.handNo++;
      const live = this.players.filter((p) => p.stack > 0);
      if (live.length < 2) throw new Error('need two players with chips');
      // move the button to the next player with chips
      if (this.handNo > 1 || opts.moveButton) {
        let b = this.next(this.button);
        while (this.players[b].stack <= 0) b = this.next(b);
        this.button = b;
      } else {
        while (this.players[this.button].stack <= 0) this.button = this.next(this.button);
      }
      this.deck = opts.deck ? opts.deck.slice() : shuffledDeck(this.rng);
      this.board = [];
      this.street = 'preflop';
      this.log = [];
      this.over = false;
      this.result = null;
      this.raiseRound = 0;
      this.numRaises = 0; // preflop raises so far (open raise = 1)
      this.runout = false;
      this.preflopAggressor = -1;
      this.streetAggressor = -1;
      for (const p of this.players) {
        p.dealt = p.stack > 0;
        p.folded = !p.dealt;
        p.allIn = false;
        p.bet = 0;
        p.totalIn = 0;
        p.acted = false;
        p.actedAt = -1;
        p.cards = [];
        p.lastAction = '';
        p.range = { pctMax: 1, aggr: 0, calls: 0 };
        p.startStack = p.stack;
        p.vpip = false; p.pfr = false;
      }
      // deal two cards each, starting left of the button
      let j = this.next(this.button);
      for (let r = 0; r < 2; r++) {
        for (let s = 0; s < this.players.length; s++) {
          const idx = (j + s) % this.players.length;
          if (this.players[idx].dealt) this.players[idx].cards.push(this.deck.pop());
        }
      }
      const dealtCount = this.players.filter((p) => p.dealt).length;
      let sbI, bbI;
      if (dealtCount === 2) { sbI = this.button; bbI = this.nextDealt(sbI); }
      else { sbI = this.nextDealt(this.button); bbI = this.nextDealt(sbI); }
      this.sbIdx = sbI; this.bbIdx = bbI;
      this.post(sbI, this.sb, 'SB');
      this.post(bbI, this.bb, 'BB');
      this.currentBet = this.bb;
      this.lastRaiseSize = this.bb;
      this.toAct = this.nextActor(bbI);
      this.players[bbI].range.pctMax = 1;
      this.players[sbI].range.pctMax = 1;
      this.checkProgress();
    }

    nextDealt(i) { let j = this.next(i); while (!this.players[j].dealt) j = this.next(j); return j; }

    nextActor(i) {
      let j = this.next(i);
      for (let s = 0; s < this.players.length; s++) {
        if (this.canAct(j)) return j;
        j = this.next(j);
      }
      return -1;
    }

    post(i, amt, label) {
      const p = this.players[i];
      const a = Math.min(amt, p.stack);
      p.stack -= a; p.bet += a; p.totalIn += a;
      if (p.stack === 0) p.allIn = true;
      this.log.push({ street: 'preflop', i, type: 'post', amount: a, label });
    }

    pot() { return this.players.reduce((s, p) => s + p.totalIn, 0); }

    legal(i) {
      const p = this.players[i];
      const toCall = Math.min(this.currentBet - p.bet, p.stack);
      const others = this.players.filter((q, k) => k !== i && this.canAct(k)).length;
      const reopened = !p.acted || p.actedAt < this.raiseRound;
      const canRaise = p.stack > toCall && others > 0 && reopened;
      const maxTo = p.bet + p.stack;
      let minTo = this.currentBet + this.lastRaiseSize;
      if (this.currentBet === 0) minTo = Math.max(this.bb, 1);
      if (minTo > maxTo) minTo = maxTo;
      return { toCall, canCheck: toCall === 0, canRaise, minTo, maxTo, currentBet: this.currentBet, isBet: this.currentBet === 0 || (this.street === 'preflop' && false) };
    }

    act(i, action) {
      if (this.over) throw new Error('hand is over');
      if (i !== this.toAct) throw new Error('not your turn');
      const p = this.players[i];
      const lg = this.legal(i);
      const potBefore = this.pot();
      const entry = { street: this.street, i, type: action.type, potBefore, toCall: lg.toCall, betBefore: this.currentBet, numRaisesBefore: this.numRaises };
      const pre = this.street === 'preflop';
      if (action.type === 'fold') {
        if (lg.toCall === 0) { action = { type: 'check' }; entry.type = 'check'; }
        else { p.folded = true; p.lastAction = 'Fold'; }
      }
      if (action.type === 'check') {
        if (lg.toCall > 0) throw new Error('cannot check');
        p.lastAction = 'Check';
        if (pre && i === this.bbIdx) p.range.pctMax = 1;
      } else if (action.type === 'call') {
        if (lg.toCall === 0) { entry.type = 'check'; p.lastAction = 'Check'; }
        else {
          const a = lg.toCall;
          p.stack -= a; p.bet += a; p.totalIn += a;
          if (p.stack === 0) p.allIn = true;
          entry.amount = a;
          p.lastAction = p.allIn ? 'All-in' : 'Call ' + a;
          if (pre) {
            p.vpip = true;
            if (this.numRaises === 0) p.range.pctMax = i === this.sbIdx ? 0.7 : 0.6; // limp / complete
            else if (this.numRaises === 1) p.range.pctMax = i === this.bbIdx ? 0.5 : 0.3;
            else if (this.numRaises === 2) p.range.pctMax = 0.1;
            else p.range.pctMax = 0.05;
          } else p.range.calls++;
        }
      } else if (action.type === 'raise') {
        if (!lg.canRaise) throw new Error('cannot raise');
        let to = Math.round(action.to);
        if (to >= lg.maxTo) to = lg.maxTo;
        if (to < lg.minTo) throw new Error('raise too small');
        const add = to - p.bet;
        p.stack -= add; p.bet = to; p.totalIn += add;
        if (p.stack === 0) p.allIn = true;
        const size = to - this.currentBet;
        if (size >= this.lastRaiseSize) { this.lastRaiseSize = size; this.raiseRound++; }
        const wasBet = this.currentBet === 0;
        this.currentBet = Math.max(this.currentBet, to);
        entry.to = to; entry.amount = add;
        entry.type = wasBet ? 'bet' : 'raise';
        p.lastAction = p.allIn ? 'All-in ' + to : (wasBet ? 'Bet ' : 'Raise to ') + to;
        this.streetAggressor = i;
        if (pre) {
          p.vpip = true; p.pfr = true;
          const pos = this.position(i);
          if (this.numRaises === 0) p.range.pctMax = Math.max(OPEN_PCT[pos] || 0.3, 0.1);
          else if (this.numRaises === 1) p.range.pctMax = 0.08;
          else if (this.numRaises === 2) p.range.pctMax = 0.035;
          else p.range.pctMax = 0.025;
          this.numRaises++;
          this.preflopAggressor = i;
        } else p.range.aggr++;
      }
      p.acted = true;
      p.actedAt = this.raiseRound;
      this.log.push(entry);
      this.toAct = this.nextActor(i);
      this.checkProgress();
      return entry;
    }

    needsAction(i) {
      const p = this.players[i];
      if (!this.canAct(i)) return false;
      return !p.acted || p.bet < this.currentBet;
    }

    checkProgress() {
      if (this.over) return;
      const alive = this.players.map((p, i) => i).filter((i) => this.inHand(i));
      if (alive.length === 1) { this.finish(); return; }
      const pending = alive.filter((i) => this.needsAction(i));
      // if only one player can still act and nobody bet into them, nothing to do
      const actors = alive.filter((i) => this.canAct(i));
      if (pending.length === 0 || (actors.length <= 1 && pending.length === 0)) {
        this.endStreet();
        return;
      }
      if (actors.length === 1 && pending.length === 1 && this.players[pending[0]].bet >= this.currentBet) {
        this.endStreet();
        return;
      }
      // move toAct to the next player who needs to act
      if (this.toAct === -1 || !this.needsAction(this.toAct)) {
        let j = this.toAct === -1 ? this.button : this.toAct;
        for (let s = 0; s < this.players.length; s++) {
          j = this.next(j);
          if (this.needsAction(j)) { this.toAct = j; break; }
        }
      }
    }

    endStreet() {
      for (const p of this.players) { p.bet = 0; p.acted = false; p.actedAt = -1; }
      this.currentBet = 0;
      this.lastRaiseSize = this.bb;
      this.raiseRound = 0;
      this.streetAggressor = -1;
      const actors = this.players.map((p, i) => i).filter((i) => this.canAct(i));
      if (this.street === 'river') { this.finish(); return; }
      const idx = STREETS.indexOf(this.street);
      this.street = STREETS[idx + 1];
      this.deck.pop(); // burn
      if (this.street === 'flop') this.board.push(this.deck.pop(), this.deck.pop(), this.deck.pop());
      else this.board.push(this.deck.pop());
      this.log.push({ street: this.street, type: 'deal', board: this.board.slice() });
      for (const p of this.players) if (!p.folded) p.lastAction = p.allIn ? 'All-in' : '';
      if (actors.length <= 1) {
        // everyone left is all in: run the board out
        this.runout = true;
        this.endStreet();
        return;
      }
      this.toAct = this.nextActor(this.button);
    }

    finish() {
      this.over = true;
      this.toAct = -1;
      const alive = this.players.map((p, i) => i).filter((i) => this.inHand(i));
      const res = { winners: [], showdown: false, pots: [], scores: {} };
      const total = this.pot();
      if (alive.length === 1) {
        const w = alive[0];
        // return uncalled chips are already part of the pot; winner takes everything
        this.players[w].stack += total;
        res.winners.push({ i: w, amount: total, hand: '' });
        res.pots.push({ amount: total, winners: [w] });
      } else {
        res.showdown = true;
        while (this.board.length < 5) this.board.push(this.deck.pop());
        for (const i of alive) {
          res.scores[i] = evaluate(this.players[i].cards.concat(this.board));
        }
        const contrib = this.players.map((p) => p.totalIn);
        const won = {};
        while (true) {
          const levels = alive.filter((i) => contrib[i] > 0).map((i) => contrib[i]);
          if (!levels.length) {
            // folded money above every live contribution goes to the best remaining hand
            const rest = contrib.reduce((s, c) => s + c, 0);
            if (rest > 0) {
              const best = Math.max.apply(null, alive.map((i) => res.scores[i]));
              const ws = alive.filter((i) => res.scores[i] === best);
              this.award(ws, rest, won);
              res.pots.push({ amount: rest, winners: ws });
              contrib.fill(0);
            }
            break;
          }
          const level = Math.min.apply(null, levels);
          let amount = 0;
          const eligible = alive.filter((i) => contrib[i] > 0);
          for (let k = 0; k < contrib.length; k++) {
            const take = Math.min(contrib[k], level);
            amount += take; contrib[k] -= take;
          }
          const best = Math.max.apply(null, eligible.map((i) => res.scores[i]));
          const ws = eligible.filter((i) => res.scores[i] === best);
          this.award(ws, amount, won);
          res.pots.push({ amount, winners: ws });
        }
        for (const i in won) res.winners.push({ i: +i, amount: won[i], hand: describeScore(res.scores[i]) });
      }
      for (const p of this.players) p.net = p.stack - p.startStack;
      this.result = res;
    }

    award(ws, amount, won) {
      // odd chips go to the first winner left of the button
      const ordered = ws.slice().sort((a, b) => ((a - this.button - 1 + 60) % this.players.length) - ((b - this.button - 1 + 60) % this.players.length));
      const share = Math.floor(amount / ws.length);
      let odd = amount - share * ws.length;
      for (const w of ordered) {
        let a = share;
        if (odd > 0) { a++; odd--; }
        this.players[w].stack += a;
        won[w] = (won[w] || 0) + a;
      }
    }

    opponentsOf(i) { return this.players.map((p, k) => k).filter((k) => k !== i && this.inHand(k)); }

    inPosition(i) {
      // true when i acts last after the flop among players still in
      const alive = this.players.map((p, k) => k).filter((k) => this.inHand(k));
      let last = -1, j = this.button;
      for (let s = 0; s < this.players.length; s++) {
        j = this.next(j);
        if (alive.indexOf(j) >= 0) last = j;
      }
      return last === i;
    }
  }

  // ---------- shared decision maths ----------
  function valueThreshold(nOpp) {
    const fair = 1 / (nOpp + 1);
    return Math.min(0.85, fair + (1 - fair) * 0.25);
  }

  function preflopSituation(t, i) {
    const p = t.players[i];
    const pos = t.position(i);
    const raises = t.numRaises;
    let limpers = 0, openerPos = null, lastRaiser = -1;
    for (const e of t.log) {
      if (e.street !== 'preflop') continue;
      if (e.type === 'call' && e.numRaisesBefore === 0 && e.i !== t.sbIdx) limpers++;
      if (e.type === 'raise' || e.type === 'bet') { lastRaiser = e.i; if (e.numRaisesBefore === 0) openerPos = t.position(e.i); }
    }
    const toCall = Math.min(t.currentBet - p.bet, p.stack);
    return { pos, raises, limpers, openerPos, lastRaiser, toCall, inPos: lastRaiser >= 0 ? actsAfter(t, i, lastRaiser) : false };
  }

  function actsAfter(t, i, j) {
    // after the flop, does seat i act after seat j? (BTN last, SB first)
    const order = (k) => (k - t.button - 1 + t.players.length * 2) % t.players.length;
    return order(i) > order(j);
  }

  // Standard preflop plan for seat i. Returns {action, to, reason, thr}
  function preflopPlan(t, i, adj) {
    adj = adj || 0;
    const p = t.players[i];
    const cls = handClass(p.cards[0], p.cards[1]);
    const pct = PCT[cls];
    const s = preflopSituation(t, i);
    const bb = t.bb;
    const effStack = Math.min(p.stack + p.bet, Math.max.apply(null, t.opponentsOf(i).map((k) => t.players[k].stack + t.players[k].bet)));
    const plan = { cls, pct, pos: s.pos, situation: s, action: 'fold', to: 0, thr: 0, callThr: 0, raiseThr: 0 };
    if (s.raises === 0) {
      if (s.pos === 'BB') {
        plan.raiseThr = 0.12 + adj * 0.5;
        if (pct <= plan.raiseThr && s.limpers > 0) { plan.action = 'raise'; plan.to = bb * (4 + s.limpers); }
        else if (pct <= 0.03 && s.limpers === 0) { plan.action = 'raise'; plan.to = bb * 3; }
        else plan.action = 'check';
        plan.callThr = 1;
        return plan;
      }
      let thr = (OPEN_PCT[s.pos] || 0.25) + adj;
      if (s.limpers) thr = Math.max(0.06, thr * 0.75); // isolate a bit tighter
      plan.thr = thr; plan.raiseThr = thr;
      if (pct <= thr) {
        plan.action = 'raise';
        plan.to = s.pos === 'SB' ? bb * 3 : Math.round(bb * (2.5 + s.limpers));
      } else if (s.pos === 'SB' && s.limpers > 0 && pct <= 0.5) {
        plan.action = 'call'; plan.callThr = 0.5;
      } else plan.action = 'fold';
      return plan;
    }
    const callAmt = s.toCall;
    const potOdds = callAmt / (t.pot() + callAmt);
    if (s.raises === 1) {
      const openR = OPEN_PCT[s.openerPos] || 0.3;
      let threeBet = Math.max(0.025, openR * 0.2) + adj * 0.3;
      let call = s.pos === 'BB' ? Math.min(0.55, openR * 0.95) : s.inPos ? openR * 0.5 : openR * 0.3;
      if (s.pos === 'SB') call = openR * 0.25;
      call += adj;
      // a big raise needs a tighter call
      const raiseSizeBB = t.currentBet / bb;
      if (raiseSizeBB > 4) call *= 4 / raiseSizeBB;
      if (callAmt > 0.3 * effStack) { call = Math.min(call, 0.06); threeBet = Math.min(threeBet, 0.03); }
      plan.callThr = call; plan.raiseThr = threeBet;
      if (pct <= threeBet) {
        plan.action = 'raise';
        plan.to = Math.round(t.currentBet * (s.pos === 'SB' || s.pos === 'BB' ? 4 : 3));
        if (plan.to > effStack * 0.4) plan.to = effStack;
      } else if (pct <= call) plan.action = 'call';
      else plan.action = 'fold';
      plan.potOdds = potOdds;
      return plan;
    }
    if (s.raises === 2) {
      // facing a 3-bet
      const wasOpener = p.pfr;
      plan.raiseThr = 0.025 + adj * 0.1;
      plan.callThr = (wasOpener ? 0.065 : 0.03) + adj * 0.2;
      if (callAmt > 0.35 * effStack) plan.callThr = Math.min(plan.callThr, 0.035);
      if (pct <= plan.raiseThr) {
        plan.action = 'raise';
        plan.to = Math.round(t.currentBet * 2.3);
        if (plan.to > effStack * 0.4) plan.to = effStack;
      } else if (pct <= plan.callThr) plan.action = 'call';
      else plan.action = 'fold';
      return plan;
    }
    // facing a 4-bet or more
    plan.raiseThr = 0.012;
    plan.callThr = 0.025 + adj * 0.1;
    if (pct <= plan.raiseThr) { plan.action = 'raise'; plan.to = effStack; }
    else if (pct <= plan.callThr) plan.action = 'call';
    else plan.action = 'fold';
    return plan;
  }

  function opponentRanges(t, i) {
    return t.opponentsOf(i).map((k) => t.players[k].range);
  }

  // ---------- bots ----------
  const STYLES = {
    rock: { name: 'Tight', adj: -0.05, aggr: 0.35, bluff: 0.03, callSlack: -0.03 },
    tag: { name: 'Solid', adj: 0, aggr: 0.6, bluff: 0.08, callSlack: 0 },
    lag: { name: 'Aggressive', adj: 0.08, aggr: 0.8, bluff: 0.16, callSlack: 0.02 },
    station: { name: 'Calls a lot', adj: 0.15, aggr: 0.25, bluff: 0.03, callSlack: 0.12 },
    maniac: { name: 'Wild', adj: 0.2, aggr: 0.9, bluff: 0.25, callSlack: 0.06 }
  };

  function roundBet(x, lg) {
    let v = Math.round(x);
    if (v < lg.minTo) v = lg.minTo;
    if (v > lg.maxTo) v = lg.maxTo;
    if (lg.maxTo - v < lg.maxTo * 0.15) v = lg.maxTo; // nearly all in: just shove
    return v;
  }

  function botDecide(t, i, rng) {
    rng = rng || t.rng || Math.random;
    const p = t.players[i];
    const st = STYLES[p.style] || STYLES.tag;
    const lg = t.legal(i);
    if (t.street === 'preflop') {
      const plan = preflopPlan(t, i, st.adj + (rng() - 0.5) * 0.04);
      let action = plan.action;
      // occasional light 3-bets from aggressive styles
      if (action === 'fold' && t.numRaises === 1 && plan.pct < 0.45 && rng() < st.bluff * 0.5) action = 'raise';
      if (action === 'raise' && lg.canRaise) {
        let to = plan.to || Math.round(t.currentBet * 3);
        if (to <= t.currentBet) to = t.currentBet * 3;
        return { type: 'raise', to: roundBet(to, lg) };
      }
      if (action === 'raise') return { type: 'call' };
      if (action === 'call') return { type: 'call' };
      if (action === 'check' || lg.toCall === 0) return { type: 'check' };
      return { type: 'fold' };
    }
    const opps = t.opponentsOf(i);
    const eq = equity(p.cards, t.board, opponentRanges(t, i), 260, rng);
    const read = readHand(p.cards, t.board);
    const pot = t.pot();
    const n = opps.length;
    const river = t.street === 'river';
    if (lg.toCall > 0) {
      const need = lg.toCall / (pot + lg.toCall);
      let have = eq + st.callSlack;
      if (!river && read.outs >= 8) have += 0.05;
      if (have > 0.72 && lg.canRaise && rng() < st.aggr) {
        return { type: 'raise', to: roundBet(t.currentBet + (pot + lg.toCall) * (0.6 + rng() * 0.4), lg) };
      }
      if (!river && read.outs >= 8 && lg.canRaise && rng() < st.bluff * 0.7 && n === 1) {
        return { type: 'raise', to: roundBet(t.currentBet + (pot + lg.toCall) * 0.7, lg) };
      }
      if (have >= need + 0.02) return { type: 'call' };
      if (rng() < st.bluff * 0.08 && lg.canRaise && n === 1) return { type: 'raise', to: roundBet(t.currentBet + pot, lg) };
      return { type: 'fold' };
    }
    const vt = valueThreshold(n);
    const sizeFrac = 0.5 + rng() * 0.3;
    if (eq >= vt && lg.canRaise) {
      if (rng() < 0.12 && !river) return { type: 'check' }; // slowplay now and then
      return { type: 'raise', to: roundBet(pot * sizeFrac, lg) };
    }
    if (lg.canRaise && t.street === 'flop' && t.preflopAggressor === i && n <= 2 && rng() < (n === 1 ? 0.55 : 0.3) * (0.6 + st.aggr * 0.6)) {
      return { type: 'raise', to: roundBet(pot * (0.33 + rng() * 0.2), lg) };
    }
    if (lg.canRaise && !river && read.outs >= 8 && rng() < st.aggr * 0.6) {
      return { type: 'raise', to: roundBet(pot * 0.55, lg) };
    }
    if (lg.canRaise && n === 1 && rng() < st.bluff) {
      return { type: 'raise', to: roundBet(pot * 0.6, lg) };
    }
    return { type: 'check' };
  }

  // ---------- coach ----------
  const pctText = (x) => Math.round(x * 100) + '%';

  function describeHole(cls) {
    const r1 = cls[0], r2 = cls[1];
    if (cls.length === 2) return 'pocket ' + RANK_PLURAL[RANKS.indexOf(r1) + 2];
    const n1 = RANK_NAME[RANKS.indexOf(r1) + 2], n2 = RANK_NAME[RANKS.indexOf(r2) + 2];
    return n1 + '-' + n2 + (cls[2] === 's' ? ' suited' : ' offsuit');
  }

  function rankText(pct) {
    if (pct > 0.5) return 'in the bottom ' + Math.max(1, Math.round((1 - PCT_START_OF(pct)) * 100)) + '% of hands';
    return 'in ' + topPctText(pct) + ' of hands';
  }
  const PCT_START_OF = (pct) => pct;

  function topPctText(pct) {
    const v = pct * 100;
    if (v < 1) return 'the top 1%';
    return 'the top ' + (v < 10 ? v.toFixed(1).replace('.0', '') : Math.round(v)) + '%';
  }

  // Analyse a decision for seat i before they act. Heavy work (equity) happens here.
  function analyze(t, i, opts) {
    opts = opts || {};
    const p = t.players[i];
    const lg = t.legal(i);
    const pot = t.pot();
    const bb = t.bb;
    const a = { street: t.street, pos: t.position(i), pot, toCall: lg.toCall, legal: lg, bb, stack: p.stack, facts: [] };
    a.opps = t.opponentsOf(i).length;
    a.inPos = t.inPosition(i);
    if (t.street === 'preflop') {
      const plan = preflopPlan(t, i, 0);
      a.plan = plan;
      a.cls = plan.cls;
      a.pct = plan.pct;
      a.situation = plan.situation;
      a.rec = plan.action;
      a.recTo = plan.to;
      const s = plan.situation;
      a.handText = cap(describeHole(plan.cls)) + ' (' + plan.cls + '), ' + rankText(plan.pct);
      a.posText = 'You are in ' + (POS_PLAIN[s.pos] || s.pos) + '.';
      if (s.raises === 0) a.sitText = s.limpers ? s.limpers + (s.limpers > 1 ? ' players limped' : ' player limped') + ' in front of you.' : (s.pos === 'BB' ? 'Nobody raised.' : 'Nobody has raised yet.');
      else if (s.raises === 1) a.sitText = 'A player in ' + (s.openerPos || '?') + ' raised to ' + t.currentBet + '.';
      else if (s.raises === 2) a.sitText = 'You are facing a re-raise (3-bet) to ' + t.currentBet + '.';
      else a.sitText = 'You are facing a ' + (s.raises + 1) + '-bet to ' + t.currentBet + '.';
      if (lg.toCall > 0) a.potOdds = lg.toCall / (pot + lg.toCall);
      // a quick equity number to show
      a.equity = equity(p.cards, [], opponentRanges(t, i).map((r) => (r.pctMax >= 1 && s.raises === 0 ? { pctMax: 0.6 } : r)), opts.iters || 900);
      return a;
    }
    const read = readHand(p.cards, t.board);
    a.read = read;
    a.texture = boardTexture(t.board);
    a.equity = equity(p.cards, t.board, opponentRanges(t, i), opts.iters || 1600);
    a.vt = valueThreshold(a.opps);
    if (lg.toCall > 0) a.potOdds = lg.toCall / (pot + lg.toCall);
    a.implied = 0;
    if (t.street !== 'river' && read.outs >= 8) a.implied = t.street === 'flop' ? 0.05 : 0.04;
    a.aggressor = t.preflopAggressor === i;
    a.spr = p.stack / Math.max(1, pot);
    let rec;
    if (lg.toCall > 0) {
      const need = a.potOdds;
      if (a.equity >= Math.max(0.6, need + 0.25) && a.equity >= a.vt && lg.canRaise) rec = 'raise';
      else if (a.equity + a.implied >= need) rec = 'call';
      else rec = 'fold';
    } else {
      if (a.equity >= a.vt && lg.canRaise) rec = 'bet';
      else if (lg.canRaise && t.street !== 'river' && read.outs >= 8 && a.opps <= 2) rec = 'bet';
      else if (lg.canRaise && t.street === 'flop' && a.aggressor && a.opps === 1 && a.equity >= 0.35) rec = 'bet';
      else rec = 'check';
    }
    a.rec = rec;
    if (rec === 'bet') a.recTo = Math.max(lg.minTo, Math.round(pot * (a.texture.wet ? 0.66 : 0.5)));
    if (rec === 'raise') a.recTo = Math.max(lg.minTo, Math.round(t.currentBet + (pot + lg.toCall) * 0.75));
    return a;
  }

  // Short plain-language hint shown before acting
  function hintText(a) {
    const v = (x) => (x === 'raise' && a.street !== 'preflop' && a.toCall === 0 ? 'bet' : x);
    const act = v(a.rec);
    const size = a.recTo ? (act === 'bet' ? ' about ' : ' to about ') + a.recTo : '';
    const lines = [];
    if (a.street === 'preflop') {
      const pl = a.plan;
      if (act === 'raise' && a.situation.raises === 0) lines.push('Raise' + size + '. ' + cap(describeHole(a.cls)) + ' is inside a normal opening range from ' + a.pos + ' (about ' + topPctText(pl.thr) + ' of hands).');
      else if (act === 'raise') lines.push('Re-raise' + size + '. This hand is strong enough to build the pot against their range.');
      else if (act === 'call') lines.push('Call. The hand is good enough to see a flop at this price, but not strong enough to re-raise.');
      else if (act === 'check') lines.push('Check. You get to see the flop for free.');
      else lines.push('Fold. From ' + a.pos + ' ' + (a.situation.raises ? 'against this raise ' : '') + 'you want roughly ' + topPctText(a.situation.raises ? pl.callThr : pl.thr) + ' of hands, and ' + a.cls + ' is outside that.');
      return lines.join(' ');
    }
    if (act === 'fold') lines.push('Fold. You need to win ' + pctText(a.potOdds) + ' of the time to call, and you win about ' + pctText(a.equity) + '.');
    else if (act === 'call') lines.push('Call. You need ' + pctText(a.potOdds) + ' and you win about ' + pctText(a.equity) + (a.implied ? ', plus a bit more when your draw hits and they pay you' : '') + '.');
    else if (act === 'raise') lines.push('Raise' + size + '. You win about ' + pctText(a.equity) + ', so you want more money in.');
    else if (act === 'bet') {
      if (a.equity >= a.vt && a.read.cls < 2) lines.push('Bet' + size + '. Your draw is strong: you win about ' + pctText(a.equity) + ' already, and a bet can take the pot now.');
      else if (a.equity >= a.vt) lines.push('Bet' + size + ' for value. You are ahead of most hands that can call.');
      else if (a.read.outs >= 8) lines.push('Bet' + size + ' as a semi-bluff. They may fold now, and your draw can still hit.');
      else lines.push('A small bet' + size + ' works here: you raised before the flop, so they expect you to have it.');
    } else lines.push('Check. Your hand is not strong enough to bet for value, and a bet would mostly get called by better hands.');
    return lines.join(' ');
  }

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function withArticle(name) {
    const n = name.toLowerCase();
    if (/^(pair|straight|flush|full|royal|nut|gutshot|open)/.test(n)) return (/^open/.test(n) ? 'an ' : 'a ') + n;
    return n;
  }

  // Grade the action the player took. action: {type, to}
  // returns {grade: 'good'|'close'|'mistake', leak, title, text, cost}
  function grade(a, action) {
    const type = action.type === 'fold' && a.toCall === 0 ? 'check' : action.type;
    if (a.street === 'preflop') return gradePre(a, type, action);
    return gradePost(a, type, action);
  }

  function gradePre(a, type, action) {
    const pl = a.plan;
    const s = a.situation;
    const bb = a.bb;
    const handL = describeHole(a.cls) + ' (' + a.cls + ')';
    const hand = cap(handL);
    const top = rankText(a.pct);
    const out = { grade: 'good', leak: null, title: '', text: '', street: 'preflop' };
    const voluntary = type === 'call' || type === 'raise';
    if (s.raises === 0 && s.pos === 'BB') {
      if (type === 'check') { out.title = 'Fine check'; out.text = 'Free flop from the big blind.'; if (pl.action === 'raise') { out.grade = 'close'; out.title = 'Could raise'; out.text = hand + ' is strong enough to raise the limpers and take the lead.'; } return out; }
      if (type === 'raise') {
        if (a.pct <= 0.3) { out.title = 'Good raise'; out.text = 'Raising a strong hand from the big blind builds a pot you are likely to win.'; return out; }
        out.grade = 'close'; out.title = 'Loose raise'; out.text = 'Raising ' + hand + ' from the big blind risks chips out of position with a so-so hand. Checking is cheaper.'; out.leak = 'loosePre'; return out;
      }
    }
    if (s.raises === 0) {
      if (pl.action === 'raise') {
        if (type === 'raise') {
          const toBB = action.to / bb;
          const ideal = pl.to / bb;
          if (toBB > ideal * 1.8 && action.to < a.stack + 0) {
            out.grade = 'close'; out.leak = 'sizing'; out.title = 'Right idea, big size';
            out.text = 'Raising is right, but ' + action.to + ' is large. About ' + pl.to + ' (' + ideal + ' big blinds) gets the same folds and risks less when someone has a big hand.';
            return out;
          }
          if (action.to >= a.stack * 0.9 && a.stack > 25 * bb && a.pct > 0.02) {
            out.grade = 'mistake'; out.leak = 'sizing'; out.title = 'Overbet all-in';
            out.text = 'Moving all in with ' + a.stack / bb + ' big blinds only gets called by better hands. A normal raise to about ' + pl.to + ' wins the same pots and loses far less.';
            return out;
          }
          out.title = 'Good open'; out.text = hand + ' is ' + top + ', inside a normal range from ' + s.pos + '.';
          return out;
        }
        if (type === 'call') {
          out.grade = s.pos === 'SB' ? 'close' : 'mistake'; out.leak = 'limp'; out.title = 'Limping';
          out.text = 'Just calling the big blind (limping) lets everyone in cheaply and gives up the chance to win the blinds right away. With ' + hand + ', raise to about ' + pl.to + '.';
          return out;
        }
        if (type === 'fold') {
          const strong = a.pct <= pl.thr * 0.6;
          out.grade = strong ? 'mistake' : 'close'; out.leak = strong ? 'tightPre' : null;
          out.title = strong ? 'Folded a good hand' : 'A bit tight';
          out.text = hand + ' is ' + top + '. From ' + s.pos + ' you can raise about ' + topPctText(pl.thr) + '. ' + (strong ? 'Folding it gives up a profitable spot.' : 'Folding is not a big loss, but raising is better.');
          return out;
        }
      } else {
        // recommended fold (or SB complete)
        if (type === 'fold') { out.title = 'Good fold'; out.text = hand + ' is outside a normal range from ' + s.pos + ' (about ' + topPctText(pl.thr) + ' of hands).'; return out; }
        if (pl.action === 'call' && type === 'call') { out.title = 'Fine'; out.text = 'Completing in the small blind with limpers in is reasonable with a playable hand.'; return out; }
        const close = a.pct <= pl.thr * 1.25 + 0.02;
        out.grade = close ? 'close' : 'mistake'; out.leak = close ? null : 'loosePre';
        if (type === 'call') { out.leak = close ? 'limp' : 'loosePre'; out.title = 'Loose limp'; out.text = hand + ' is ' + top + ', outside the range you want to play from ' + s.pos + '. Limping it in makes it worse: fold.'; return out; }
        out.title = close ? 'Slightly loose' : 'Too loose';
        out.text = 'From ' + s.pos + ' a solid range is about ' + topPctText(pl.thr) + ' of hands. ' + hand + ' is ' + top + '. ' + (s.pos === 'UTG' || s.pos === 'HJ' ? 'With many players left to act, weak hands get dominated by better ones.' : 'Weak hands lose money after the flop.');
        return out;
      }
    }
    // facing raises
    const what = s.raises === 1 ? 'a raise from ' + s.openerPos : s.raises === 2 ? 'a 3-bet' : 'a 4-bet';
    if (pl.action === 'raise') {
      if (type === 'raise') { out.title = 'Good re-raise'; out.text = hand + ' is strong enough to re-raise ' + what + ' for value.'; return out; }
      if (type === 'call') { out.grade = 'close'; out.title = 'Could re-raise'; out.text = hand + ' is ' + top + '. Re-raising builds a bigger pot while you are ahead, and calling lets more hands see a cheap flop.'; out.leak = 'passive'; return out; }
      out.grade = 'mistake'; out.leak = 'tightPre'; out.title = 'Folded a premium hand';
      out.text = hand + ' is ' + top + '. Against ' + what + ' it is a hand to re-raise, not fold.';
      return out;
    }
    if (pl.action === 'call') {
      if (type === 'call') { out.title = 'Good call'; out.text = hand + ' plays well against ' + what + ' at this price.'; return out; }
      if (type === 'raise') {
        const ok = a.pct <= pl.raiseThr * 2;
        out.grade = ok ? 'close' : 'mistake'; out.leak = ok ? null : 'overaggPre';
        out.title = ok ? 'Aggressive' : 'Re-raise too light';
        out.text = ok ? 'Re-raising can work, but ' + handL + ' does fine as a call and keeps weaker hands in.' : 'Against ' + what + ', re-raises are best with about ' + topPctText(pl.raiseThr) + ' of hands. ' + hand + ' gets called or re-raised by better hands too often. Calling is enough.';
        return out;
      }
      const big = a.pct <= pl.callThr * 0.6;
      out.grade = big ? 'mistake' : 'close'; out.leak = big ? 'tightPre' : null;
      out.title = big ? 'Too tight' : 'Tight fold';
      out.text = hand + ' is ' + top + ' and can call ' + what + (a.potOdds ? ' (you only put in ' + pctText(a.potOdds) + ' of the final pot)' : '') + '. ' + (big ? 'Folding it gives up value.' : 'Folding is okay, calling is a little better.');
      return out;
    }
    // recommended fold
    if (type === 'fold') { out.title = 'Good fold'; out.text = 'Against ' + what + ', ' + handL + ' is not strong enough. Their range is about ' + topPctText(s.raises === 1 ? (OPEN_PCT[s.openerPos] || 0.3) : 0.08) + ' of hands and beats you too often.'; return out; }
    const close = a.pct <= pl.callThr * 1.35 + 0.01;
    out.grade = close ? 'close' : 'mistake'; out.leak = type === 'raise' ? 'overaggPre' : 'loosePre';
    if (close && type === 'call') out.leak = null;
    out.title = type === 'raise' ? 'Risky re-raise' : close ? 'Borderline call' : 'Loose call';
    out.text = 'Against ' + what + ' you want about ' + topPctText(pl.callThr) + ' of hands. ' + hand + ' is ' + top + ' and will often be behind' + (a.inPos ? '' : ', and you will be out of position after the flop') + '.';
    return out;
  }

  function gradePost(a, type, action) {
    const out = { grade: 'good', leak: null, title: '', text: '', street: a.street };
    const eq = a.equity, need = a.potOdds || 0;
    const nm = withArticle(a.read.name);
    const handTxt = a.read.detail && a.read.detail !== a.read.name.toLowerCase() && a.read.detail !== 'no pair' ? nm + ' (' + a.read.detail + ')' : nm;
    const drawTxt = a.read.draws.length ? ' and ' + a.read.draws.map(withArticle).join(' plus ') + ' (' + a.read.outs + ' outs)' : '';
    const youHave = 'You have ' + handTxt + drawTxt + '. ';
    if (a.toCall > 0) {
      const callEV = eq * (a.pot + a.toCall) - a.toCall; // chips, ignoring later streets
      if (type === 'fold') {
        if (a.rec === 'fold') { out.title = 'Good fold'; out.text = youHave + 'You needed ' + pctText(need) + ' to call and win only about ' + pctText(eq) + ' against the hands that bet like this.'; return out; }
        const gap = eq + a.implied - need;
        out.grade = gap > 0.08 || a.rec === 'raise' ? 'mistake' : 'close';
        out.leak = out.grade === 'mistake' ? 'foldOdds' : null;
        out.cost = Math.max(0, Math.round(callEV));
        out.title = a.rec === 'raise' ? 'Folded a strong hand' : 'Folded with the odds';
        out.text = youHave + 'The call cost ' + a.toCall + ' to win ' + (a.pot + a.toCall) + ', so you needed to win ' + pctText(need) + '. You win about ' + pctText(eq) + (a.implied ? ' before counting what you win when the draw hits' : '') + '.' + (out.cost > 0 ? ' Calling here gains about ' + out.cost + ' chips on average.' : '');
        return out;
      }
      if (type === 'call') {
        if (a.rec === 'call') { out.title = 'Good call'; out.text = 'You needed ' + pctText(need) + ' and win about ' + pctText(eq) + '. ' + (a.implied ? 'Your draw also gets paid when it hits.' : ''); return out; }
        if (a.rec === 'raise') { out.grade = 'close'; out.leak = 'passive'; out.title = 'Could raise'; out.text = youHave + 'You win about ' + pctText(eq) + ', so raising to about ' + a.recTo + ' gets more money in while you are ahead. Calling is not wrong, just less profitable.'; return out; }
        const gap = need - (eq + a.implied);
        out.grade = gap > 0.06 ? 'mistake' : 'close';
        out.leak = out.grade === 'mistake' ? 'callOdds' : null;
        out.cost = Math.max(0, Math.round(-callEV));
        out.title = out.grade === 'mistake' ? 'Call without the odds' : 'Thin call';
        out.text = youHave + 'Calling ' + a.toCall + ' into ' + a.pot + ' means you need to win ' + pctText(need) + ' of the time. Against the hands that usually bet here you win about ' + pctText(eq) + '.' + (out.cost > 0 ? ' This call loses about ' + out.cost + ' chips on average.' : '');
        return out;
      }
      // raise
      if (a.rec === 'raise') { out.title = 'Good raise'; out.text = youHave + 'You win about ' + pctText(eq) + ', so putting more in is right.'; return sizeCheck(a, action, out); }
      if (a.read.outs >= 8 && a.street !== 'river' && eq >= need - 0.05) { out.grade = 'close'; out.title = 'Semi-bluff raise'; out.text = youHave + 'Raising a big draw can win the pot now or hit later. It is a fair play, though calling keeps the pot smaller.'; return out; }
      if (a.rec === 'call') { out.grade = 'close'; out.leak = 'overagg'; out.title = 'Raise is a bit much'; out.text = youHave + 'You win about ' + pctText(eq) + '. That is enough to call, but when you raise, better hands continue and worse hands fold.'; return out; }
      out.grade = 'mistake'; out.leak = 'overagg'; out.title = 'Raise with a weak hand';
      out.text = youHave + 'You win about ' + pctText(eq) + '. Raising here is a bluff into a player who already showed strength' + (a.opps > 1 ? ', with more than one opponent' : '') + '. Folding saves chips.';
      return out;
    }
    // no bet to face
    if (type === 'check') {
      if (a.rec === 'check') { out.title = 'Good check'; out.text = youHave + 'You win about ' + pctText(eq) + ', which is not enough to bet for value' + (a.opps > 1 ? ' against ' + a.opps + ' players' : '') + '.'; return out; }
      if (eq >= a.vt && a.read.cls < 2) {
        out.grade = 'close'; out.title = 'Could bet your draw';
        out.text = youHave + 'You win about ' + pctText(eq) + ' even before it hits. Betting about ' + a.recTo + ' can win the pot now and builds it for when you hit.';
        return out;
      }
      if (eq >= a.vt) {
        const river = a.street === 'river';
        out.grade = river || (a.texture.wet && eq < 0.85) ? 'mistake' : 'close';
        out.leak = out.grade === 'mistake' ? 'missedValue' : null;
        out.title = river ? 'Missed value' : 'Slowplay';
        out.text = youHave + 'You win about ' + pctText(eq) + ' against their likely hands. ' + (river ? 'On the river a check means worse hands never pay you. Bet about ' + a.recTo + '.' : a.texture.wet ? 'The board has ' + a.texture.text + ', so free cards can beat you. Bet about ' + a.recTo + ' to charge draws.' : 'Checking a strong hand can work on a dry board, but betting about ' + a.recTo + ' usually earns more.');
        return out;
      }
      out.grade = 'close'; out.title = a.read.outs >= 8 ? 'Could semi-bluff' : 'Could bet';
      out.text = a.read.outs >= 8 ? youHave + 'A bet can win the pot right away, and your draw can still hit if called.' : 'You raised before the flop, so a small continuation bet of about ' + a.recTo + ' often takes the pot with one opponent.';
      return out;
    }
    // bet
    if (a.rec === 'bet') {
      out.title = eq >= a.vt ? 'Good value bet' : a.read.outs >= 8 ? 'Good semi-bluff' : 'Good continuation bet';
      out.text = eq >= a.vt ? youHave + 'You win about ' + pctText(eq) + ', so worse hands will pay you.' : a.read.outs >= 8 ? 'Betting a big draw gives you two ways to win.' : 'As the preflop raiser, a small bet often takes it down.';
      return sizeCheck(a, action, out);
    }
    // betting when a check was recommended
    if (a.street === 'river') {
      if (eq < 0.25 && a.opps === 1) {
        out.grade = 'close'; out.title = 'River bluff';
        out.text = youHave + 'Bluffs only work if they fold better hands often enough. You risk ' + (action.to) + ' to win ' + a.pot + ', so they must fold ' + pctText(action.to / (action.to + a.pot)) + ' of the time. Pick bluffs where your story makes sense.';
        return out;
      }
      out.grade = eq < 0.4 ? 'mistake' : 'close'; out.leak = out.grade === 'mistake' ? 'thinBet' : null;
      out.title = 'Thin bet';
      out.text = youHave + 'You win about ' + pctText(eq) + '. On the river worse hands usually fold and better hands call, so this bet tends to lose. A check gets to showdown cheaply.';
      return out;
    }
    if (a.opps >= 2 && eq < a.vt * 0.7) {
      out.grade = 'mistake'; out.leak = 'multiwayBluff'; out.title = 'Betting into several players';
      out.text = youHave + 'With ' + a.opps + ' opponents someone usually has something. Bets without a real hand or draw rarely work multiway.';
      return out;
    }
    out.grade = 'close'; out.title = 'Speculative bet';
    out.text = youHave + 'You win about ' + pctText(eq) + '. A bet can fold out some hands, but checking is the safer play.';
    return out;
  }

  function sizeCheck(a, action, out) {
    if (!action.to) return out;
    const added = action.to - (a.toCall > 0 ? a.legal.currentBet - a.toCall : 0);
    const frac = (action.to - (a.legal.currentBet || 0)) / Math.max(1, a.pot + (a.toCall || 0));
    const allIn = action.to >= a.legal.maxTo;
    if (allIn) return out;
    if (frac < 0.3 && a.equity >= a.vt) {
      out.grade = 'close'; out.leak = 'sizing'; out.title = 'Right idea, small size';
      out.text += ' The size is small, though: about ' + a.recTo + ' gets more from worse hands' + (a.texture && a.texture.wet ? ' and charges draws' : '') + '.';
    } else if (frac > 1.3 && a.equity < 0.8) {
      out.grade = 'close'; out.leak = 'sizing'; out.title = 'Right idea, big size';
      out.text += ' The size is very large. A bet of about ' + a.recTo + ' keeps worse hands calling.';
    }
    void added;
    return out;
  }

  const LEAKS = {
    loosePre: { name: 'Playing too many hands', tip: 'Fold more weak hands before the flop, mostly from early position.' },
    tightPre: { name: 'Folding good hands', tip: 'Raise the strong hands you are folding. Check the opening ranges in Help.' },
    limp: { name: 'Limping in', tip: 'Raise or fold when nobody has raised. Just calling the big blind is rarely best.' },
    overaggPre: { name: 'Light re-raises', tip: 'Keep 3-bets to strong hands until you know the table.' },
    callOdds: { name: 'Calling without the odds', tip: 'Compare your chance to win with the pot odds before you call.' },
    foldOdds: { name: 'Folding with the odds', tip: 'When the price is good, a call is profitable even if you are often behind.' },
    missedValue: { name: 'Missing value bets', tip: 'Bet your strong hands, mostly on the river and on wet boards.' },
    passive: { name: 'Too passive with strong hands', tip: 'Raise when you are well ahead so the pot grows.' },
    overagg: { name: 'Raising weak hands', tip: 'Save raises for strong hands and big draws.' },
    thinBet: { name: 'Thin river bets', tip: 'On the river, bet when worse hands can call. Otherwise check.' },
    multiwayBluff: { name: 'Bluffing several players', tip: 'Bluff less when two or more players are in the pot.' },
    sizing: { name: 'Bet sizing', tip: 'Open to 2.5 big blinds and bet about half to three quarters of the pot after the flop.' }
  };

  const api = {
    RANKS, SUITS, SUIT_SYM, rankOf, suitOf, cardStr, makeRng, shuffledDeck,
    evaluate, describeScore, catOf, CAT_NAMES, handClass, handPct, PCT, PCT_START, HAND_ORDER, TIER_ENDS, OPEN_PCT,
    readHand, boardTexture, equity, Table, positionNames, POS_PLAIN, preflopPlan, botDecide, STYLES,
    analyze, hintText, grade, LEAKS, topPctText, describeHole, valueThreshold, straightHigh
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PK = api;
})(typeof window !== 'undefined' ? window : this);
