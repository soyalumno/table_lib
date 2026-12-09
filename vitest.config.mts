import { defineConfig } from 'vitest/config';
import path from 'path';
import type { Plugin } from 'vite';

/**
 * GASソースファイルにexportを自動付与するViteプラグイン
 * ソースファイル自体は変更せず、Vitest読み込み時のみexportを追加する
 */
function gasAutoExport(): Plugin {
  return {
    name: 'gas-auto-export',
    transform(code, id) {
      if (!id.includes('/src/') || !id.endsWith('.ts')) return;
      return code
        .replace(/^(function )/gm, 'export $1')
        .replace(/^(class )/gm, 'export $1')
        .replace(/^(const )/gm, 'export $1');
    },
  };
}

export default defineConfig({
  plugins: [gasAutoExport()],
  test: {
    include: ['tests/**/*.test.ts'],
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/table.ts'],
      reporter: ['text'],
      thresholds: { lines: 92, branches: 82 },
    },
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
});
