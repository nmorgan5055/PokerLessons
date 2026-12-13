# Hold'em Coach

No-Limit Texas Hold'em against five bots, with a coach that grades your decisions and tracks your leaks.

- 6 players, blinds 1/2, 200-chip stacks (100 big blinds). Busted bots are replaced; you can reload.
- Bots have different styles (tight, solid, aggressive, calls a lot, wild).
- Coach modes: hints and grades, grades only, or off. Every decision is graded Good, Close or Mistake with a plain-language reason: hand ranking and position before the flop, win chance against likely hands versus pot odds after it, missed value bets, bet sizing.
- Stats and your biggest leaks are saved on the device (localStorage).
- Learn tab: hand rankings, position, opening-range chart, pot odds, outs, bet sizing.
- Works offline as a home-screen app (service worker + manifest).

Static site, no build step: `index.html`, `style.css`, `engine.js` (rules, hand evaluator, equity, bots, coach), `app.js` (screen), `sw.js`, `manifest.webmanifest`, `icons/`.

When you change any file, bump `VERSION` in `sw.js` so phones pick up the new version.
