# スプレッドシートRead / Writeライブラリ

GASからスプレッドシートの読み書きをORM風に実行するためのライブラリです

## 概要

任意のスプレッドシートの範囲を`Table`オブジェクトとして扱うことで、スプレッドシートのデータを直感的に操作できます。

- 範囲を指定するだけで`Table`を初期化できる（範囲の先頭行が見出し、その次の行からがデータ）
- 行・列を見出し名のオブジェクトで扱えるため、行番号・列番号の指定が不要
- 主キーを持つことで、データの検索に対応
- 更新・追記・削除のあとにメモリを更新する方法（`postWrite`）を選べる
- 行数の多いテーブルの読み込みが413（response too large）になったら、行を分割して読み直す

## 🎥デモ

https://user-images.githubusercontent.com/33917383/236586101-5f837378-581f-4e76-acc8-4b2dc8941e00.mp4

## 導入

### ライブラリの追加方法

スクリプトID : `1oTkQ04P5WysPyhfrFVf2KFynF9hH696BI1pqAnbNyDyZb82KvbJNU3ER`

ライブラリを追加する際に、上記のスクリプトIDを指定してください。
識別子は`table_lib`です（`table_lib.buildTable(...)` でアクセスします）。

![screenshot-2023-05-06-192611](https://user-images.githubusercontent.com/33917383/236618671-d457a9cd-4d78-42eb-bdd2-02d0d1f6ab67.png)

### 版の選び方

ライブラリの版は、`clasp` のライブラリバージョン番号（整数）で指定します。

- 版ごとの変更内容は、本リポジトリの [Releases](https://github.com/soyalumno/table_lib/releases)（タグ `v<clasp version>`）と `CHANGELOG.md` で確認できます
- 版番号と変更内容の対応は、下の「版の対応表」も参照してください
- 「HEAD」（開発版）は固定されないため、本番では版番号を指定してください

### 型定義

TypeScriptで使う場合は、[`@types/table.d.ts`](@types/table.d.ts) を利用側プロジェクトの型定義ディレクトリにコピーしてください。`Table` クラスと、`iHeader` / `iHash` / `iRow` などの型が入っています。

利用側でテーブルごとの型（見出し・ハッシュ・行）を定義して、`buildTable` の型パラメータに渡します。

## クイックスタート

```typescript
// テーブルごとの型を定義（利用側プロジェクト）
type Header = 'ID' | 'name' | 'foo';
type Hash = Record<Header, string>;
type Row = { head: Header[]; hash: Hash; row: number };

// テーブル範囲・主キーを指定して生成
// - テーブル範囲: 1行目にカラム名、2行目以降にデータが格納されているシートの範囲
const tbl = table_lib.buildTable<Header, Row, Hash>('main!A1:ZZ', 'ID');
```

JavaScriptで使う場合は、型パラメータを外してそのまま呼び出せます。

```javascript
const tbl = table_lib.buildTable('main!A1:ZZ', 'ID');
```

### 読み取り

```javascript
console.log(tbl.head);   // -> [ 'ID', 'name', 'foo' ]
console.log(tbl.hashes); // -> [ { ID: '101', name: 'a', foo: 'test' }, ... ]

const record = tbl.records[0];
console.log(record.row);  // -> 2（シートの行番号。1始まり）
console.log(record.head); // -> [ 'ID', 'name', 'foo' ]
console.log(record.hash); // -> { ID: '101', name: 'a', foo: 'test' }
```

- `record.hash` の値は、シートの表示値の文字列です（空セルは`''`）
- 数式そのもの（`FORMULA`）や書式を外した値（`UNFORMATTED_VALUE`）を取得したいときは`setValueRenderOption`を使います。どちらの場合も`record.hash`の値は文字列になります

### 検索

```javascript
// 主キーの値で検索（見つからなければ undefined）
tbl.findRecord('101');
// ハッシュで検索（主キーの値で一致を見る）
tbl.findRecord({ ID: '101' });

// 主キー以外の列で検索（最初に一致した1件）
tbl.findByKey('name', 'a');
```

### 更新

```javascript
// 取得したレコードを書き換えて更新
const record = tbl.findRecord('102');
if (record) {
  record.hash.foo = 'updated';
  tbl.updateRecords([record]);
}

// 特定の列だけ更新（3行目の note 列のみ。他の列は既存値のまま）
tbl.updateRecords([{ note: '更新メモ' }], [3]);
```

### 追記

```javascript
tbl.appendRecords([{ ID: '1004', foo: 'appended' }]);
```

### 初期化

`resetTable`は見出し行の次の行から下をすべてクリアして、渡した値をセットします（`offset`は無視します）。既存データがあるなら不要です。

```javascript
tbl.resetTable([{ ID: '101', foo: 'test' }, { ID: '102', foo: 'test2' }]);
```

サンプルコード: [src/sample.ts](https://github.com/soyalumno/table_lib/blob/main/src/sample.ts)

## 大きなテーブルの扱い

行数の多いテーブルを全列・全行で読むと、`response too large`（413）になることがあります。次の3つで扱えます。

1. **自動分割**: 何も指定しなくても、読み込みが413になったときは`console.warn`を1行出して、50,000行ずつの分割読み込みに自動で切り替えます。それでも413なら行数を半分にして同じ行から読み直し、最小1,000行まで下げます
2. **`chunkRows`**: 最初から指定した行数ずつ分割して読み込みます。`chunkRows`は正の整数で指定してください（それ以外はコンストラクタで例外になります）
   ```javascript
   const tbl = table_lib.buildTable('sheet!A1:ZZ', 'id', { chunkRows: 20000 });
   ```
   - 終端が`A1:ZZ`のように無いときは、シートの値のある最終行（`getLastRow()`）まで読みます
   - 分割しても、空行を含めた行番号（`record.row`）は1回で読んだときと同じになります
3. **読み込みなしの追記**: `noloading`で作ったテーブルは、全行を読まずに見出しと主キー列だけで追記位置を決めて追記できます
   ```javascript
   table_lib.buildTable('sheet!A1:ZZ', 'id', { noloading: true })
     .appendRecords(records, { postWrite: 'skip' });
   ```
   - `postWrite`は`'skip'`か`'sync'`を指定してください。既定の`'reload'`は追記のあとに全行を再読込します
   - 読み込みなしの追記は、呼び出しのたびに主キー列を読み直して位置を決めます（`'skip'`で続けて追記しても位置はずれません）
   - 主キー列が空の行は「データなし」として扱います。主キーが見出しに無いときは例外になります

## API リファレンス

`Table`クラスは、Google Spreadsheetのテーブル範囲を読み書きするためのクラスです。ヘッダー行をキーとしてデータを取得・操作できます。

型パラメータを3つ受け取ります。

- `THeader` - 見出しの型（`iHeader`を継承）
- `TRow` - 行データの型（`iRow`を継承。`{ head, hash, row }`）
- `THash` - ハッシュデータの型（`iHash`を継承）

### buildTable / コンストラクタ

利用側では`table_lib.buildTable`でインスタンスを作ります。

```typescript
function buildTable<THeader extends iHeader, TRow extends iRow, THash extends iHash>(
  range: string,        // テーブル範囲（例: 'シート1!A1:Z100'、'main!A1:ZZ'）
  primary_key?: string, // 主キーのカラム名（省略時は先頭の見出し）
  options?: {
    ssId?: string,      // スプレッドシートID（省略時は現在アクティブなスプレッドシート）
    noloading?: boolean,// true時、コンストラクタでデータ読み込みを行わない
    offset?: number,    // ヘッダー行と最初のデータ行の間のオフセット行数
    chunkRows?: number, // 指定した行数ずつ分割して読み込む（省略時は1回で読み、413のときだけ自動で分割）
  },
): Table<THeader, TRow, THash>
```

`new Table<...>(range, primary_key, options)`も同じ引数です。

- `range`は`シート名!開始セル:終了セル`の形式で、`:`を含める必要があります
- 主キーを省略（または空文字）にすると、読み込み時に先頭の見出しが主キーになります

### プロパティ

| プロパティ名 | 型 | 説明 |
|------------|-----|------|
| `head_row` | `number` | 見出し行の行番号 |
| `tail_row` | `number` | 最終行の行番号（範囲の終端に行番号が無いときは`NaN`） |
| `head_col` | `string` | テーブルの先頭列（例: 'A'） |
| `tail_col` | `string` | テーブルの最終列（例: 'Z'） |
| `sheet` | `string` | シート名 |
| `range` | `string` | テーブル範囲（例: 'シート1!A1:Z100'） |
| `offset` | `number` | ヘッダー行と最初のデータ行の間のオフセット行数 |
| `chunkRows` | `number \| undefined` | 分割読み込みの行数（未指定なら1回で読み、応答が大きすぎるときだけ自動で分割） |
| `primary_key` | `string` | 主キーのカラム名 |
| `ss` | `GoogleAppsScript.Spreadsheet.Spreadsheet` | スプレッドシートオブジェクト |
| `ssId` | `string` | スプレッドシートID |
| `head` | `THeader[]` | 見出し行の配列 |
| `records` | `TRow[]` | データ行オブジェクト（`{ head, hash, row }`）の配列 |
| `hashes` | `THash[]` | データハッシュの配列 |
| `toHashOption` | `{ useFirstColumn: boolean } \| undefined` | 同名の見出しが複数あるとき、先頭の列の値を使うか（既定`true`） |
| `valueRenderOption` | `'FORMATTED_VALUE' \| 'UNFORMATTED_VALUE' \| 'FORMULA'` | 値取得時のレンダリングオプション |

### postWrite オプション

`resetTable` / `updateRecords` / `appendRecords` / `deleteRecords` / `deleteRecordsFromRow`は、書き込み後のメモリ（`records` / `hashes`）の更新方式を`options.postWrite`で選べます。

| 値 | 動作 |
|---|---|
| `'reload'` | `getExistRecords()`でシート全行を再読込します（`updateRecords`・`appendRecords`・`deleteRecords`・`deleteRecordsFromRow`・`resetTable`の既定） |
| `'sync'` | 書き込んだ内容だけをメモリに反映し、再読込しません（`updateRecords`だけは、内部インデックスが空のとき再読込します）。メソッドごとの動作は下記 |
| `'skip'` | 何もしません（メモリはstaleのまま） |

- `options.noloading`は非推奨です。`true`のときは`updateRecords`では`'sync'`、それ以外のメソッドでは`'skip'`として扱います。両方指定した場合は`postWrite`が優先されます
- `'sync'`の動作: `resetTable`は入力レコードから再構築、`updateRecords`は書き込んだ内容をマージ、`appendRecords`は書き込んだ行を追加、`deleteRecords`系は該当レコードをメモリから削除します

### メソッド

#### テーブル作成・操作

##### `create(head: THeader[])`
データ行をクリアして、見出し行を書き込みます。

##### `migration(head: THeader[])`
見出し行を変更します。既存の見出しと同じ（列数・並びとも一致）場合は何もしません。

##### `resetTable(records: THash[] | TRow[], options?: { postWrite?, noloading? })`
見出し行の次の行から下をクリアして、指定したデータで再作成します。既存データは削除されます。`offset`を指定したテーブルでも、見出し行の次の行からクリア・書き込みします。

##### `updateRecords(records: THash[] | TRow[], rows?: number[], options?: { postWrite?, noloading? })`
指定したデータでシートを上書きします。`rows`を省略すると、主キーが一致する行を更新し、一致するデータが無ければ末尾に追加します（upsert）。

- `rows`: 書き込み先の行番号。`records`と件数が違うときは例外になります
- `'sync'`は内部インデックスが空のとき`'reload'`にフォールバックします。数式セルの計算結果はメモリに反映されない点に注意してください
- 戻り値: `{ dirty_rows, dirty_records }`。`dirty_records`は`postWrite`の処理後のメモリから、書き込んだ行番号で取り出したレコードです（`'skip'`では古い内容のまま、新しく追記した行は含まれないことがあります）

特定の列だけを更新するには、`{列: 値}`の最小ハッシュと`rows`を渡します。hashに含まれない列は`undefined`として送信され、Sheets APIは該当セルを既存値のまま保持します。値に文字列`'NaN'`を渡した場合も`undefined`に変換されるため、そのセルは既存値のまま保持されます。

```javascript
// 3行目の「note」列だけを更新（ID・name等の他列は既存値を保持）
tbl.updateRecords([{ note: '更新メモ' }], [3]);
```

##### `save()`
`records`の内容を、各レコードの行番号へ書き込みます（`updateRecords`を使います）。

##### `appendRecords(records: THash[] | TRow[], options?: { postWrite?, noloading? })`
指定したデータをテーブルの末尾に追記します。`noloading: true`で作って一度も読み込んでいないテーブルでは、見出し行と主キー列だけを読んで追記位置を決めます（「大きなテーブルの扱い」を参照）。

##### `deleteRecords(records: THash[] | TRow[], options?: { postWrite?, noloading? })`
指定したレコードを削除します（行を空白にします。行そのものは削除されません）。

##### `deleteRecordsFromRow(rows: number[], options?: { postWrite?, noloading? })`
指定した行番号のレコードを削除します（行を空白にします）。

##### `sortRecords(column: THeader, ascending = true)`
指定した列でデータを並び替えます（テーブル範囲にフィルタを作って並び替えます。見出しが存在しないときは例外）。

##### `groupBy(cb: (hash: THash) => string, hashes?: THash[]): Map<string, THash[]>`
コールバック関数が返すキーでレコードをグルーピングします（`hashes`省略時は`this.hashes`が対象）。コールバックが空文字列を返したレコードは結果から除外されます。

#### データ取得・検索

##### `getExistRecords(): TRow[]`
テーブル範囲のデータを読み込み、`records`、`hashes`、`head`を更新します。

- 既定は`batchGet`1回で読み込みます。413のときの自動分割と`chunkRows`は「大きなテーブルの扱い」を参照してください
- 主キーが重複しているときは、読み込み1回につき`console.warn`を1行（件数＋例3件）出します。`findRecord`は最後の行を返します

##### `findRecord(target: THash | TRow | string)`
主キーに一致するレコードを返します。`target`は主キーの値（文字列）、ハッシュ、または行オブジェクトで、ハッシュ・行オブジェクトのときは主キーの値で照合します。行番号での検索はできません。読み込み済みのレコードが無いときや、見つからないときは`undefined`です。

##### `findByKey(key: THeader, value: string)`
指定したキー（見出し）と値に一致する最初のレコードを返します。

##### `lastRow(key = this.primary_key)`
指定した列（既定は主キー）の値が空でない最後のレコードの行番号を返します。1件も無いときは見出し行の行番号です。

#### ユーティリティ

##### `setValueRenderOption(option)`
値取得時のレンダリングオプションを設定し、データを再読み込みします。

- `FORMATTED_VALUE`: セルの表示形式で値を取得（デフォルト）
- `UNFORMATTED_VALUE`: フォーマットを無視して値を取得
- `FORMULA`: セルの数式を取得

##### `toCol(key: THeader, nth = 0)`
見出し名を列名（例: 'A'）に変換します。

- `nth`: 同名の列が複数ある場合、何番目（0始まり）の列を取得するか
- 指定した見出しがテーブルに存在しない場合は例外を投げます（誤った列への書き込みによるデータ破損を防ぐため）

##### `toKey(col: string)`
列名（例: 'A'）を見出し名に変換します。

##### `resize(rows: number, columns: number)`
シートのグリッドサイズを変更します（縮小は不可）。

##### `colname2number(column_name: string)`
列名（例: 'AA'）を列番号（例: 27）に変換します。

##### `numeric2Colname(num: number)`
列番号（例: 27）を列名（例: 'AA'）に変換します。

##### `getValues(range: string)` / `getValue(range: string)`
テーブルのシート内の範囲（例: `'A1:C3'`）の値を取得します。`getValues`は二次元配列、`getValue`は単一セルの値を返します。

##### `setValues(range: string, values: CellValue[][])` / `setValue(range: string, value: CellValue)`
指定した範囲・セルに値を設定します。

##### `retry<T>(callback, options?): T`
指定した関数を実行し、エラーが発生した場合はリトライします。

- `options.maxRetries`: 最大試行回数（デフォルト: 3）
- `options.delay`: 初回リトライまでの遅延時間（ミリ秒、デフォルト: 500）
- `options.backoffFactor`: バックオフ係数（デフォルト: 1.5）
- `options.retryableErrors`: リトライ対象のエラークラス。明示時は`instanceof`で判定します

`retryableErrors`を省略した場合は、エラーメッセージが一時エラーを示すパターン（`rate limit`、`quota`、`too many`、`backend error`、`internal error`、`unavailable`、`timed out`、`timeout`、`temporarily`、`failed while accessing`、`server error`。大文字小文字は区別しない）に一致するときだけリトライします。範囲文字列の誤りなど、一時的でないエラーは即座に再送出します。

#### スタティックメソッド

##### `Table.isTRow<TRow extends iRow>(value: unknown): value is TRow`
与えられた値が行オブジェクト（`row`が数値のオブジェクト）かどうかを判定します（Type Guard）。

## 開発

```bash
pnpm install
pnpm run lint          # eslint（src/*.ts tests/*.ts）
pnpm test              # vitest（カバレッジ閾値込み）
pnpm run build         # tsc（dist/ を生成）
pnpm run build:types   # @types/table.d.ts を src/table.ts から生成
```

- `@types/table.d.ts`は`src/table.ts`から生成されるファイルです。手で直さず、`pnpm run build:types`で作り直してください（CIが、ビルドし直した結果とコミットの食い違いを検出します）
- GASの実機でしか確かめられない動作は、`src/test.ts`の`doTest_()`（GAS内検証）で確認します。版を出す前に`pnpm run release`から呼ぶ入口が`ciVerify()`で、NGがあれば例外を投げます
- `pnpm run push`は、lint → test → build を通してから`clasp push`します

## リリースと版

GitHub には Google の認証情報を置きません。GAS への push と clasp の版（clasp version）の作成は、手元で`pnpm run release`を実行して行います。

1. 版を上げる PR をマージする（`package.json`の`version`、`src/table.ts`冒頭のコメント、`CHANGELOG.md`の`## [<版>]`の節をそろえる）
2. `main`の`dist/`が最新の版から変わると、GitHub Actions（`.github/workflows/release.yml`）が「本番反映待ち」の issue を開きます
3. 手元の`main`で`pnpm run release`を実行します（`scripts/release.sh`）
   - 出してよい状態か（`main`・未コミットの変更なし・GitHub の`main`と同じ・`CHANGELOG.md`の節あり・未リリースの版）を確かめます
   - lint・test・build → `clasp push -f` → GAS 上の検証（`ciVerify`）→ clasp の版の作成 → タグ`v<clasp version>`を GitHub に送る
   - 途中で止まってやり直したときは、同じ版・同じコミットで作成済みの clasp の版を使い直します
4. タグが届くと、GitHub Actions が`CHANGELOG.md`の節を本文にして Release `v<clasp version> (<版>)` を作り、issue を閉じます

- README や CI だけの変更（`dist/`が変わらないもの）では issue は開かず、版も要りません
- `ciVerify`は、手元の clasp の「run」という名前のログイン（スコープはマニフェストの`oauthScopes`だけ）で呼びます。初回だけ、リポジトリの直下で次を実行して作ります（`--creds`は、ライブラリを紐付けた GCP プロジェクトの OAuth クライアント（デスクトップ）の JSON）
  ```bash
  clasp login -u run --use-project-scopes \
    --creds <OAuth クライアントの JSON>
  ```
- 版ごとの対応は、本リポジトリの [Releases](https://github.com/soyalumno/table_lib/releases) と`CHANGELOG.md`を見てください

## 版の対応表

利用側は `clasp` のライブラリバージョン番号（整数）でpinして参照しています。`npx clasp versions` で確認できるデプロイ済みバージョンと、リポジトリ側の変更内容の対応です。

| デプロイ版(clasp version) | 対応コミット | 主な変更点 |
|---|---|---|
| 16 | tag `v16`（0.15.2） | 主キー重複の警告を、読み込み1回につき1行（件数＋例3件）にまとめた |
| 15 | tag `v15`（0.15.1） | save行ずれ修正・postWrite統一・retry判定・append書き込み位置修正（5f25f01）。GAS内検証 `doTest_` を同梱 |
| 14 | `ad48bd5` | applyDirtyRecords追加（updateRecordsのnoloading時メモリマージ） |
| 1〜13 | 対応不明 | clasp versions側に説明文が無く特定不可 |

- clasp version 16 は、`clasp pull --versionNumber 16` の `src/table.js` と tag `v16` の `dist/src/table.js` がmd5一致（2026-11-13確認）
- clasp version 14 は、`clasp pull --versionNumber 14` の実コードとコミット `ad48bd5` の `src` をビルドした結果がmd5一致（2026-09-21確認）
- `package.json` の `version` フィールドはこれより後のコミット `50de79f`（0.14.0）で導入されたため、デプロイ版14を厳密な`package.json`バージョン番号に対応させることはできません
- clasp version 17 以降は Release（タグ `v<clasp version>`・タイトルに package.json の版）に記録されるため、この表には足しません
