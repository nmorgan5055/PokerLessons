# Poker Lessons

Learn No-Limit Texas Hold'em step by step: short lessons, practice drills, then a practice table where a coach grades every decision you make.

**Play it:** https://nmorgan5055.github.io/PokerLessons/ (add it to your home screen; it works offline).

## How to use it

1. **Take the lessons in order.** Each one is a few paragraphs, then a 10-question drill. Pass with 8 of 10 before moving on. Questions are new every time.
2. **Play at the practice table.** Five bots with different styles. The coach shows your hand strength, win chance and pot odds, and grades each decision Good, Close or Mistake with the reason. Turn on "Show hints" in Settings to see the coach's advice before you act.
3. **Check your stats.** The Stats screen lists the leaks you repeat most, with a button that takes you to the lesson that fixes each one.
4. **Review hands.** After every hand, tap Review to see each of your decisions and what would have been better.

## The course

| # | Lesson | The drill asks |
|---|--------|----------------|
| 1 | Hand rankings | Who wins the pot? |
| 2 | Position and opening hands | Everyone folded to you: raise or fold? |
| 3 | Facing a raise | Someone raised: fold, call or re-raise? |
| 4 | Pot odds | How often do you need to win to call? |
| 5 | Counting outs | How many outs does this draw have? |
| 6 | Call or fold with a draw | Chance to hit versus pot odds |
| 7 | Reading the board | What is the best possible hand here? |

A rules and reference page (basics, the opening-range chart, bet sizing, what the coach grades) sits under Lessons.

## The practice table

- 6 players, blinds 1/2, 200-chip stacks (100 big blinds). Busted bots are replaced; you can reload.
- Bots: tight, solid, aggressive, calls a lot, wild.
- Coach modes: hints and grades, grades only, or off. Before the flop it judges your hand against the opening range for your seat; after the flop it compares your win chance (against the hands an opponent would play that way) with the pot odds, and flags missed value bets, bluffs into several players and odd bet sizes.
- Progress, stats and leaks are saved on your device.

## Files

Static site, no build step: `index.html`, `style.css`, `engine.js` (rules, hand evaluator, equity, bots, coach), `app.js` (table and screens), `lessons.js` (lessons and drills), `sw.js` (offline), `manifest.webmanifest`, `icons/`.

When you change any file, bump `VERSION` in `sw.js` so phones pick up the new version.
