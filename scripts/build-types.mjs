// tsc が出力した宣言(.types-tmp/table.d.ts)から @types/table.d.ts を生成する
import { readFileSync, writeFileSync, rmSync } from 'node:fs';

const header = `// Type definitions for Table class
// このファイルは src/table.ts から自動生成される(pnpm run build:types)。直接編集しない。

/**
 * インターフェース定義
 */
type iHeader = string;

interface iHash {
  [key: string]: string;
}

interface iRow {
  head: iHeader[];
  hash: iHash;
  row: number;
}

`;
const footer = `
declare const table_lib: {
  buildTable: typeof buildTable;
};
`;

const generated = readFileSync('.types-tmp/table.d.ts', 'utf-8')
  .replace(/^\/\*\* gas_table_lib v[^\n]*\n/, '')
  .replace(/^declare function buildTable/m, 'declare function buildTable');
writeFileSync('@types/table.d.ts', header + generated.trimEnd() + '\n' + footer);
rmSync('.types-tmp', { recursive: true, force: true });
