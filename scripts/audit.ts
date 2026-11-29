// 全面の監査。  npm test   （--quick で ランダム試行の数を減らす）
//
//  A 構造      40 面（8 ワールド × 5）・盤 4×4〜6×6・駒 3〜10・使える文字だけ・par = 駒の数 − 1・解の長さ = par
//  B 解の存在  記録した解が 規則どおり（実装 A: 駒のならび と 実装 B: 盤の文字列 の 両方で OK）
//  C 解の本数  実装 A（駒のならび + メモ）と 実装 B（盤の文字列 + メモ）で 解の本数・でたらめ成功率・最初の行き止まり手が 一致。
//              小さい盤（駒 6 以下）は メモ無しの 総当たりでも 一致。記録した値とも 一致
//  D 単調      ワールドの中で 盤のマス数・駒の数が 減らず、でたらめ成功率（行き止まりの多さ）が 増えない
//  E ヒント    ヒントだけで 全面を 最初から 完走。途中から・でたらめに 動いた後から・行き止まりの後（「もどす」）でも 正しい
//  F 詰み検出  でたらめに 動いた 盤で A の「解ける」と B が 一致。解けない盤では 'stuck' を 返す
//  G 新要素    W1〜W6 の 1 面目は その ワールドの 新しい駒だけ。2〜5 面目に その駒が ある。W7・W8 は 3 種類以上 まざる
//  H でたらめ  でたらめに 取った人の 成功率（厳密）が モンテカルロと 合う。2〜5 面目の 算術・幾何平均が ワールド順に 下がる
//  I 手筋      2〜5 面目は 最初の手に「先に取ると 詰む」手が ある
//  J 再現      面の seed から 同じ盤・同じ測定値が 作り直せる
//  L 道の細さ  b = 解の本数^(1/par)（1 手あたりの 正解の手の数）。2〜5 面目の 幾何平均が W1 は ゆるく、W2 以降は 2.1 以下、W5〜W7 は 1.9 以下、W8 は 2.4 以下
//  K 規模      たどる 盤の数と 時間（遊んでいる間に 止まらない）
import { readFileSync } from 'node:fs';
import {
  Explorer, WORLD_CONF, applyMove, compile, hintFor, isPT, movesOf, keyOf, stats,
  type LevelDef, type Pc,
} from '../src/logic.ts';
import { mulberry32 } from '../src/rng.ts';
import { SLOTS, build } from './gen-levels.ts';

const quick = process.argv.includes('--quick');
const data = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { name: string; levels: LevelDef[] }[];
let fails = 0;
const fail = (m: string): void => {
  fails++;
  console.log('  NG:', m);
};
const check = (c: boolean, m: string): void => {
  if (!c) fail(m);
};
const levels = data.flatMap((w) => w.levels);
const section = (s: string): void => console.log(`\n${s}`);
const t0 = Date.now();

// ---------------------------------------------------------------- 実装 B（盤の文字列。logic.ts を使わない）
type Board = string[]; // 長さ rows*cols。'.' か 駒の文字
function movesB(b: Board, rows: number, cols: number): [number, number][] {
  const out: [number, number][] = [];
  const get = (r: number, c: number): string => (r < 0 || r >= rows || c < 0 || c >= cols ? '#' : b[r * cols + c]!);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = b[r * cols + c]!;
      if (ch === '.') continue;
      const from = r * cols + c;
      const ray = (dr: number, dc: number): void => {
        let rr = r + dr;
        let cc = c + dc;
        while (get(rr, cc) === '.') {
          rr += dr;
          cc += dc;
        }
        if (get(rr, cc) !== '#') out.push([from, rr * cols + cc]);
      };
      const hop = (dr: number, dc: number): void => {
        const g = get(r + dr, c + dc);
        if (g !== '.' && g !== '#') out.push([from, (r + dr) * cols + c + dc]);
      };
      const rook = ch === 'R' || ch === 'Q';
      const bish = ch === 'B' || ch === 'Q';
      if (rook) [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, d]) => ray(a!, d!));
      if (bish) [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, d]) => ray(a!, d!));
      if (ch === 'N') for (const a of [1, -1, 2, -2]) for (const d of [1, -1, 2, -2]) if (Math.abs(a) !== Math.abs(d)) hop(a, d);
      if (ch === 'K') for (let a = -1; a <= 1; a++) for (let d = -1; d <= 1; d++) if (a || d) hop(a, d);
      if (ch === 'P') {
        hop(-1, -1);
        hop(-1, 1);
      }
    }
  }
  return out;
}
const boardOf = (def: LevelDef): Board => def.grid.join('').split('');
const applyB = (b: Board, [f, t]: [number, number]): Board => {
  const nb = b.slice();
  nb[t] = nb[f]!;
  nb[f] = '.';
  return nb;
};
const countB = (b: Board): number => b.filter((x) => x !== '.').length;

interface BRes {
  sols: number;
  p: number;
}
function exploreB(rows: number, cols: number): { visit: (b: Board) => BRes; memo: Map<string, BRes> } {
  const memo = new Map<string, BRes>();
  const visit = (b: Board): BRes => {
    if (countB(b) === 1) return { sols: 1, p: 1 };
    const k = b.join('');
    const hit = memo.get(k);
    if (hit) return hit;
    const mv = movesB(b, rows, cols);
    let sols = 0;
    let p = 0;
    for (const m of mv) {
      const r = visit(applyB(b, m));
      sols += r.sols;
      p += r.p;
    }
    const res = { sols, p: mv.length ? p / mv.length : 0 };
    memo.set(k, res);
    return res;
  };
  return { visit, memo };
}
/** メモ無しの 総当たり（小さい盤だけ） */
function brute(b: Board, rows: number, cols: number): number {
  if (countB(b) === 1) return 1;
  let s = 0;
  for (const m of movesB(b, rows, cols)) s += brute(applyB(b, m), rows, cols);
  return s;
}

// ---------------------------------------------------------------- A 構造
section('A 構造');
check(data.length === 8 && data.every((w) => w.levels.length === 5), '8 ワールド × 5 面');
check(levels.length === 40, '全 40 面');
const sizes = new Set<string>();
let nMin = 99;
let nMax = 0;
for (const l of levels) {
  check(l.rows >= 4 && l.rows <= 6 && l.cols >= 4 && l.cols <= 6, `${l.id} 盤の大きさ ${l.rows}×${l.cols}`);
  sizes.add(`${l.rows}×${l.cols}`);
  check(l.grid.length === l.rows && l.grid.every((r) => r.length === l.cols && /^[.RBNQKP]+$/.test(r)), `${l.id} 文字`);
  const ps = compile(l);
  check(ps.length === l.n && l.n >= 3 && l.n <= 10, `${l.id} 駒の数 ${ps.length}`);
  check(l.par === l.n - 1, `${l.id} par = 駒の数 − 1`);
  check(l.sol.length === l.par, `${l.id} 解の長さ ${l.sol.length}`);
  check(ps.every((p) => isPT(p.t)), `${l.id} 駒の種類`);
  nMin = Math.min(nMin, l.n);
  nMax = Math.max(nMax, l.n);
}
console.log(`  40 面・盤 ${[...sizes].sort().join(' ')}・駒 ${nMin}〜${nMax} 匹`);

// ---------------------------------------------------------------- B 解の存在
section('B 解の存在（2 つの実装）');
for (const l of levels) {
  // A
  let ps: Pc[] = compile(l);
  let okA = true;
  for (const [a, b] of l.sol) {
    const i = ps.findIndex((p) => p.pos === a);
    const j = ps.findIndex((p) => p.pos === b);
    if (i < 0 || j < 0 || !movesOf(l.rows, l.cols, ps).some((m) => m[0] === i && m[1] === j)) {
      okA = false;
      break;
    }
    ps = applyMove(ps, [i, j]);
  }
  check(okA && ps.length === 1, `${l.id} 実装 A で 解が 通る`);
  // B
  let b = boardOf(l);
  let okB = true;
  for (const [a, c] of l.sol) {
    if (!movesB(b, l.rows, l.cols).some((m) => m[0] === a && m[1] === c)) {
      okB = false;
      break;
    }
    b = applyB(b, [a, c]);
  }
  check(okB && countB(b) === 1, `${l.id} 実装 B で 解が 通る`);
}
console.log('  40 面 OK');

// ---------------------------------------------------------------- C 解の本数
section('C 解の本数・でたらめ成功率（A / B / 総当たり）');
const measured = new Map<string, { st: ReturnType<typeof stats>; ms: number }>();
for (const l of levels) {
  const ts = Date.now();
  const st = stats(l.rows, l.cols, compile(l));
  const ms = Date.now() - ts;
  measured.set(l.id, { st, ms });
  const eb = exploreB(l.rows, l.cols);
  const rb = eb.visit(boardOf(l));
  check(st.sols === rb.sols, `${l.id} 解の本数 A=${st.sols} B=${rb.sols}`);
  check(Math.abs(st.p - rb.p) < 1e-12, `${l.id} 成功率 A=${st.p} B=${rb.p}`);
  check(st.sols === l.sols, `${l.id} 記録した解の本数 ${l.sols} と 一致`);
  check(Math.abs(st.p - l.p) < 1e-12, `${l.id} 記録した成功率と 一致`);
  check(st.trap === l.trap && st.states === l.states, `${l.id} 手筋・盤の数が 記録と 一致`);
  // 最初の手の 行き止まりを B で
  const b0 = boardOf(l);
  let trapB = 0;
  for (const m of movesB(b0, l.rows, l.cols)) if (eb.visit(applyB(b0, m)).sols === 0) trapB++;
  check(trapB === st.trap, `${l.id} 最初の行き止まり手 A=${st.trap} B=${trapB}`);
  if (l.n <= 6) check(brute(b0, l.rows, l.cols) === st.sols, `${l.id} 総当たりと 一致`);
  check(!st.capped, `${l.id} 打ち切りなし`);
}
console.log('  40 面 A=B・記録と一致・小さい盤は 総当たりとも 一致');

// ---------------------------------------------------------------- D 単調
section('D 単調（ワールドの中）');
for (const w of data) {
  const L = w.levels;
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1]!;
    const b = L[i]!;
    check(b.rows * b.cols >= a.rows * a.cols, `${b.id} 盤のマス数が 減った`);
    check(b.n >= a.n, `${b.id} 駒の数が 減った`);
    check(b.p <= a.p + 1e-12, `${b.id} 成功率が 上がった ${a.p.toFixed(3)} → ${b.p.toFixed(3)}`);
  }
}
console.log('  盤・駒・成功率 すべて 単調');

// ---------------------------------------------------------------- E ヒント / F 詰み検出
section('E ヒント・F 詰み検出');
const walks = quick ? 25 : 120;
let hintSteps = 0;
let stuckSeen = 0;
let walkStates = 0;
for (const l of levels) {
  const ex = new Explorer(l.rows, l.cols);
  const eb = exploreB(l.rows, l.cols);
  // 最初から ヒントだけで
  let ps = compile(l);
  let steps = 0;
  while (ps.length > 1 && steps < 20) {
    const h = hintFor(l.rows, l.cols, ps, ex, l.sol);
    if (h.kind !== 'move') {
      fail(`${l.id} ヒントが move でない (${h.kind})`);
      break;
    }
    check(movesOf(l.rows, l.cols, ps).some((m) => m[0] === h.mv[0] && m[1] === h.mv[1]), `${l.id} ヒントが 不正な手`);
    check(h.name.length > 0 && h.text.length > 0, `${l.id} ヒントの名前・理由`);
    ps = applyMove(ps, h.mv);
    steps++;
    hintSteps++;
  }
  check(ps.length === 1, `${l.id} ヒントだけで 完走`);
  // でたらめに 動いた 途中・行き止まり
  const rnd = mulberry32(l.seed ^ 0x5eed);
  for (let w = 0; w < walks; w++) {
    let cur = compile(l);
    while (true) {
      walkStates++;
      const solvA = ex.solvable(cur);
      const b = new Array<string>(l.rows * l.cols).fill('.');
      for (const p of cur) b[p.pos] = p.t;
      const solvB = cur.length === 1 ? true : eb.visit(b).sols > 0;
      check(solvA === solvB, `${l.id} 詰み検出が A=${solvA} B=${solvB}`);
      const h = hintFor(l.rows, l.cols, cur, ex, l.sol);
      if (cur.length === 1) {
        check(h.kind === 'done', `${l.id} 1 匹で done`);
        break;
      }
      if (!solvA) {
        stuckSeen++;
        check(h.kind === 'stuck', `${l.id} 解けない盤で stuck を 返さない`);
      } else {
        check(h.kind === 'move' && ex.solvable(applyMove(cur, h.mv)), `${l.id} 解ける盤で ヒントが 解へ 向かわない`);
      }
      const mv = movesOf(l.rows, l.cols, cur);
      if (!mv.length) break;
      cur = applyMove(cur, mv[Math.floor(rnd() * mv.length)]!);
    }
  }
}
console.log(`  最初からのヒント ${hintSteps} 手で 全面 完走・でたらめに 歩いた 盤 ${walkStates} 個で A=B・行き止まり ${stuckSeen} 個で 'stuck'`);

// ---------------------------------------------------------------- G 新要素
section('G 新要素');
data.forEach((w, wi) => {
  const fresh = WORLD_CONF[wi]!.fresh;
  w.levels.forEach((l, i) => {
    const types = new Set(l.grid.join('').replace(/\./g, '').split(''));
    if (fresh) {
      if (i === 0) check(types.size === 1 && types.has(fresh), `${l.id} 1 面目は ${fresh} だけ（${[...types].join('')}）`);
      else check(types.has(fresh), `${l.id} に ${fresh} がある`);
    } else if (i > 0) check(types.size >= 3, `${l.id} 3 種類以上 まざる（${[...types].join('')}）`);
  });
  check(WORLD_CONF[wi]!.teach.length > 0, `W${wi + 1} 教える文`);
});
console.log('  W1〜W6 の 1 面目は その駒だけ・2〜5 面目に その駒あり・W7〜W8 は 3 種類以上');

// ---------------------------------------------------------------- H でたらめ
section('H でたらめ成功率（厳密 と モンテカルロ・ワールド平均）');
const runs = quick ? 4000 : 20000;
for (const l of levels) {
  const rnd = mulberry32(l.seed ^ 0xabc);
  let ok = 0;
  for (let r = 0; r < runs; r++) {
    let cur = compile(l);
    while (cur.length > 1) {
      const mv = movesOf(l.rows, l.cols, cur);
      if (!mv.length) break;
      cur = applyMove(cur, mv[Math.floor(rnd() * mv.length)]!);
    }
    if (cur.length === 1) ok++;
  }
  const mc = ok / runs;
  const tol = 5 * Math.sqrt((l.p * (1 - l.p)) / runs) + 0.002;
  check(Math.abs(mc - l.p) <= tol, `${l.id} モンテカルロ ${mc.toFixed(4)} と 厳密 ${l.p.toFixed(4)} が 合わない`);
}
const arith: number[] = [];
const geo: number[] = [];
data.forEach((w) => {
  const ps = w.levels.slice(1).map((l) => l.p);
  arith.push(ps.reduce((a, b) => a + b, 0) / ps.length);
  geo.push(Math.exp(ps.reduce((a, b) => a + Math.log(b), 0) / ps.length));
});
console.log('  ワールド   ' + data.map((_, i) => `W${i + 1}`.padStart(7)).join(''));
console.log('  算術平均   ' + arith.map((x) => x.toFixed(3).padStart(7)).join(''));
console.log('  幾何平均   ' + geo.map((x) => x.toFixed(3).padStart(7)).join(''));
for (let i = 1; i < 8; i++) {
  check(arith[i]! < arith[i - 1]!, `W${i + 1} の 算術平均が 下がらない`);
  check(geo[i]! < geo[i - 1]!, `W${i + 1} の 幾何平均が 下がらない`);
}

// ---------------------------------------------------------------- I 手筋
section('I 手筋（先に取ると 詰む 手）');
for (const w of data) for (const l of w.levels.slice(1)) check(l.trap >= 1, `${l.id} 最初の手に 罠が ない`);
console.log('  2〜5 面目 すべて 罠あり');

// ---------------------------------------------------------------- J 再現
section('J 再現');
for (const l of levels) {
  const s = SLOTS.find((x) => `${x.w + 1}-${x.i + 1}` === l.id)!;
  const d = build(s, l.attempt);
  check(!!d && d.grid.join('/') === l.grid.join('/') && d.sols === l.sols && Math.abs(d.p - l.p) < 1e-12 && d.seed === l.seed, `${l.id} seed から 作り直した 面が ちがう`);
}
console.log('  40 面 seed から 同じ盤・同じ測定値');

// ---------------------------------------------------------------- K 規模
section('K 規模');
let maxStates = 0;
let maxMs = 0;
for (const l of levels) {
  const m = measured.get(l.id)!;
  maxStates = Math.max(maxStates, m.st.states);
  maxMs = Math.max(maxMs, m.ms);
  check(m.st.states <= 20000, `${l.id} 盤の数 ${m.st.states}`);
}
console.log(`  たどる 盤の数 最大 ${maxStates}・全探索 最大 ${maxMs}ms`);

// ---------------------------------------------------------------- L 道の細さ
section('L 道の細さ（b = 解の本数^(1/par)）');
const bOf = (l: LevelDef): number => Math.pow(l.sols, 1 / l.par);
const gb: number[] = [];
data.forEach((w, wi) => {
  const bs = w.levels.slice(1).map(bOf);
  const g = Math.exp(bs.reduce((a, b) => a + Math.log(b), 0) / bs.length);
  gb.push(g);
  check(bs.every((b) => b <= (wi === 0 ? 3.6 : 3)), `W${wi + 1}: どの面も b ≤ ${wi === 0 ? 3.6 : 3}`);
  if (wi >= 1 && wi < 7) check(g <= 2.1, `W${wi + 1} の b 幾何平均 ${g.toFixed(2)} ≤ 2.1`);
  if (wi >= 4) check(g <= (wi === 7 ? 2.4 : 1.9), `W${wi + 1} の b 幾何平均 ${g.toFixed(2)} ≤ ${wi === 7 ? 2.4 : 1.9}（W8 は 10 匹の 6×6 で 下限が 高い）`);
});
check(gb[0]! > Math.max(...gb.slice(4)), 'W1 は W5〜W8 より 道が 太い');
console.log('  ワールド     ' + data.map((_, i) => `W${i + 1}`.padStart(6)).join(''));
console.log('  b 幾何平均   ' + gb.map((x) => x.toFixed(2).padStart(6)).join(''));
console.log(`  解の本数 最大 ${Math.max(...levels.map((l) => l.sols))}（以前は 69491）・W5〜W8 の 2〜5 面目 最大 ${Math.max(...data.slice(4).flatMap((w) => w.levels.slice(1).map((l) => l.sols)))}`);

// ---------------------------------------------------------------- 一覧
section('一覧');
console.log('  面   盤   駒  解の本数    b   成功率  罠/手  盤の数');
for (const l of levels) {
  console.log(`  ${l.id}  ${l.rows}x${l.cols}  ${String(l.n).padStart(2)}  ${String(l.sols).padStart(7)} ${bOf(l).toFixed(2)}  ${l.p.toFixed(3)}  ${l.trap}/${measured.get(l.id)!.st.first}  ${l.states}`);
}
void keyOf;

console.log(`\n${fails ? `NG ${fails} 件` : 'ALL OK'}  (${Date.now() - t0}ms)`);
process.exit(fails ? 1 : 0);
