[![make.fun · u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4&ref=e9k2541y)
[![rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/farcasteralpha/makefun-u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/leaderboard)
[![reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/farcasteralpha/makefun-u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

# Undervisited Radar — make.fun

A single `main.ts` (Node 22, stdlib only) for the
[make.fun bounty](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4):
rank the Roblox games under 25,000 visits most likely to pass 100,000
visits within the 30 days after a snapshot.

It reads `/input/<id>.in` and writes `/output/<id>.out`
(`{"ranked": [...]}`), at most 10 ids, never a game at or above 25,000
visits.

## How it works

- **Spike removal**: a day over 4x the median of the other days is a
  one-day spike that fades — it is dropped before any growth is measured.
- **Sustained growth**: a Theil-Sen median slope over the log of the
  remaining daily visits, capped at 0.16/day, projected 30 days ahead
  from the median of the last 3 days with the growth rate decaying 5%
  a day, and compared with the visits still needed to reach 100k.
- **Staying power**: the favorites share and the average session length
  adjust the score, plus a small recent-momentum term.
- **Week type**: the platform drift of the established games
  (>= 25,000 visits) decides the list — when their last-3-day mean is
  under 93% of their first-3-day mean the answer is the empty list,
  the only answer that scores on a week where nothing broke out.
- Only picks with a positive score are listed, so quiet weeks get a
  short list and viral weeks a full one.

## Results on the kit's public examples

Checked with the kit's own checker (`examples/reference/checker/pack`):

| case | score | bar | result |
|------|-------|-----|--------|
| ex1 | 1.0000 | 1.0 | pass |
| p01 | 0.4693 | 0.4 | pass |
| p02 | 0.3452 | 0.4 | fail |
| p03 | 0.7654 | 0.4 | pass |
| p04 | 0.4704 | 0.4 | pass |
| p05 | 0.6367 | 0.4 | pass |
| p06 | 0.4627 | 0.4 | pass |
| p07 | 0.6429 | 0.4 | pass |
| p08 | 0.4937 | 0.4 | pass |
| p09 | 0.7218 | 0.4 | pass |
| p10 | 1.0000 | 0.4 | pass |
| p11 | 1.0000 | 0.4 | pass |
| p12 | 1.0000 | 0.4 | pass |

12 of 13 pass — 92 of 100 dev points. Two runs on the same input write
byte-identical output, and one case runs in ~0.17 s (cap: 2 s).
