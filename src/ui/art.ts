// 絵はすべてコード製の SVG（画像ファイルは持たない）。
// 駒は 色・どうぶつの形・右下の「動きの しるし」の 3 つで 見分けられる。
//
//  R くま（茶・丸い耳・＋）  B うさぎ（ピンク・長い耳・×）  N うま（青・たてに長い顔・L）
//  Q ねこ（むらさき・王冠・＊）  K ライオン（だいだい・たてがみ・◎）  P ひよこ（黄・くちばし・ハ の字）
import { PTYPES, type PT } from '../logic.ts';

export const PCOL: Record<PT, string> = { R: '#b5835a', B: '#f4a6c0', N: '#6fa8dc', Q: '#a77bd9', K: '#f2a33a', P: '#f7d447' };
export const PDARK: Record<PT, string> = { R: '#7d5233', B: '#c0587e', N: '#3a73ab', Q: '#6e45a3', K: '#b8681c', P: '#b8921a' };

const INK = '#3b2a1c';
const wrap = (body: string, cls = ''): string => `<svg viewBox="0 0 100 100" aria-hidden="true" class="${cls}">${body}</svg>`;

export type Mood = 'normal' | 'happy' | 'open';

function eyes(y: number, dx: number, mood: Mood): string {
  if (mood === 'happy') {
    return `<path d="M${50 - dx - 6} ${y} q6 -8 12 0 M${50 + dx - 6} ${y} q6 -8 12 0" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round" />`;
  }
  return (
    `<circle cx="${50 - dx}" cy="${y}" r="5" fill="${INK}" /><circle cx="${50 + dx}" cy="${y}" r="5" fill="${INK}" />` +
    `<circle cx="${50 - dx + 1.6}" cy="${y - 1.8}" r="1.7" fill="#fff" /><circle cx="${50 + dx + 1.6}" cy="${y - 1.8}" r="1.7" fill="#fff" />`
  );
}
function mouth(y: number, mood: Mood): string {
  if (mood === 'open') {
    return `<path d="M${50 - 11} ${y - 2} q11 -3 22 0 q-1 17 -11 17 q-10 0 -11 -17 z" fill="#8f2a3c" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" /><ellipse cx="50" cy="${y + 10}" rx="6" ry="3.6" fill="#ff7b8e" />`;
  }
  if (mood === 'happy') return `<path d="M${50 - 9} ${y} q9 9 18 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" />`;
  return `<path d="M50 ${y - 3} v3 M50 ${y} q-5 6 -10 2 M50 ${y} q5 6 10 2" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" />`;
}

/** 駒の顔（1 マスに 入る）。 */
export function pieceInner(t: PT, mood: Mood = 'normal'): string {
  const c = PCOL[t];
  const d = PDARK[t];
  switch (t) {
    case 'R':
      return (
        `<circle cx="24" cy="26" r="13" fill="${c}" stroke="${d}" stroke-width="4" /><circle cx="24" cy="26" r="6" fill="#f3b6b6" />` +
        `<circle cx="76" cy="26" r="13" fill="${c}" stroke="${d}" stroke-width="4" /><circle cx="76" cy="26" r="6" fill="#f3b6b6" />` +
        `<circle cx="50" cy="55" r="36" fill="${c}" stroke="${d}" stroke-width="4" />` +
        `<ellipse cx="50" cy="67" rx="17" ry="13" fill="#f3dcc0" />` +
        eyes(50, 15, mood) +
        `<ellipse cx="50" cy="59" rx="5.4" ry="3.8" fill="${INK}" />` +
        mouth(68, mood === 'open' ? 'open' : mood)
      );
    case 'B':
      return (
        `<ellipse cx="34" cy="25" rx="10" ry="23" fill="${c}" stroke="${d}" stroke-width="4" /><ellipse cx="34" cy="26" rx="4.6" ry="15" fill="#fff" opacity=".8" />` +
        `<ellipse cx="66" cy="25" rx="10" ry="23" fill="${c}" stroke="${d}" stroke-width="4" /><ellipse cx="66" cy="26" rx="4.6" ry="15" fill="#fff" opacity=".8" />` +
        `<ellipse cx="50" cy="63" rx="35" ry="29" fill="${c}" stroke="${d}" stroke-width="4" />` +
        `<ellipse cx="31" cy="68" rx="7" ry="5" fill="#fff" opacity=".45" /><ellipse cx="69" cy="68" rx="7" ry="5" fill="#fff" opacity=".45" />` +
        eyes(57, 15, mood) +
        `<path d="M46 66 h8 l-4 4 z" fill="#e5586b" />` +
        mouth(73, mood)
      );
    case 'N':
      return (
        `<path d="M27 34 L24 8 L44 24 Z M73 34 L76 8 L56 24 Z" fill="${c}" stroke="${d}" stroke-width="4" stroke-linejoin="round" />` +
        `<path d="M50 6 q-9 6 -4 16 q4 -8 8 -2 q6 -9 -4 -14 z" fill="${d}" />` +
        `<ellipse cx="50" cy="52" rx="28" ry="39" fill="${c}" stroke="${d}" stroke-width="4" />` +
        `<path d="M50 14 v22" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5" />` +
        `<ellipse cx="50" cy="75" rx="18" ry="13" fill="#d6e6f6" stroke="${d}" stroke-width="2.4" />` +
        eyes(46, 14, mood) +
        `<circle cx="43" cy="72" r="2.4" fill="${INK}" /><circle cx="57" cy="72" r="2.4" fill="${INK}" />` +
        (mood === 'normal' ? '' : mouth(82, mood))
      );
    case 'Q':
      return (
        `<path d="M18 42 L22 12 L46 30 Z M82 42 L78 12 L54 30 Z" fill="${c}" stroke="${d}" stroke-width="4" stroke-linejoin="round" />` +
        `<path d="M25 32 L27 21 L38 30 Z M75 32 L73 21 L62 30 Z" fill="#ffc9c9" />` +
        `<ellipse cx="50" cy="58" rx="37" ry="32" fill="${c}" stroke="${d}" stroke-width="4" />` +
        `<path d="M32 30 L35 10 L44 22 L50 6 L56 22 L65 10 L68 30 Z" fill="#ffd45a" stroke="#a87c0a" stroke-width="3.4" stroke-linejoin="round" />` +
        `<circle cx="50" cy="26" r="2.6" fill="#e0526a" />` +
        eyes(55, 15, mood) +
        `<path d="M46 63 h8 l-4 4 z" fill="#e5586b" />` +
        mouth(69, mood) +
        `<path d="M21 64 l-11 -3 M21 70 l-11 3 M79 64 l11 -3 M79 70 l11 3" stroke="${d}" stroke-width="2.2" stroke-linecap="round" />`
      );
    case 'K': {
      let mane = '';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        mane += `<circle cx="${(50 + Math.cos(a) * 34).toFixed(1)}" cy="${(54 + Math.sin(a) * 34).toFixed(1)}" r="13" fill="${c}" stroke="${d}" stroke-width="3" />`;
      }
      return (
        mane +
        `<circle cx="50" cy="54" r="36" fill="${c}" />` +
        `<circle cx="50" cy="54" r="29" fill="#f6c667" stroke="${d}" stroke-width="3" />` +
        `<circle cx="30" cy="30" r="7" fill="#f6c667" stroke="${d}" stroke-width="3" /><circle cx="70" cy="30" r="7" fill="#f6c667" stroke="${d}" stroke-width="3" />` +
        `<ellipse cx="50" cy="66" rx="14" ry="10" fill="#fbe6b3" />` +
        eyes(50, 12, mood) +
        `<path d="M44 58 h12 l-6 6 z" fill="${INK}" />` +
        mouth(70, mood)
      );
    }
    case 'P':
      return (
        `<path d="M44 20 q-2 -13 5 -16 q-1 8 5 8 q2 -6 8 -6 q-3 8 -8 14 z" fill="${d}" />` +
        `<circle cx="50" cy="56" r="37" fill="${c}" stroke="${d}" stroke-width="4" />` +
        `<ellipse cx="22" cy="62" rx="9" ry="14" fill="${c}" stroke="${d}" stroke-width="3.4" transform="rotate(14 22 62)" /><ellipse cx="78" cy="62" rx="9" ry="14" fill="${c}" stroke="${d}" stroke-width="3.4" transform="rotate(-14 78 62)" />` +
        `<circle cx="30" cy="62" r="6" fill="#f6a38a" opacity=".6" /><circle cx="70" cy="62" r="6" fill="#f6a38a" opacity=".6" />` +
        eyes(50, 15, mood) +
        (mood === 'open'
          ? `<path d="M38 60 h24 l-12 20 z" fill="#f08a3c" stroke="#b8681c" stroke-width="3" stroke-linejoin="round" /><path d="M43 64 h14 l-7 10 z" fill="#8f2a3c" />`
          : `<path d="M41 60 h18 l-9 12 z" fill="#f08a3c" stroke="#b8681c" stroke-width="3" stroke-linejoin="round" />`)
      );
  }
}

/** 動きの しるし（右下の 丸いバッジ。色に頼らず 駒の動きを 示す） */
export function glyph(t: PT, cx = 82, cy = 82): string {
  const d = PDARK[t];
  const s = (path: string): string => `<path d="${path}" fill="none" stroke="${d}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />`;
  let g = '';
  const x = cx;
  const y = cy;
  if (t === 'R') g = s(`M${x} ${y - 9} v18 M${x - 9} ${y} h18`);
  else if (t === 'B') g = s(`M${x - 7} ${y - 7} l14 14 M${x + 7} ${y - 7} l-14 14`);
  else if (t === 'N') g = s(`M${x - 6} ${y - 10} v14 h13`) + `<path d="M${x + 8} ${y + 4} l-5 -5 v10 z" fill="${d}" />`;
  else if (t === 'Q') g = s(`M${x} ${y - 9} v18 M${x - 9} ${y} h18 M${x - 6.5} ${y - 6.5} l13 13 M${x + 6.5} ${y - 6.5} l-13 13`);
  else if (t === 'K') g = `<circle cx="${x}" cy="${y}" r="8" fill="none" stroke="${d}" stroke-width="4" /><circle cx="${x}" cy="${y}" r="2.4" fill="${d}" />`;
  else g = s(`M${x} ${y + 8} L${x - 8} ${y - 6} M${x} ${y + 8} L${x + 8} ${y - 6}`) + `<path d="M${x - 9} ${y - 8} h6 v6 z M${x + 9} ${y - 8} h-6 v6 z" fill="${d}" />`;
  return `<circle cx="${cx}" cy="${cy}" r="16" fill="#fff" stroke="${d}" stroke-width="3.5" />${g}`;
}

/** 駒（動きのバッジつき） */
export function pieceSvg(t: PT, mood: Mood = 'normal', cls = 'pc-art'): string {
  return wrap(pieceInner(t, mood) + glyph(t), cls);
}

/** あそびかた用: 動き方の 小さな 盤（5×5）。駒を中央に、行ける所に ●、とびこす所は ○ */
export function moveDiagram(t: PT): string {
  const cs = 20;
  const N = 5;
  const cx = t === 'P' ? 2 : 2;
  const cy = t === 'P' ? 3 : 2;
  const dots = new Set<string>();
  const add = (r: number, c: number): void => {
    if (r >= 0 && r < N && c >= 0 && c < N) dots.add(`${r},${c}`);
  };
  const dirs: Record<string, [number, number][]> = {
    o: [[-1, 0], [1, 0], [0, -1], [0, 1]],
    d: [[-1, -1], [-1, 1], [1, -1], [1, 1]],
  };
  if (t === 'R' || t === 'Q') for (const [dr, dc] of dirs.o!) for (let k = 1; k < 5; k++) add(cy + dr * k, cx + dc * k);
  if (t === 'B' || t === 'Q') for (const [dr, dc] of dirs.d!) for (let k = 1; k < 5; k++) add(cy + dr * k, cx + dc * k);
  if (t === 'K') for (const [dr, dc] of [...dirs.o!, ...dirs.d!]) add(cy + dr, cx + dc);
  if (t === 'N') for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]] as [number, number][]) add(cy + dr, cx + dc);
  if (t === 'P') {
    add(cy - 1, cx - 1);
    add(cy - 1, cx + 1);
  }
  let body = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) body += `<rect x="${c * cs}" y="${r * cs}" width="${cs}" height="${cs}" fill="${(r + c) % 2 ? '#efe5cc' : '#f7f0de'}" />`;
  for (const k of dots) {
    const [r, c] = k.split(',').map(Number) as [number, number];
    body += `<circle cx="${c * cs + cs / 2}" cy="${r * cs + cs / 2}" r="5.2" fill="${PDARK[t]}" opacity=".75" />`;
  }
  body += `<svg x="${cx * cs + 1}" y="${cy * cs + 1}" width="${cs - 2}" height="${cs - 2}" viewBox="0 0 100 100">${pieceInner(t)}</svg>`;
  return `<svg viewBox="0 0 ${N * cs} ${N * cs}" class="mdiag" aria-hidden="true">${body}</svg>`;
}

/** アプリアイコン: 大きなねこが ひよこを ぱくっ */
export function iconSvg(): string {
  return (
    `<rect width="100" height="100" fill="#f6f5ef" />` +
    `<g transform="translate(6 6) scale(.88)">${pieceInner('Q', 'open')}</g>` +
    `<g transform="translate(58 4) scale(.38)">${pieceInner('P')}</g>` +
    `<g transform="translate(66 62) scale(.3)">${pieceInner('R')}</g>`
  );
}

/** ホームの絵: 6 匹が 盤に ならぶ（CSS で ちょっと はねる） */
export function heroHtml(): string {
  const t = 100;
  let bg = '';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) bg += `<rect x="${c * t + 4}" y="${r * t + 4}" width="${t - 8}" height="${t - 8}" rx="14" fill="${(r + c) % 2 ? '#efe5cc' : '#f7f0de'}" />`;
  const place: [PT, number, number][] = [['R', 0, 0], ['B', 1, 0], ['N', 3, 0], ['Q', 1, 1], ['K', 2, 2], ['P', 0, 2]];
  let pcs = '';
  place.forEach(([k, c, r], i) => {
    const mood: Mood = k === 'Q' ? 'open' : 'normal';
    pcs += `<g class="hero-pc hero-pc${i % 3}" transform="translate(${c * t} ${r * t})"><g class="hero-pc-in">${pieceInner(k, mood)}</g></g>`;
  });
  return `<div class="hero" role="img" aria-label="どうぶつの 駒が ならぶ 盤の絵"><svg class="hero-svg" viewBox="0 0 400 300">${bg}${pcs}</svg></div>`;
}

export const ALL_TYPES = PTYPES;
