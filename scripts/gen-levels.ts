// 面の生成。  npm run levels   （src/levels.json を書く。同じ入力から かならず 同じ面）
//
//  逆向きに 作る: 最後の 1 匹から はじめて、「ある駒が y から x の駒を 取った」を 逆にたどり、
//  y へ戻した駒と、x に 取られていた駒を 足す。これを くりかえすと 解ける盤が かならず できる。
//  ワールド・面・試行番号 → seed。試行ごとに 解の数・でたらめ成功率・行き止まりを 測り、
//  目標の成功率に いちばん近く 解の本数が 少ないものを 選ぶ（「条件」でなく「重み」）。
import { writeFileSync } from 'node:fs';
import { PTYPES, WORLD_CONF, gridOf, sources, stats, type LevelDef, type PT, type Pc } from '../src/logic.ts';
import { hash2, mulberry32 } from '../src/rng.ts';

export interface Slot {
  w: number; // 0..7
  i: number; // 0..4
  rows: number;
  cols: number;
  n: number;
  types: PT[];
  fresh: PT | null;
  only: boolean; // 1 面目: その駒だけ
  minTypes: number;
  tp: number; // 目標の成功率
}

const ALL = [...PTYPES] as PT[];
const WTYPES: PT[][] = [['R'], ['R', 'B'], ['R', 'B', 'N'], ['R', 'B', 'N', 'Q'], ['R', 'B', 'N', 'Q', 'K'], ALL, ALL, ALL];
// [rows, cols, n] 5 面ぶん
const SHAPE: [number, number, number][][] = [
  [[4, 4, 3], [4, 4, 4], [4, 5, 5], [5, 5, 5], [5, 5, 6]],
  [[4, 4, 3], [4, 5, 4], [5, 5, 5], [5, 5, 6], [5, 5, 6]],
  [[4, 4, 3], [5, 5, 4], [5, 5, 5], [5, 5, 6], [5, 6, 6]],
  [[4, 4, 3], [5, 5, 5], [5, 5, 5], [5, 6, 6], [5, 6, 7]],
  [[4, 4, 3], [5, 5, 5], [5, 6, 6], [5, 6, 7], [6, 6, 7]],
  [[4, 4, 3], [5, 5, 5], [5, 6, 6], [6, 6, 7], [6, 6, 8]],
  [[5, 5, 4], [5, 6, 6], [6, 6, 7], [6, 6, 8], [6, 6, 9]],
  [[5, 6, 6], [6, 6, 8], [6, 6, 9], [6, 6, 10], [6, 6, 10]],
];
// 目標のでたらめ成功率（1 面目は 学習用でゆるい）。2〜5 面目は ワールド順に 下がるよう置く
const BASE = [0.2, 0.167, 0.139, 0.116, 0.097, 0.081, 0.068, 0.056];
const FACT = [1.45, 1.15, 0.9, 0.7];
// 目標の「正解の道の太さ」b = 解の本数^(1/par)（1 手あたりの 正解の手の数の 幾何平均）。W1 は 入れ替えがきく ゆるい面、W5〜W8 は 細い面
export const TB = [2.3, 1.8, 1.6, 1.5, 1.35, 1.3, 1.3, 1.3];
export const widthOf = (d: { sols: number; par: number }): number => Math.pow(d.sols, 1 / d.par);
export const SLOTS: Slot[] = [];
for (let w = 0; w < 8; w++) {
  for (let i = 0; i < 5; i++) {
    const [rows, cols, n] = SHAPE[w]![i]!;
    const fresh = WORLD_CONF[w]!.fresh;
    SLOTS.push({
      w,
      i,
      rows,
      cols,
      n,
      types: WTYPES[w]!,
      fresh,
      only: i === 0 && fresh !== null,
      minTypes: i === 0 ? 1 : w === 0 ? 1 : w >= 6 ? Math.min(4, w - 2) : Math.min(2, w + 1),
      tp: i === 0 ? 0.9 : BASE[w]! * FACT[i - 1]!,
    });
  }
}

const seedOf = (s: Slot, attempt: number): number => hash2(s.w * 10 + s.i + 1, attempt + 7919);

/** 逆向きに 1 つ 作る。作れなければ null */
export function candidate(s: Slot, attempt: number): { ps: Pc[]; sol: [number, number][]; seed: number } | null {
  const seed = seedOf(s, attempt);
  const rnd = mulberry32(seed);
  const { rows, cols } = s;
  const pool: PT[] = s.only ? [s.fresh!] : s.types;
  const weights = pool.map((t) => (t === s.fresh && !s.only ? 3 : 1));
  const pick = (): PT => {
    let x = rnd() * weights.reduce((a, b) => a + b, 0);
    for (let k = 0; k < pool.length; k++) {
      x -= weights[k]!;
      if (x < 0) return pool[k]!;
    }
    return pool[0]!;
  };
  const at = new Map<number, PT>();
  at.set(Math.floor(rnd() * rows * cols), pick());
  const rev: [number, number][] = []; // 逆向きの手 (y → x)
  while (at.size < s.n) {
    const keys = [...at.keys()];
    // 駒を ランダムな順に ためす
    for (let k = keys.length - 1; k > 0; k--) {
      const j = Math.floor(rnd() * (k + 1));
      [keys[k], keys[j]] = [keys[j]!, keys[k]!];
    }
    let done = false;
    for (const x of keys) {
      const t = at.get(x)!;
      const ys = sources(t, rows, cols, x, (i) => at.has(i) && i !== x);
      if (!ys.length) continue;
      const y = ys[Math.floor(rnd() * ys.length)]!;
      at.delete(x);
      at.set(y, t);
      at.set(x, pick());
      rev.push([y, x]);
      done = true;
      break;
    }
    if (!done) return null;
  }
  const types = new Set(at.values());
  if (types.size < s.minTypes) return null;
  if (s.fresh && !s.only && ![...at.values()].includes(s.fresh)) return null;
  const ps: Pc[] = [...at.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([pos, t], id) => ({ t, pos, id }));
  return { ps, sol: rev.reverse(), seed };
}

export function build(s: Slot, attempt: number, cap = 150000): LevelDef | null {
  const c = candidate(s, attempt);
  if (!c) return null;
  const st = stats(s.rows, s.cols, c.ps, cap);
  if (st.capped || st.sols === 0) return null;
  return {
    id: `${s.w + 1}-${s.i + 1}`,
    rows: s.rows,
    cols: s.cols,
    grid: gridOf(s.rows, s.cols, c.ps),
    n: s.n,
    par: s.n - 1,
    sol: c.sol,
    seed: c.seed,
    attempt,
    sols: st.sols,
    p: st.p,
    trap: st.trap,
    states: st.states,
  };
}

const score = (s: Slot, d: LevelDef, prev: LevelDef | null): number => {
  // 道が太すぎる面は 重く（目標より細いのは ゆるす）。ワールドが進むほど 効かせる
  let sc = Math.abs(Math.log(d.p / s.tp)) + (s.i === 0 ? 0.1 : 0.5 + 0.35 * s.w) * Math.max(0, Math.log(widthOf(d) / TB[s.w]!)) + 0.03 * Math.log(d.sols);
  if (s.i > 0 && d.trap < 1) sc += 3; // 2〜5 面目は 先に取ると 詰む手筋を 持たせたい（重み）
  if (prev && d.p > prev.p) sc += 3 + 4 * Math.log(d.p / prev.p); // ワールドの中では 成功率が 下がる（行き止まりが ふえる）
  return sc;
};

function make(s: Slot, tries: number, prev: LevelDef | null): LevelDef {
  let best: LevelDef | null = null;
  let bs = Infinity;
  for (let a = 0; a < tries; a++) {
    const d = build(s, a);
    if (!d) continue;
    const sc = score(s, d, prev);
    if (sc < bs) {
      bs = sc;
      best = d;
    }
  }
  if (!best) throw new Error(`作れない: ${s.w + 1}-${s.i + 1}`);
  return best;
}

if (process.argv[1]?.endsWith('gen-levels.ts')) {
  const tries = Number(process.argv.find((a) => a.startsWith('--tries='))?.slice(8) ?? 300);
  const only = process.argv.find((a) => a.startsWith('--world='))?.slice(8);
  const worlds: { name: string; levels: LevelDef[] }[] = [];
  for (let w = 0; w < 8; w++) {
    const levels: LevelDef[] = [];
    for (const s of SLOTS.filter((x) => x.w === w)) {
      if (only && Number(only) !== w + 1) {
        levels.push(null as unknown as LevelDef);
        continue;
      }
      const t0 = Date.now();
      const d = make(s, tries, levels[levels.length - 1] ?? null);
      levels.push(d);
      console.log(`${d.id} ${s.rows}x${s.cols} n=${s.n} p=${d.p.toFixed(3)} (目標 ${s.tp.toFixed(3)}) 解=${d.sols} 手筋=${d.trap} 盤=${d.states} 試行=${d.attempt} ${Date.now() - t0}ms`);
    }
    worlds.push({ name: WORLD_CONF[w]!.name, levels });
  }
  if (!only) writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(worlds) + '\n');
}
