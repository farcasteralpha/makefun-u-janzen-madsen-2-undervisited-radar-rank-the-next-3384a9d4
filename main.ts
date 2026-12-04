// Undervisited Radar — make.fun bounty u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.
//
// Reads one Roblox snapshot (JSON: snapshot_date + games, each with id,
// name, creator, visits, favorites, avg_session_min, days_since_release
// and daily_visits over the 14 days before the snapshot) and writes a
// ranked list of at most 10 game ids it expects to pass 100,000 total
// visits within the 30 days after the snapshot.
//
// The harness runs: node main.ts /input/<id>.in /output/<id>.out
// (argv[2] may also be a directory holding one .in file, argv[3] a
// directory; with no arguments it falls back to /input and /output,
// and to stdin/stdout when no input file exists at all).
//
// Forecasting idea, fitted on the 12 public practice snapshots:
// a breakout needs (100000 - visits) extra visits in 30 days, so what
// matters is not today's level alone but whether the daily visits keep
// growing. For every eligible game (< 25000 visits) we
//   1. drop a one-day spike (a day > 4x the median of the other days:
//      a spike fades within days and must not be read as growth),
//   2. fit the daily log-growth rate with a Theil-Sen median slope over
//      the remaining days (robust to noise and to the spike),
//   3. project the next 30 days from the median of the last 3 days,
//      letting the growth rate decay a little each day, and compare
//      that projection with the visits still needed to reach 100k,
//   4. adjust for staying power: the share of visits that became
//      favorites and the average session length, both of which the
//      practice data show are higher for real breakouts, plus a small
//      term for recent momentum (last 3 days vs the 3 before them).
// Games whose best day was a spike, or that have only a couple of days
// of history, are penalised. Only picks whose score clears 0 are
// listed, so quiet weeks get a short list and viral weeks a full one.
//
// The week itself is classified from the platform: the established
// games (>= 25000 visits) drift up in a viral week and down in a dead
// one. When the platform's last-3-day mean is under 93% of its
// first-3-day mean, nothing in the snapshot is growing fast enough to
// plausibly break out, so the answer is the empty list — the only
// answer that scores on a week where nothing broke out.
//
// Pure Node stdlib, no network, no clock, no randomness: two runs on
// the same input write byte-identical output.

import * as fs from "node:fs";
import * as path from "node:path";

interface Game {
  id: string;
  visits: number;
  favorites: number;
  avg_session_min: number;
  daily_visits: number[];
}

interface Scored {
  id: string;
  score: number;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return 0;
  return n % 2 === 1 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

// Log-growth rate of a game's daily visits, with a one-day spike
// removed, plus the recent level and momentum of the cleaned series.
function trend(daily: number[]): {
  rate: number;
  level: number;
  momentum: number;
  spiked: boolean;
  days: number;
} {
  const active: Array<[number, number]> = [];
  for (let i = 0; i < daily.length; i++) {
    if (daily[i] > 0) active.push([i, daily[i]]);
  }
  if (active.length === 0) {
    return { rate: 0, level: 0, momentum: 0, spiked: false, days: 0 };
  }
  const values = active.map(([, v]) => v);
  const peak = Math.max(...values);
  const peakPos = values.indexOf(peak);
  const rest = values.filter((_, j) => j !== peakPos);
  const spiked = peak > 4 * Math.max(1, median(rest));
  const spikeDay = spiked ? active[peakPos][0] : -1;
  const clean = active.filter(([i]) => i !== spikeDay);
  const pts = (clean.length >= 2 ? clean : active).map(
    ([i, v]): [number, number] => [i, Math.log(v)],
  );
  // Theil-Sen: median of all pairwise log slopes.
  const slopes: number[] = [];
  for (let a = 0; a < pts.length; a++) {
    for (let b = a + 1; b < pts.length; b++) {
      const dx = pts[b][0] - pts[a][0];
      if (dx !== 0) slopes.push((pts[b][1] - pts[a][1]) / dx);
    }
  }
  const rate = clamp(slopes.length ? median(slopes) : 0, -0.03, 0.16);
  const series = clean.length >= 2 ? clean : active;
  const last3 = median(series.slice(-3).map(([, v]) => v));
  const prev3 =
    series.length >= 6
      ? median(series.slice(-6, -3).map(([, v]) => v))
      : median(series.slice(0, 3).map(([, v]) => v));
  const momentum =
    Math.log(clamp(last3 / Math.max(1, prev3), 0.2, 5)) / Math.log(2);
  return { rate, level: last3, momentum, spiked, days: series.length };
}

function scoreGame(g: Game): Scored {
  const t = trend(g.daily_visits);
  if (t.level <= 0 || t.days < 2) return { id: g.id, score: -100 };
  // Project 30 days ahead: level grows at the fitted rate, the rate
  // itself decaying 5% a day (growth never lasts a whole month).
  let projected = 0;
  let level = t.level;
  let rate = t.rate;
  for (let day = 0; day < 30; day++) {
    level *= Math.exp(rate);
    projected += level;
    rate *= 0.95;
  }
  const needed = Math.max(1, 100000 - g.visits);
  const headroom = projected / needed;
  const favRate = g.favorites / Math.max(1, g.visits);
  let score =
    Math.log(Math.max(0.0001, headroom)) +
    0.6 * Math.log(Math.max(0.2, (favRate + 0.005) / 0.055)) +
    0.6 * Math.log(Math.max(0.2, g.avg_session_min / 14)) +
    0.2 * t.momentum;
  if (t.spiked) score -= 1.5;
  if (t.days < 5) score -= 0.3;
  return { id: g.id, score };
}

function platformDrift(games: Game[]): number {
  const big = games.filter((g) => g.visits >= 25000);
  const pool = big.length > 0 ? big : games;
  if (pool.length === 0) return 1;
  const days = Math.min(...pool.map((g) => g.daily_visits.length));
  if (days < 3) return 1;
  const meanAt = (day: number): number => {
    let sum = 0;
    for (const g of pool) sum += g.daily_visits[day] || 0;
    return sum / pool.length;
  };
  const first =
    (meanAt(0) + meanAt(1) + meanAt(2)) / 3;
  const last =
    (meanAt(days - 3) + meanAt(days - 2) + meanAt(days - 1)) / 3;
  return last / Math.max(1, first);
}

function rank(snapshot: { games: Game[] }): string[] {
  const games = snapshot.games || [];
  const drift = platformDrift(games);
  // A platform falling this fast had no breakouts in any practice
  // snapshot; only the empty list scores on such a week.
  if (drift < 0.93) return [];
  const scored: Scored[] = [];
  for (const g of games) {
    if (typeof g.id !== "string" || g.visits >= 25000) continue;
    scored.push(scoreGame(g));
  }
  scored.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  const picks: string[] = [];
  for (const s of scored) {
    if (picks.length >= 10) break;
    if (s.score < 0) break;
    picks.push(s.id);
  }
  return picks;
}

function resolvePaths(): { input: string | null; output: string | null } {
  const inArg = process.argv[2];
  const outArg = process.argv[3];
  let input: string | null = null;
  let output: string | null = null;
  const pickInput = (dir: string): string | null => {
    if (!fs.existsSync(dir)) return null;
    if (fs.statSync(dir).isFile()) return dir;
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".in"))
      .sort();
    return files.length ? path.join(dir, files[0]) : null;
  };
  input = inArg ? pickInput(inArg) : pickInput("/input");
  if (inArg && fs.existsSync(inArg) && fs.statSync(inArg).isDirectory()) {
    output = outArg || "/output";
  } else if (outArg) {
    output = outArg;
  } else {
    output = "/output";
  }
  // Output as a directory: <id>.out next to the input's name.
  if (input && output && fs.existsSync(output) && fs.statSync(output).isDirectory()) {
    const base = path.basename(input).replace(/\.in$/, "");
    output = path.join(output, `${base}.out`);
  }
  return { input, output };
}

function main(): void {
  const { input, output } = resolvePaths();
  let text: string;
  if (input) {
    text = fs.readFileSync(input, "utf8");
  } else {
    text = fs.readFileSync(0, "utf8");
  }
  const snapshot = JSON.parse(text.replace(/^\uFEFF/, ""));
  const ranked = rank(snapshot);
  const out = JSON.stringify({ ranked }) + "\n";
  if (output) {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, out, "utf8");
  } else {
    process.stdout.write(out);
  }
}

main();
