// ぱくぱくにゃん の規則（ソリティアチェス）。この冒頭が正本。
//
//  盤に どうぶつの駒が 何匹か 置かれている。駒の動きは チェスと同じ:
//    R ルーク（くま）   たて・よこに 何マスでも（まん中に 駒が あると 通れない）
//    B ビショップ（うさぎ） ななめに 何マスでも（同じく とおれない）
//    N ナイト（うま）   L 字に とびこえる（まん中の 駒は じゃまにならない）
//    Q クイーン（ねこ） たて・よこ・ななめに 何マスでも
//    K キング（ライオン）  となり 8 マスへ 1 マス
//    P ポーン（ひよこ）  ななめ前（画面の 上）の 1 マスだけ
//  毎手、かならず 他の駒を「取る」。取った駒は 盤から きえ、動いた駒が その場所に すわる。
//  取れる手が なくなる（行き止まり）前に、最後の 1 匹に すれば クリア。手数は かならず 駒の数 − 1（par）。

export const PTYPES = ['R', 'B', 'N', 'Q', 'K', 'P'] as const;
export type PT = (typeof PTYPES)[number];
export const isPT = (c: string): c is PT => (PTYPES as readonly string[]).includes(c);

export interface Pc {
  t: PT;
  pos: number;
  id: number;
}
/** [うごく駒の添字, 取られる駒の添字]（配列 ps の添字） */
export type Move = [number, number];

export interface LevelDef {
  id: string; // '3-2'
  rows: number;
  cols: number;
  grid: string[]; // '.' か 駒の文字
  n: number; // 駒の数
  par: number; // = n - 1
  sol: [number, number][]; // 解の 1 つ（マスの番号 から → へ）
  seed: number;
  attempt: number;
  // 作ったときの測定値（audit が測り直して一致を見る）
  sols: number; // 解（取る順の並び）の本数
  p: number; // でたらめに 選んだときの 成功率（厳密）
  trap: number; // 最初の手のうち 行き止まりに なるもの
  states: number; // たどりつく 盤の数
}

export interface WorldConf {
  name: string;
  /** その ワールドで 新しく出る駒（なければ null） */
  fresh: PT | null;
  /** 1 面目に出す 一言 */
  teach: string;
}
export const WORLD_CONF: WorldConf[] = [
  { name: 'くま', fresh: 'R', teach: 'くまは たて・よこへ まっすぐ。ほかの 駒を ぱくっと 取って、1 匹だけ のこそう。' },
  { name: 'うさぎ', fresh: 'B', teach: 'うさぎは ななめへ すすんで 取る。まん中に 駒が あると とおれないよ。' },
  { name: 'うま', fresh: 'N', teach: 'うまは L 字に とびこえる。まん中の 駒は じゃまに ならない。' },
  { name: 'ねこ', fresh: 'Q', teach: 'ねこは たて・よこ・ななめ どこへでも すすめる。つよいけど 取りすぎに ちゅうい。' },
  { name: 'ライオン', fresh: 'K', teach: 'ライオンは となりの 1 マスだけ。じっくり 近づいて 取ろう。' },
  { name: 'ひよこ', fresh: 'P', teach: 'ひよこは ななめ前（うえ）の 1 マスだけ 取れる。うしろへは 戻れない。' },
  { name: 'まぜまぜ', fresh: null, teach: 'いろんな 駒が まざる。取る じゅんばんを 考えよう。' },
  { name: 'ぱくぱく', fresh: null, teach: '大きな 盤で たくさんの 駒を ぱくぱく。さいごの 1 匹から 逆に 考えると 見えてくるよ。' },
];

export const PNAME: Record<PT, string> = { R: 'くま', B: 'うさぎ', N: 'うま', Q: 'ねこ', K: 'ライオン', P: 'ひよこ' };
export const PMOVE: Record<PT, string> = {
  R: 'たて・よこ', B: 'ななめ', N: 'L 字', Q: 'ぜんぶの 向き', K: 'となり 1 マス', P: 'ななめ前',
};

const ORTH: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIAG: [number, number][] = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const KN: [number, number][] = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];

/** t の駒が from から 取れる マス（occ = そこに 駒が いるか） */
export function attacks(t: PT, rows: number, cols: number, from: number, occ: (i: number) => boolean): number[] {
  const r = Math.floor(from / cols);
  const c = from % cols;
  const out: number[] = [];
  const slide = (dirs: [number, number][]): void => {
    for (const [dr, dc] of dirs) {
      let rr = r + dr;
      let cc = c + dc;
      while (rr >= 0 && rr < rows && cc >= 0 && cc < cols) {
        const i = rr * cols + cc;
        if (occ(i)) {
          out.push(i);
          break;
        }
        rr += dr;
        cc += dc;
      }
    }
  };
  const step = (dirs: [number, number][]): void => {
    for (const [dr, dc] of dirs) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
      const i = rr * cols + cc;
      if (occ(i)) out.push(i);
    }
  };
  if (t === 'R') slide(ORTH);
  else if (t === 'B') slide(DIAG);
  else if (t === 'Q') slide([...ORTH, ...DIAG]);
  else if (t === 'N') step(KN);
  else if (t === 'K') step([...ORTH, ...DIAG]);
  else step([[-1, -1], [-1, 1]]);
  return out;
}

/** 逆向き: t の駒が y から x を 取れる y。occ は 駒のいるマス。空きマスだけ返す。 */
export function sources(t: PT, rows: number, cols: number, x: number, occ: (i: number) => boolean): number[] {
  const r = Math.floor(x / cols);
  const c = x % cols;
  const out: number[] = [];
  const slide = (dirs: [number, number][]): void => {
    for (const [dr, dc] of dirs) {
      let rr = r + dr;
      let cc = c + dc;
      while (rr >= 0 && rr < rows && cc >= 0 && cc < cols) {
        const i = rr * cols + cc;
        if (occ(i)) break;
        out.push(i);
        rr += dr;
        cc += dc;
      }
    }
  };
  const step = (dirs: [number, number][]): void => {
    for (const [dr, dc] of dirs) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
      const i = rr * cols + cc;
      if (!occ(i)) out.push(i);
    }
  };
  if (t === 'R') slide(ORTH);
  else if (t === 'B') slide(DIAG);
  else if (t === 'Q') slide([...ORTH, ...DIAG]);
  else if (t === 'N') step(KN);
  else if (t === 'K') step([...ORTH, ...DIAG]);
  else step([[1, -1], [1, 1]]);
  return out;
}

/** 面の文字 → 駒のならび（添字 = id。上の行から順） */
export function compile(def: LevelDef): Pc[] {
  const ps: Pc[] = [];
  for (let r = 0; r < def.rows; r++) {
    for (let c = 0; c < def.cols; c++) {
      const ch = def.grid[r]![c]!;
      if (isPT(ch)) ps.push({ t: ch, pos: r * def.cols + c, id: ps.length });
    }
  }
  return ps;
}

export function gridOf(rows: number, cols: number, ps: Pc[]): string[] {
  const g = Array.from({ length: rows }, () => Array<string>(cols).fill('.'));
  for (const p of ps) g[Math.floor(p.pos / cols)]![p.pos % cols] = p.t;
  return g.map((r) => r.join(''));
}

/** いまの盤で 取れる手（[うごく駒, 取られる駒] の 添字） */
export function movesOf(rows: number, cols: number, ps: Pc[]): Move[] {
  const at = new Map<number, number>();
  ps.forEach((p, i) => at.set(p.pos, i));
  const out: Move[] = [];
  ps.forEach((p, i) => {
    for (const x of attacks(p.t, rows, cols, p.pos, (s) => at.has(s))) out.push([i, at.get(x)!]);
  });
  return out;
}

/** 1 手 すすめた盤（添字の順は 元のまま、取られた駒だけ 消える） */
export function applyMove(ps: Pc[], mv: Move): Pc[] {
  const [i, j] = mv;
  const out: Pc[] = [];
  ps.forEach((p, k) => {
    if (k === j) return;
    out.push(k === i ? { ...p, pos: ps[j]!.pos } : p);
  });
  return out;
}

export const keyOf = (ps: Pc[]): string =>
  ps
    .map((p) => p.pos * 8 + PTYPES.indexOf(p.t))
    .sort((a, b) => a - b)
    .join(',');

export interface Stats {
  states: number; // たどりつく 盤の数
  sols: number; // 解（取る順の並び）の本数
  p: number; // でたらめ成功率
  dead: number; // 解けない 盤の数（行き止まりに はまった）
  trap: number; // 最初の手のうち 解けなくなる もの
  first: number; // 最初の手の数
  capped: boolean;
}

/** 状態をたどって 解の数・でたらめ成功率・行き止まりの数を 一度に出す（実装 A: 駒のならび + メモ） */
export class Explorer {
  readonly memo = new Map<string, { sols: number; p: number }>();
  capped = false;
  readonly rows: number;
  readonly cols: number;
  readonly cap: number;
  constructor(rows: number, cols: number, cap = Infinity) {
    this.rows = rows;
    this.cols = cols;
    this.cap = cap;
  }

  visit(ps: Pc[]): { sols: number; p: number } {
    if (ps.length === 1) return { sols: 1, p: 1 };
    const k = keyOf(ps);
    const hit = this.memo.get(k);
    if (hit) return hit;
    if (this.memo.size >= this.cap) {
      this.capped = true;
      return { sols: 0, p: 0 };
    }
    const mv = movesOf(this.rows, this.cols, ps);
    let sols = 0;
    let p = 0;
    for (const m of mv) {
      const r = this.visit(applyMove(ps, m));
      sols += r.sols;
      p += r.p;
    }
    const res = { sols, p: mv.length ? p / mv.length : 0 };
    this.memo.set(k, res);
    return res;
  }
  solvable(ps: Pc[]): boolean {
    return this.visit(ps).sols > 0;
  }
}

export function stats(rows: number, cols: number, ps: Pc[], cap = Infinity): Stats {
  const ex = new Explorer(rows, cols, cap);
  const root = ex.visit(ps);
  let dead = 0;
  for (const v of ex.memo.values()) if (v.sols === 0) dead++;
  const mv = movesOf(rows, cols, ps);
  let trap = 0;
  for (const m of mv) if (!ex.solvable(applyMove(ps, m))) trap++;
  return { states: ex.memo.size + 1, sols: root.sols, p: root.p, dead, trap, first: mv.length, capped: ex.capped };
}

export const starsOf = (hints: number): 1 | 2 | 3 => (hints === 0 ? 3 : hints <= 2 ? 2 : 1);

// ---- ヒント ----
export type Hint =
  | { kind: 'done' }
  | { kind: 'stuck'; text: string }
  | { kind: 'move'; mv: Move; name: string; text: string };

/** いまの盤から 次の 1 手。解けない盤なら 'stuck'（もどすを すすめる）。 */
export function hintFor(rows: number, cols: number, ps: Pc[], ex: Explorer, sol: [number, number][]): Hint {
  if (ps.length <= 1) return { kind: 'done' };
  if (!ex.solvable(ps)) return { kind: 'stuck', text: 'このままでは 1 匹に できないよ。「もどす」で 少し 戻ろう' };
  const mv = movesOf(rows, cols, ps);
  const good = mv.filter((m) => ex.solvable(applyMove(ps, m)));
  // 作った解が 今の盤でも 使えるなら それを 優先（ヒントが 毎回 ぶれない）
  const at = new Map<number, number>();
  ps.forEach((p, i) => at.set(p.pos, i));
  let pick: Move | undefined;
  for (const [a, b] of sol) {
    const i = at.get(a);
    const j = at.get(b);
    if (i === undefined || j === undefined) continue;
    const m = good.find((g) => g[0] === i && g[1] === j);
    if (m) {
      pick = m;
      break;
    }
  }
  pick ??= good[0]!;
  const [i, j] = pick;
  const tgt = ps[j]!;
  const hitters = mv.filter((m) => m[1] === j).length;
  const bad = mv.length - good.length;
  const me = ps[i]!;
  if (hitters === 1 && !mv.some((m) => m[0] === j)) {
    return { kind: 'move', mv: pick, name: 'ひとりだけ', text: `この ${PNAME[tgt.t]}を 取れるのは ${PNAME[me.t]}だけ。さきに ぱくっと` };
  }
  if (bad > 0) {
    return { kind: 'move', mv: pick, name: 'じゅんばん', text: `${bad} つの 取り方は 行き止まりに なる。まず この ${PNAME[tgt.t]}から` };
  }
  return { kind: 'move', mv: pick, name: 'つぎの 1 手', text: `${PNAME[me.t]}が ${PNAME[tgt.t]}を 取ろう` };
}
