import { getLevel, nextLevelId, worldIndexOf, ALL_LEVELS } from '../../levels.ts';
import { Explorer, PNAME, WORLD_CONF, applyMove, attacks, compile, hintFor, movesOf, type Hint, type Pc } from '../../logic.ts';
import { PCOL, pieceSvg, type Mood } from '../art.ts';
import { iconBack, iconGear, iconHelp, iconHint, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import type { Deps } from '../types.ts';


/** 画面の見出し用: 全ステージを通した番号（1 始まり） */
const stageNo = (id: string): number => ALL_LEVELS.findIndex((l) => l.id === id) + 1;
const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MAX_T = 84; // 1 マスの最大（px）
const MIN_T = 30; // 1 マスの最小
const TAP_PX = 10; // これ以上 動いたら タップではない
const SVGNS = 'http://www.w3.org/2000/svg';

interface Snap {
  ps: Pc[];
  moves: [number, number][];
}

export function renderGame(root: HTMLElement, levelId: string, deps: Deps): () => void {
  const def = getLevel(levelId);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const level = def;
  const { rows, cols } = level;
  const n = rows * cols;
  const wi = worldIndexOf(level.id);
  const next = nextLevelId(level.id);
  const noMotion = reduced();
  const ex = new Explorer(rows, cols);
  const initial = compile(level);

  // ---- 状態 ----
  let ps: Pc[] = initial;
  let moves: [number, number][] = []; // ここまでの手（マス番号 から → へ）
  let undoStack: Snap[] = [];
  let stash: { cur: Snap; undo: Snap[] } | null = null; // やりなおしを 取り消す用
  let selected = -1; // 選んでいる駒の id
  let cleared = false;
  let disposed = false;
  let hintsUsed = 0;
  let curHint: Hint | null = null;
  let hintTimer = 0;
  let noteTimer = 0;
  let overlayTimer = 0;
  const timers = new Set<number>();
  let t = 60;
  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  // ---- DOM ----
  root.innerHTML = `
    <div class="app game-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="戻る">${iconBack()}</button></div>
          <h1 class="title">ステージ ${stageNo(level.id)}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar">
          <span class="stat"><span class="stat-label">残り</span><span class="stat-num left">0</span><span class="stat-label">匹</span></span>
          <span class="stat"><span class="stat-label">取った</span><span class="stat-num eaten-n">0</span><span class="stat-label">/ ${level.par}</span></span>
        </div>
      </header>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。自分の駒をタップして、光った相手をタップでぱくっと取る"></svg></div></div>
      <p class="msg" aria-live="polite"></p>
      <p class="sr-only" aria-live="polite"></p>
      <footer class="footer tools">
        <button class="tool undo-btn" type="button" aria-label="一つ戻す" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やり直し">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <p class="message-title">全部ぱくぱく！</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">次へ</button>
            <button class="sheet-btn quiet again-btn" type="button">もう一度</button>
            <button class="sheet-btn quiet select-btn" type="button">ステージへ</button>
          </div>
        </div>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(s: string): T => root.querySelector<T>(s)!;
  const wrap = q('.board-wrap');
  const stage = q('.stage');
  const board = root.querySelector<SVGSVGElement>('.board')!;
  const msgEl = q('.msg');
  const srEl = q('.sr-only');
  const undoBtn = q<HTMLButtonElement>('.undo-btn');
  if (!next) q('.next-btn').setAttribute('hidden', '');

  const mk = (tag: string, attrs: Record<string, string | number>, parent?: Element): SVGElement => {
    const e = document.createElementNS(SVGNS, tag);
    for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, String(v));
    parent?.appendChild(e);
    return e;
  };
  // レイヤー: 床 → えらんだ印 → 駒 → ヒント・エフェクト
  const gBg = mk('g', { class: 'l-bg' }, board);
  const gSel = mk('g', { class: 'l-sel', 'pointer-events': 'none' }, board);
  const gPc = mk('g', { class: 'l-pc', 'pointer-events': 'none' }, board);
  const gTop = mk('g', { class: 'l-top', 'pointer-events': 'none' }, board);
  const gFx = mk('g', { class: 'l-fx', 'pointer-events': 'none' }, board);
  const els = new Map<number, SVGGElement>(); // 駒の id → 要素
  const moodOf = new Map<number, Mood>();
  const px = (i: number): number => (i % cols) * t;
  const py = (i: number): number => Math.floor(i / cols) * t;
  const cx = (i: number): number => px(i) + t / 2;
  const cy = (i: number): number => py(i) + t / 2;

  const pieceHtml = (p: Pc, mood: Mood): string => pieceSvg(p.t, mood, 'pc-art').replace('<svg ', `<svg width="${t}" height="${t}" `);
  const setMood = (p: Pc, mood: Mood): void => {
    const el = els.get(p.id);
    if (!el) return;
    moodOf.set(p.id, mood);
    el.querySelector('.pcin')!.innerHTML = pieceHtml(p, mood);
  };
  const putAt = (el: SVGGElement, pos: number): void => {
    el.style.transform = `translate(${px(pos)}px, ${py(pos)}px)`;
  };
  const makeEl = (p: Pc, cls: string): SVGGElement => {
    const g = mk('g', { class: `pcg ${cls}`.trim() }, gPc) as SVGGElement;
    g.dataset.id = String(p.id);
    const inner = mk('g', { class: 'pcin' }, g);
    inner.innerHTML = pieceHtml(p, moodOf.get(p.id) ?? 'normal');
    els.set(p.id, g);
    putAt(g, p.pos);
    return g;
  };

  /** ps と 画面の駒を そろえる（animate=false なら 動かさず そろえる） */
  const syncPieces = (animate: boolean): void => {
    const live = new Set(ps.map((p) => p.id));
    for (const [id, el] of [...els]) {
      if (live.has(id)) continue;
      els.delete(id);
      el.remove();
    }
    for (const p of ps) {
      const el = els.get(p.id);
      if (!el) makeEl(p, animate && !noMotion ? 'pop' : '');
      else {
        if (!animate) el.classList.add('nt');
        putAt(el, p.pos);
        if (!animate) {
          void el.getBoundingClientRect();
          el.classList.remove('nt');
        }
      }
    }
  };

  const buildStatic = (): void => {
    gBg.replaceChildren();
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      mk('rect', { x: c * t + 1, y: r * t + 1, width: t - 2, height: t - 2, rx: Math.max(4, t * 0.16), fill: (r + c) % 2 ? '#f0e6cf' : '#f7f0de' }, gBg);
    }
    // 駒を 作り直す（大きさが 変わったので）
    for (const el of els.values()) el.remove();
    els.clear();
    for (const p of ps) makeEl(p, '');
  };

  // ---- えらんだ印・取れる相手 ----
  const targetsOf = (p: Pc): number[] => attacks(p.t, rows, cols, p.pos, (s) => ps.some((o) => o.pos === s));
  const drawSel = (): void => {
    gSel.replaceChildren();
    gTop.replaceChildren();
    const me = ps.find((p) => p.id === selected);
    if (!me) return;
    const r = Math.max(5, t * 0.18);
    mk('rect', { x: px(me.pos) + 2, y: py(me.pos) + 2, width: t - 4, height: t - 4, rx: r, fill: PCOL[me.t], 'fill-opacity': 0.28, stroke: '#ff9d2e', 'stroke-width': 4, class: 'sel-ring' }, gSel);
    for (const s of targetsOf(me)) {
      mk('line', { x1: cx(me.pos), y1: cy(me.pos), x2: cx(s), y2: cy(s), stroke: '#e0526a', 'stroke-opacity': 0.45, 'stroke-width': Math.max(3, t * 0.07), 'stroke-dasharray': `${t * 0.1} ${t * 0.12}`, 'stroke-linecap': 'round' }, gSel);
      mk('rect', { x: px(s) + 2, y: py(s) + 2, width: t - 4, height: t - 4, rx: r, fill: '#e0526a', 'fill-opacity': 0.2, stroke: '#e0526a', 'stroke-width': 3.4, 'stroke-dasharray': '7 5', class: 'tgt-ring' }, gSel);
      const fs = Math.max(10, t * 0.2);
      mk('rect', { x: px(s) + 3, y: py(s) + 3, width: fs * 2.5, height: fs * 1.35, rx: fs * 0.65, fill: '#e0526a' }, gTop);
      const tx = mk('text', { x: px(s) + 3 + fs * 1.25, y: py(s) + 3 + fs * 1.0, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 800, fill: '#fff', 'font-family': 'system-ui,sans-serif' }, gTop);
      tx.textContent = 'ぱく';
    }
    for (const [id, el] of els) el.classList.toggle('sel', id === selected);
  };
  const select = (id: number): void => {
    selected = id;
    for (const [pid, el] of els) el.classList.toggle('sel', pid === id);
    drawSel();
  };

  // ---- ヒント ----
  const clearHint = (): void => {
    window.clearTimeout(hintTimer);
    curHint = null;
    gFx.replaceChildren();
  };
  function drawHint(): void {
    gFx.replaceChildren();
    const h = curHint;
    if (!h || h.kind !== 'move') return;
    const a = ps[h.mv[0]]!;
    const b = ps[h.mv[1]]!;
    const col = '#ff9d2e';
    const r = Math.max(5, t * 0.18);
    for (const s of [a.pos, b.pos]) mk('rect', { x: px(s) + 2, y: py(s) + 2, width: t - 4, height: t - 4, rx: r, fill: col, 'fill-opacity': 0.2, stroke: col, 'stroke-width': 3.4, class: 'hint-ring' }, gFx);
    const x0 = cx(a.pos);
    const y0 = cy(a.pos);
    const x1 = cx(b.pos);
    const y1 = cy(b.pos);
    mk('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: col, 'stroke-width': Math.max(5, t * 0.14), 'stroke-linecap': 'round', 'stroke-dasharray': `${t * 0.16} ${t * 0.2}`, class: 'hint-arrow' }, gFx);
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const ux = (x1 - x0) / len;
    const uy = (y1 - y0) / len;
    const ax = x1 - ux * t * 0.3;
    const ay = y1 - uy * t * 0.3;
    mk('polygon', { points: `${ax + ux * t * 0.17},${ay + uy * t * 0.17} ${ax - ux * t * 0.05 - uy * t * 0.16},${ay - uy * t * 0.05 + ux * t * 0.16} ${ax - ux * t * 0.05 + uy * t * 0.16},${ay - uy * t * 0.05 - ux * t * 0.16}`, fill: col }, gFx);
  }

  // ---- レイアウト（盤の大きさは JS が決める。操作では 1px も動かない）----
  const layout = (): void => {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    t = Math.max(MIN_T, Math.min(MAX_T, Math.floor(Math.min(w / cols, h / rows))));
    stage.style.width = `${cols * t}px`;
    stage.style.height = `${rows * t}px`;
    board.setAttribute('width', String(cols * t));
    board.setAttribute('height', String(rows * t));
    board.setAttribute('viewBox', `0 0 ${cols * t} ${rows * t}`);
    buildStatic();
    drawSel();
    drawHint();
  };

  // ---- 表示 ----
  const baseMsg = (): string => (level.id.endsWith('-1') ? WORLD_CONF[wi]!.teach : '');
  const setMsg = (text: string, note = false, ms = 0): void => {
    window.clearTimeout(noteTimer);
    msgEl.textContent = text;
    msgEl.classList.toggle('note', note);
    if (ms) noteTimer = window.setTimeout(() => setMsg(baseMsg()), ms);
  };
  let stuckNow = false;
  const refresh = (): void => {
    q('.left').textContent = String(ps.length);
    q('.eaten-n').textContent = String(moves.length);
    undoBtn.disabled = (undoStack.length === 0 && !stash) || cleared;
    undoBtn.classList.toggle('need', stuckNow && !cleared);
  };
  const persist = (): void => {
    if (cleared) return;
    if (moves.length === 0 && hintsUsed === 0) deps.store.dropSave(level.id);
    else deps.store.setProgress(level.id, { m: moves.map((m) => [m[0], m[1]]), h: hintsUsed });
  };

  /** 行き止まり（もう 1 匹に できない）を 調べて 知らせる */
  const checkStuck = (announce: boolean): void => {
    const was = stuckNow;
    stuckNow = ps.length > 1 && !ex.solvable(ps);
    if (stuckNow && (announce || !was)) {
      const none = movesOf(rows, cols, ps).length === 0;
      if (announce) sfx.stuck();
      setMsg(none ? 'もう取れる駒がないよ。「戻す」でもどろう' : 'このままでは 1 匹にできないよ。「戻す」でもどろう', true);
    } else if (!stuckNow && was) setMsg(baseMsg());
  };

  // ---- クリア ----
  const win = (): void => {
    cleared = true;
    clearHint();
    select(-1);
    window.clearTimeout(noteTimer);
    setMsg('');
    const s = deps.store.record(level.id, hintsUsed);
    refresh();
    board.classList.add('solved');
    root.classList.add('is-cleared');
    const last = ps[0]!;
    setMood(last, 'happy');
    els.get(last.id)?.classList.add('win');
    later(() => sfx.clear(), noMotion ? 0 : 400);
    if (!noMotion) {
      for (let i = 0; i < 14; i++) {
        const sp = document.createElement('i');
        sp.className = 'spark';
        sp.style.left = `${6 + Math.random() * 88}%`;
        sp.style.top = `${6 + Math.random() * 88}%`;
        sp.style.animationDelay = `${0.35 + Math.random() * 0.5}s`;
        sp.textContent = '✦';
        stage.appendChild(sp);
      }
    }
    srEl.textContent = '全部ぱくぱく！最後の 1 匹になったよ';
    overlayTimer = window.setTimeout(() => {
      if (disposed) return;
      q('.message-stars').innerHTML = stars(s);
      q('.message-sub').textContent = hintsUsed ? `ヒント ${hintsUsed} 回` : 'ヒントなし';
      q('.game-message').hidden = false;
    }, noMotion ? 300 : 1200);
  };

  // ---- 1 手 ----
  const snap = (): Snap => ({ ps: ps.map((p) => ({ ...p })), moves: moves.map((m) => [m[0], m[1]] as [number, number]) });
  const capture = (mv: [number, number]): void => {
    const mover = ps[mv[0]]!;
    const prey = ps[mv[1]]!;
    undoStack.push(snap());
    if (undoStack.length > 300) undoStack.shift();
    stash = null;
    moves.push([mover.pos, prey.pos]);
    sfx.chomp(moves.length - 1);
    clearHint();
    select(-1);
    const moverEl = els.get(mover.id)!;
    const preyEl = els.get(prey.id)!;
    gPc.appendChild(moverEl);
    ps = applyMove(ps, mv);
    els.delete(prey.id);
    preyEl.classList.add('eaten');
    later(() => preyEl.remove(), noMotion ? 0 : 420);
    if (noMotion) preyEl.remove();
    setMood(mover, 'open');
    putAt(moverEl, prey.pos);
    later(() => {
      const cur = ps.find((p) => p.id === mover.id);
      if (cur && !cleared) setMood(cur, 'normal');
    }, noMotion ? 0 : 480);
    // ぱく の しるし
    if (!noMotion) {
      const fx = mk('text', { x: cx(prey.pos), y: cy(prey.pos) - t * 0.2, 'text-anchor': 'middle', 'font-size': Math.max(14, t * 0.34), 'font-weight': 800, fill: '#e0526a', stroke: '#fff', 'stroke-width': 4, 'paint-order': 'stroke', 'font-family': 'system-ui,sans-serif', class: 'chomp-fx' }, gFx);
      fx.textContent = 'ぱく！';
      later(() => fx.remove(), 700);
    }
    srEl.textContent = `${PNAME[mover.t]}が ${PNAME[prey.t]}を取った。残り ${ps.length} 匹`;
    persist();
    if (ps.length === 1) win();
    else checkStuck(true);
    refresh();
  };

  /** 取れない駒を タップしたときの 合図。小さく 揺れる + 「×」の 印（動きを 切っていても・色が 見えなくても 分かる） */
  const flash = (id: number): void => {
    const el = els.get(id);
    const p = ps.find((q) => q.id === id);
    if (!el || !p) return;
    if (!noMotion) {
      el.classList.remove('shake');
      void el.getBoundingClientRect();
      el.classList.add('shake');
      later(() => el.classList.remove('shake'), 400);
    }
    const fs = Math.max(14, t * 0.34);
    const x = mk('text', { x: px(p.pos) + t - fs * 0.45, y: py(p.pos) + fs * 0.95, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 800, fill: '#7a6a62', stroke: '#fff', 'stroke-width': 4, 'paint-order': 'stroke', 'font-family': 'system-ui,sans-serif', class: 'miss-fx' }, gFx);
    x.textContent = '×';
    later(() => x.remove(), 700);
  };

  let lastCapture = { cell: -1, at: 0 };
  const tapCell = (cell: number): void => {
    if (cleared) return;
    // 取った直後の 同じ マスへの 連打（ダブルタップ）は 無視する。取った駒を そのまま 選び直してしまうのを 防ぐ
    if (cell === lastCapture.cell && performance.now() - lastCapture.at < 160) return;
    if (curHint) clearHint();
    const idx = ps.findIndex((p) => p.pos === cell);
    const sel = ps.findIndex((p) => p.id === selected);
    if (idx >= 0 && sel >= 0 && idx !== sel && targetsOf(ps[sel]!).includes(cell)) {
      lastCapture = { cell, at: performance.now() };
      capture([sel, idx]);
      return;
    }
    if (idx < 0) {
      if (sel >= 0) {
        select(-1);
        sfx.drop();
      }
      return;
    }
    const p = ps[idx]!;
    if (p.id === selected) {
      select(-1);
      sfx.drop();
      return;
    }
    if (targetsOf(p).length === 0) {
      // 選んでいる駒が あるなら 選びなおしは しない（となりの 駒の 誤タップで 選択が 消えない）
      sfx.miss();
      flash(p.id);
      if (!stuckNow) setMsg(`この ${PNAME[p.t]}はいま取れる相手がいないよ`, true, 2200);
      return;
    }
    if (!stuckNow && msgEl.classList.contains('note')) setMsg(baseMsg());
    select(p.id);
    sfx.pick();
  };

  // ---- ポインタ（タップだけ。7〜10px 動いたら 取り消し）----
  let down: { id: number; x: number; y: number; cell: number; moved: boolean } | null = null;
  const cellAt = (ev: PointerEvent): number => {
    const r = board.getBoundingClientRect();
    const x = ev.clientX - r.left;
    const y = ev.clientY - r.top;
    if (x < 0 || y < 0 || x >= cols * t || y >= rows * t) return -1;
    return Math.floor(y / t) * cols + Math.floor(x / t);
  };
  const onDown = (ev: PointerEvent): void => {
    if (cleared || down || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const cell = cellAt(ev);
    if (cell < 0) return;
    ev.preventDefault();
    down = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, cell, moved: false };
  };
  const onMove = (ev: PointerEvent): void => {
    if (down && ev.pointerId === down.id && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > TAP_PX) down.moved = true;
  };
  const onUp = (ev: PointerEvent): void => {
    const d = down;
    if (!d || ev.pointerId !== d.id) return;
    down = null;
    if (d.moved) return;
    if (cellAt(ev) !== d.cell) return;
    tapCell(d.cell);
  };
  const onCancel = (ev: PointerEvent): void => {
    if (down && ev.pointerId === down.id) down = null;
  };

  const restoreSnap = (s: Snap): void => {
    ps = s.ps.map((p) => ({ ...p }));
    moves = s.moves.map((m) => [m[0], m[1]] as [number, number]);
  };
  const undo = (): void => {
    if (cleared) return;
    clearHint();
    select(-1);
    if (undoStack.length) restoreSnap(undoStack.pop()!);
    else if (stash) {
      restoreSnap(stash.cur);
      undoStack = stash.undo;
      stash = null;
    } else return;
    sfx.back();
    syncPieces(true);
    for (const p of ps) if ((moodOf.get(p.id) ?? 'normal') !== 'normal') setMood(p, 'normal');
    stuckNow = false;
    checkStuck(false);
    if (!stuckNow) setMsg(baseMsg());
    refresh();
    persist();
  };
  const retry = (): void => {
    if (cleared) return;
    clearHint();
    select(-1);
    if (moves.length === 0) return;
    stash = { cur: snap(), undo: undoStack };
    undoStack = [];
    ps = initial.map((p) => ({ ...p }));
    moves = [];
    sfx.back();
    syncPieces(true);
    for (const p of ps) if ((moodOf.get(p.id) ?? 'normal') !== 'normal') setMood(p, 'normal');
    stuckNow = false;
    setMsg(baseMsg());
    refresh();
    persist();
  };
  const doHint = (): void => {
    if (cleared) return;
    clearHint();
    select(-1);
    const h = hintFor(rows, cols, ps, ex, level.sol);
    if (h.kind === 'done') return;
    if (h.kind === 'stuck') {
      sfx.hint();
      setMsg(h.text, true);
      undoBtn.classList.add('need');
      return;
    }
    sfx.hint();
    hintsUsed++;
    curHint = h;
    drawHint();
    setMsg(`${h.name} ― ${h.text}`, true);
    persist();
    hintTimer = window.setTimeout(() => {
      clearHint();
      setMsg(baseMsg());
    }, 9000);
  };

  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement;
    if (el.closest('.back-btn')) deps.go({ screen: 'select' });
    else if (el.closest('.help-btn')) openHelpSheet();
    else if (el.closest('.settings-btn')) openSettingsSheet();
    else if (el.closest('.undo-btn')) undo();
    else if (el.closest('.retry-btn')) retry();
    else if (el.closest('.hint-btn')) doHint();
    else if (el.closest('.next-btn') && next) deps.go({ screen: 'play', levelId: next });
    else if (el.closest('.again-btn')) deps.go({ screen: 'play', levelId: level.id });
    else if (el.closest('.select-btn')) deps.go({ screen: 'select' });
  };
  const noCtx = (ev: Event): void => ev.preventDefault();
  root.addEventListener('click', onClick);
  board.addEventListener('pointerdown', onDown);
  board.addEventListener('pointermove', onMove);
  board.addEventListener('pointerup', onUp);
  board.addEventListener('pointercancel', onCancel);
  board.addEventListener('contextmenu', noCtx);
  document.addEventListener('gesturestart', noCtx);
  const ro = new ResizeObserver(() => layout());
  ro.observe(wrap);
  window.addEventListener('orientationchange', layout);

  // ---- 開始（途中保存があれば 手を 順に 打ち直す。合わない手が あれば そこで やめる）----
  const saved = deps.store.progress(level.id);
  if (saved) {
    let cur = ps;
    const done: [number, number][] = [];
    for (const [a, b] of saved.m) {
      const i = cur.findIndex((p) => p.pos === a);
      const j = cur.findIndex((p) => p.pos === b);
      if (i < 0 || j < 0 || i === j || !targetsOf2(cur, i).includes(b)) break;
      undoStack.push({ ps: cur.map((p) => ({ ...p })), moves: done.map((m) => [m[0], m[1]] as [number, number]) });
      cur = applyMove(cur, [i, j]);
      done.push([a, b]);
    }
    if (cur.length > 1) {
      ps = cur;
      moves = done;
      hintsUsed = saved.h;
    } else undoStack = [];
  }
  function targetsOf2(list: Pc[], i: number): number[] {
    const p = list[i]!;
    return attacks(p.t, rows, cols, p.pos, (s) => list.some((o) => o.pos === s));
  }
  layout();
  checkStuck(false);
  refresh();
  if (!stuckNow) setMsg(baseMsg());

  return () => {
    disposed = true;
    window.clearTimeout(hintTimer);
    window.clearTimeout(noteTimer);
    window.clearTimeout(overlayTimer);
    for (const id of timers) window.clearTimeout(id);
    ro.disconnect();
    window.removeEventListener('orientationchange', layout);
    document.removeEventListener('gesturestart', noCtx);
    root.removeEventListener('click', onClick);
  };
}
