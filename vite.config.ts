import { defineConfig } from 'vite';

// GitHub Pages のプロジェクトページは /pakupaku-nyan/ 配下。本番ビルドだけベースパスを付ける。
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/pakupaku-nyan/' : '/',
}));
