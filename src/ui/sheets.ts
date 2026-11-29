// 遊びかた・設定・開発者メニュー。素の DOM で、開くときに作って body に足し、閉じるときに外す。
import { PMOVE, PNAME, PTYPES, type PT } from '../logic.ts';
import { moveDiagram } from './art.ts';
import { isOn, setOn } from './sfx.ts';
import type { Progress } from './storage.ts';

function openSheet(body: string, wire?: (root: HTMLElement, close: () => void) => void): void {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `<div class="sheet">${body}</div>`;
  document.body.appendChild(overlay);
  const close = (): void => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t === overlay || t.closest('.sheet-close')) close();
  });
  wire?.(overlay, close);
}

export function openHelpSheet(): void {
  const cell = (t: PT): string =>
    `<div class="mv-cell">${moveDiagram(t)}<span class="mv-name">${PNAME[t]}</span><span class="mv-how">${PMOVE[t]}</span></div>`;
  openSheet(
    `<h2 class="sheet-title">遊びかた</h2>
     <ul class="help-list">
       <li>どうぶつの 駒を、<b>ほかの 駒を 取る 動き</b>だけで 1 匹ずつ ぱくぱく食べて、<b>最後の 1 匹</b>にする。</li>
       <li>毎回 かならず どれかを 取る。<b>自分の 駒を タップ</b> → 取れる 相手が 光る → <b>相手を タップ</b>で 取る。</li>
       <li>取った 駒は きえ、食べた 駒が その 場所に すわる。もういちど 同じ駒を タップすると 解除。</li>
       <li>取れる 駒が なくなって 2 匹以上 のこると 行き止まり。「もどす」が 光るよ。</li>
       <li>動きは チェスと 同じ。右下の しるしでも 見分けられる。</li>
     </ul>
     <div class="mv-grid">${PTYPES.map(cell).join('')}</div>
     <p class="mv-note">● は 取れる マス。くま・うさぎ・ねこは 間に 駒が あると 通れない。ひよこは 画面の 上へだけ。</p>
     <button class="sheet-btn sheet-close" type="button">とじる</button>`,
  );
}

export function openSettingsSheet(): void {
  openSheet(
    `<h2 class="sheet-title">設定</h2>
     <div class="sheet-row static">
       <span>効果音</span>
       <button class="switch mute-toggle" type="button" role="switch" aria-checked="${isOn()}" aria-label="効果音の入切"></button>
     </div>
     <button class="sheet-btn sheet-close" type="button">とじる</button>`,
    (root) => {
      const t = root.querySelector<HTMLButtonElement>('.mute-toggle')!;
      t.addEventListener('click', () => {
        const next = !isOn();
        setOn(next);
        t.setAttribute('aria-checked', String(next));
      });
    },
  );
}

export function openDevSheet(store: Progress, refresh: () => void): void {
  openSheet(
    `<h2 class="sheet-title">テストツール</h2>
     <p class="dev-note">本番では使わない、動作確認用のボタンです。</p>
     <button class="sheet-row unlock-all" type="button">全ステージ開放</button>
     <button class="sheet-row danger clear-all" type="button">きろくを ぜんぶ けす</button>
     <p class="dev-status"></p>
     <button class="sheet-link sheet-close" type="button">とじる</button>`,
    (root) => {
      const status = root.querySelector<HTMLElement>('.dev-status')!;
      root.querySelector('.unlock-all')!.addEventListener('click', () => {
        store.unlockAll();
        status.textContent = '全ステージを開放しました。';
        refresh();
      });
      root.querySelector('.clear-all')!.addEventListener('click', () => {
        if (!window.confirm('きろくを ぜんぶ けしますか？')) return;
        store.clear();
        status.textContent = 'きろくを消しました。';
        refresh();
      });
    },
  );
}
