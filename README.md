# スプレッドシートRead / Writeライブラリ

GASからスプレッドシートの読み書きをORM風に実行するためのライブラリです

## ✅特長

任意のスプレッドシートの範囲を`Table`オブジェクトとして扱うことで  
スプレッドシートのデータを直感的に操作可能とします.

> **Note**
> - Tableの初期化はデータ範囲を指定するだけでOK
> - アクセスをオブジェクト経由で行うため,行番号・列番号の指定が不要
> - 主キーを持つことで、データの検索操作に対応

## 🎥デモ

https://user-images.githubusercontent.com/33917383/236586101-5f837378-581f-4e76-acc8-4b2dc8941e00.mp4


## 📄使い方

### ライブラリの追加方法

スクリプトID : `1oTkQ04P5WysPyhfrFVf2KFynF9hH696BI1pqAnbNyDyZb82KvbJNU3ER`

ライブラリを追加する際に、上記のスクリプトIDを指定してください  
`table_lib`という名前でアクセスが可能です

![screenshot-2023-05-06-192611](https://user-images.githubusercontent.com/33917383/236618671-d457a9cd-4d78-42eb-bdd2-02d0d1f6ab67.png)

### 📌バージョン対応

利用側は `clasp` のライブラリバージョン番号（整数）でpinして参照しています。`npx clasp versions` で確認できるデプロイ済みバージョンと、リポジトリ側の変更内容の対応です。

| デプロイ版(clasp version) | 対応コミット | 主な変更点 |
|---|---|---|
| 16（最新） | tag `v16`（0.15.2） | 主キー重複の警告を、読み込み1回につき1行（件数＋例3件）にまとめた |
| 15 | tag `v15`（0.15.1） | save行ずれ修正・postWrite統一・retry判定・append書き込み位置修正（5f25f01）。GAS内検証 `doTest_` を同梱 |
| 14 | `ad48bd5` | applyDirtyRecords追加（updateRecordsのnoloading時メモリマージ） |
| 1〜13 | 対応不明（今後deploy時に記入） | clasp versions側に説明文が無く特定不可 |

- clasp version 16 は、`clasp pull --versionNumber 16` の `src/table.js` と tag `v16` の `dist/src/table.js` がmd5一致（2026-11-13確認）
- clasp version 14 は、`clasp pull --versionNumber 14` の実コードとコミット `ad48bd5` の `src` をビルドした結果がmd5一致（2026-09-21確認）
- `package.json` の `version` フィールドはこれより後のコミット `50de79f`（0.14.0）で導入されたため、デプロイ版14を厳密な`package.json`バージョン番号に対応させることはできません。現在の`package.json`は`0.16.0`（本ドキュメント更新時点。未デプロイ。デプロイ版16は`0.15.2`）です
- **運用注記**: 今後ライブラリを新規デプロイした際は、この表へ「デプロイ版番号 = package.jsonバージョン（コミットハッシュ）: 変更概要」の形式で1行追記してください

### Tableインスタンスの生成

テーブル範囲、主キーを指定してTableインスタンスを生成可能です
- テーブル範囲 : 1行目にカラム名、2行目以降にデータが格納されているシートの範囲

```javascript
// テーブル範囲・主キーを指定してTableクラスを生成
const tbl = table_lib.buildTable('main!A1:ZZ', 'ID');
```

### シートの初期化

必要であれば, `resetTable`でテーブルを初期化してください  
テーブル範囲を全てクリアして、値をスプレッドシートにセットします

```javascript
// テーブルを全てクリアして、新規データベースをセット
// - 既存データがあるならセット不要
tbl.resetTable([{ ID: '101', foo: 'test' }, { ID: '102', foo: 'test2' }])
```

### プロパティへのアクセス

テーブルのカラム名、各データへのアクセスをオブジェクトのプロパティとして提供します

- `Table.sheet` : テーブル範囲の属するシート名
- `Table.head_row` : カラム行番号
- `Table.head_col` : 先頭列名(ex. A,B,C...)
- `Table.head` : テーブル範囲の1行目をカラム名の配列として保持
- `Table.hashes` : テーブル範囲の2行目以降をカラム名をキーとしたオブジェクト配列として保持
- `Table.records` : テーブル範囲の2行目以降を`TRow`の配列として保持
    - `TRow` : 行オブジェクト.行番号の取得やオブジェクトを配列化するメソッドを備える.メソッドの振る舞いは`Table`クラスのコンストラクタで上書き可能

```javascript
console.log(tbl.head); // -> [ 'ID', 'foo' ]
console.log(tbl.hashes);// -> [ { ID: '101', foo: 'test' }, { ID: '102', foo: 'test2' } ]
var record = tbl.findRecord({ ID: '101' });
console.log(record.row); // -> 2
console.log(record.head); // -> [ 'ID', 'foo' ]
console.log(record.hash); // -> { ID: '101', foo: 'test' }
console.log(record.toValues()); // -> [ '101', 'test' ]
```

### データの検索

`Table.findRecord`メソッドで、ハッシュや行番号を指定してデータを検索可能です

```javascript
// IDを指定して検索
console.log(tbl.findRecord({ ID: '101' }));
// 行番号を指定して検索
console.log(tbl.findRecord(10));
```

### データの更新

`Table.updateRecords`で上書き、`Table.appendRecords`で末尾への追記が可能です

```javascript
// データを指定して更新
const record = tbl.findRecord({ ID: '102' });
if (record) {
  record.hash.foo = 'updated'
  tbl.updateRecords([record]);
}

// 末尾にデータを追記
tbl.appendRecords([{ ID: '1004', foo: 'appended' }]);
```

## サンプルコード

[src/sample.ts](https://github.com/soyalumno/table_lib/blob/main/src/sample.ts)


# Reference

`Table`クラスは、Google Spreadsheetのテーブル範囲を読み書きするための抽象クラスです。ヘッダー行をキーとしてデータを取得・操作できます。

## 基本情報

このクラスは型パラメータを3つ受け取ります：
- `THeader` - ヘッダー行の型（`iHeader`を継承）
- `TRow` - 行データの型（`iRow`を継承）
- `THash` - ハッシュデータの型（`iHash`を継承）

## コンストラクタ

```typescript
constructor(
  range: string,              // テーブル範囲（例: 'シート1!A1:Z100'）
  primary_key = '',           // 主キーのカラム名
  options = {
    ssId?: string,            // スプレッドシートID（省略時は現在アクティブなスプレッドシート）
    noloading?: boolean,      // true時、コンストラクタでデータ読み込みを行わない
    offset?: number,          // ヘッダー行と最初のデータ行の間のオフセット行数
    chunkRows?: number        // 指定した行数ずつ分割して読み込む(省略時は1回で読み、413のときだけ自動で分割)
  }
)
```

## プロパティ

| プロパティ名 | 型 | 説明 |
|------------|-----|------|
| `head_row` | `number` | 見出し行の行番号 |
| `tail_row` | `number` | 最終行の行番号 |
| `head_col` | `string` | テーブルの先頭列（例: 'A'） |
| `tail_col` | `string` | テーブルの最終列（例: 'Z'） |
| `sheet` | `string` | シート名 |
| `range` | `string` | テーブル範囲（例: 'シート1!A1:Z100'） |
| `offset` | `number` | ヘッダー行と最初のデータ行の間のオフセット行数 |
| `chunkRows` | `number \| undefined` | 分割読み込みの行数（未指定なら1回で読み、応答が大きすぎるときだけ自動で分割） |
| `primary_key` | `string` | 主キーのカラム名 |
| `ss` | `GoogleAppsScript.Spreadsheet.Spreadsheet` | スプレッドシートオブジェクト |
| `ssId` | `string` | スプレッドシートID |
| `head` | `THeader[]` | ヘッダー行の配列 |
| `records` | `TRow[]` | データ行オブジェクトの配列 |
| `hashes` | `THash[]` | データハッシュの配列 |
| `valueRenderOption` | `'FORMATTED_VALUE' \| 'UNFORMATTED_VALUE' \| 'FORMULA'` | 値取得時のレンダリングオプション |

## メソッド

### テーブル作成・操作

#### `create(head: THeader[])`
ヘッダー行を作成し、既存データをクリアします。

#### `migration(head: THeader[])`
ヘッダー行を変更します。既存のヘッダーと同じ場合は何もしません。

#### `resetTable(records: THash[] | TRow[], options = { postWrite?: 'reload' | 'sync' | 'skip', noloading?: boolean })`
指定したデータでテーブルを再作成します。既存データは削除されます。
- `options.postWrite`: 書き込み後のメモリ更新方式
    - `'reload'`（デフォルト）: `getExistRecords()`でシート全行を再読込します
    - `'sync'`: 入力レコードから`records`、`hashes`、内部インデックスを再構築します
    - `'skip'`: 何もしません（メモリはstaleのまま）
- `options.noloading`: 非推奨。`true`は`postWrite: 'skip'`として扱います。両方指定した場合は`postWrite`が優先されます

#### `updateRecords(records: THash[] | TRow[], rows?: number[], options = { postWrite?: 'reload' | 'sync' | 'skip', noloading?: boolean })`
指定したデータでシートを上書きします。一致するデータが無ければ末尾に追加します。
- `rows`: 書き込み先の行番号を指定できます
- `options.postWrite`: 書き込み後のメモリ更新方式
    - `'reload'`（デフォルト）: `getExistRecords()`でシート全行を再読込します
    - `'sync'`: 書き込んだ内容だけをメモリ上のレコードにマージします（APIコール0回）。内部インデックス（recordMap）が空の場合は`'reload'`にフォールバックします。数式セルの計算結果はメモリに反映されない点に注意してください
    - `'skip'`: 何もしません（メモリはstaleのまま）
- `options.noloading`: 非推奨。`true`は`postWrite: 'sync'`として扱います。両方指定した場合は`postWrite`が優先されます

##### 部分ハッシュによる特定列だけの更新

hashに含まれない列は`undefined`として送信され、Sheets APIは該当セルを既存値のまま保持します（上書きされません）。特定の列だけを更新したい場合は、`{列: 値}`の最小ハッシュと`rows`（書き込み先の行番号）を渡します。
なお、値に文字列`'NaN'`を渡した場合も`undefined`に変換されるため、そのセルは既存値のまま保持されます。

```javascript
// 3行目の「note」列だけを更新（ID・name等の他列は既存値を保持）
tbl.updateRecords([{ note: '更新メモ' }], [3]);
```

#### `save()`
`records`の内容をシートに反映します。

#### `appendRecords(records: THash[] | TRow[], options = { postWrite?: 'reload' | 'sync' | 'skip', noloading?: boolean })`
指定したデータをテーブルの末尾に追記します。
- `options.postWrite`: `'reload'`（デフォルト）は全行再読込、`'sync'`は書き込んだ行をメモリへ追加、`'skip'`はメモリを更新しません
- `options.noloading`: 非推奨。`true`は`postWrite: 'skip'`として扱います。両方指定した場合は`postWrite`が優先されます
- `noloading: true`で作って一度も読み込んでいないテーブルでは、見出し行と主キー列だけを読んで追記位置を決めます（テーブル全体は読み込みません）

##### 大きなテーブルへの追記（読み込みなし）
全行を読み込むと`response too large`になる大きなテーブルでも、`noloading`で作れば見出しと主キー列だけで追記できます。

```javascript
table_lib.buildTable('sheet!A1:ZZ', 'id', { noloading: true })
  .appendRecords(records, { postWrite: 'skip' });
```

- `postWrite`は`'skip'`か`'sync'`を指定してください。既定の`'reload'`は追記のあとに全行を再読込します
- 読み込みなしの追記は、呼び出しのたびに主キー列を読み直して位置を決めます（`'skip'`で続けて追記しても位置はずれません）
- 主キー列が空の行は「データなし」として扱います。主キーが見出しに無いときは例外になります

#### `deleteRecords(records: THash[] | TRow[], options = { postWrite?: 'reload' | 'sync' | 'skip', noloading?: boolean })`
指定したレコードを削除します（行を空白にします）。
- `options.postWrite`: `'reload'`（デフォルト）は全行再読込、`'sync'`は該当レコードをメモリから削除、`'skip'`はメモリを更新しません
- `options.noloading`: 非推奨。`true`は`postWrite: 'skip'`として扱います。両方指定した場合は`postWrite`が優先されます

#### `deleteRecordsFromRow(rows: number[], options = { postWrite?: 'reload' | 'sync' | 'skip', noloading?: boolean })`
指定した行番号のレコードを削除します。
- `options.postWrite`: `'reload'`（デフォルト）は全行再読込、`'sync'`は該当行のレコードをメモリから削除、`'skip'`はメモリを更新しません
- `options.noloading`: 非推奨。`true`は`postWrite: 'skip'`として扱います。両方指定した場合は`postWrite`が優先されます

#### `sortRecords(column: THeader, ascending = true)`
指定した列でデータを並び替えます。

#### `groupBy(cb: (hash: THash) => string, hashes?: THash[]): Map<string, THash[]>`
コールバック関数が返すキーでレコードをグルーピングします（`hashes`省略時は`this.hashes`が対象）。コールバックが空文字列を返したレコードは結果から除外されます。

### データ取得・検索

#### `getExistRecords(): TRow[]`
テーブル範囲のデータを読み込み、`records`、`hashes`、`head`を更新します。
- 既定は`batchGet`1回で読み込みます
- 行数の多いテーブルで`response too large`（413）になったときは、`console.warn`を1行出して50,000行ずつの分割読み込みに自動で切り替えます。それでも413なら行数を半分にして同じ行から読み直し、最小1,000行まで下げます
- コンストラクタの`chunkRows`を指定すると、最初から指定した行数ずつ分割して読み込みます（終端が`A1:ZZ`のように無いときは、シートの値のある最終行（`getLastRow()`）まで読みます）。`chunkRows`は正の整数で指定してください（それ以外はコンストラクタで例外になります）
- 分割しても、空行を含めた行番号（`record.row`）は1回で読んだときと同じになります

#### `findRecord(target: THash | TRow)`
主キーに一致するレコードを返します。

#### `findByKey(key: THeader, value: string)`
指定したキーと値に一致する最初のレコードを返します。

#### `lastRow(key = this.primary_key)`
データが存在する最終行の行番号を返します。

### ユーティリティ

#### `setValueRenderOption(option: 'FORMATTED_VALUE' | 'UNFORMATTED_VALUE' | 'FORMULA')`
値取得時のレンダリングオプションを設定します。
- `FORMATTED_VALUE`: セルの表示形式で値を取得（デフォルト）
- `UNFORMATTED_VALUE`: フォーマットを無視して値を取得
- `FORMULA`: セルの数式を取得

#### `toCol(key: THeader, nth = 0)`
見出し名を列名（例: 'A'）に変換します。
- `nth`: 同名の列が複数ある場合、何番目の列を取得するか
- 指定した見出しがテーブルに存在しない場合は例外を投げます（誤った列への書き込みによるデータ破損を防ぐため）

#### `toKey(col: string)`
列名（例: 'A'）を見出し名に変換します。

#### `resize(rows: number, columns: number)`
シートのグリッドサイズを変更します（縮小は不可）。

#### `colname2number(column_name: string)`
列名（例: 'AA'）を列番号（例: 27）に変換します。

#### `numeric2Colname(num: number)`
列番号（例: 27）を列名（例: 'AA'）に変換します。

#### `getValues(range: string): any[][]`
指定した範囲の値を二次元配列で取得します。

#### `getValue(range: string): any`
指定したセルの値を取得します。

#### `setValues(range: string, values: string[][])`
指定した範囲に値を設定します。

#### `setValue(range: string, value: any)`
指定したセルに値を設定します。

#### `retry<T>(callback: (...args: any[]) => T, options?): T`
指定した関数を実行し、エラーが発生した場合はリトライします。
- `options.maxRetries`: 最大リトライ回数（デフォルト: 3）
- `options.delay`: 初回リトライまでの遅延時間（ミリ秒、デフォルト: 500）
- `options.backoffFactor`: バックオフ係数（デフォルト: 1.5）
- `options.retryableErrors`: リトライ対象のエラークラス。明示時は従来どおり`instanceof`で判定します

`retryableErrors`を省略した場合は、エラーメッセージが一時エラーを示すパターン（`rate limit`、`quota`、`too many`、`backend error`、`internal error`、`unavailable`、`timed out`、`timeout`、`temporarily`、`failed while accessing`、`server error`。大文字小文字は区別しない）に一致するときだけリトライします。範囲文字列の誤りなど、一時的でないエラーは即座に再送出します。

## スタティックメソッド

#### `static isTRow<TRow extends iRow>(value: any): value is TRow`
与えられた値が`TRow`型かどうかを判定します（Type Guard）。

## ヘルパー関数

#### `buildTable<THeader extends iHeader, TRow extends iRow, THash extends iHash>(range: string, primary_key: string)`
`Table`クラスのインスタンスを作成します。

## 使用例

```typescript
// 顧客テーブルの定義
interface CustomerHeader extends iHeader {}
interface CustomerRow extends iRow {
  hash: CustomerHash;
}
interface CustomerHash extends iHash {
  id: string;
  name: string;
  email: string;
}

// テーブルのインスタンス化
const customerTable = new Table<CustomerHeader, CustomerRow, CustomerHash>('顧客!A1:D100', 'id');

// データの取得
const customers = customerTable.records;

// 新規データの追加
customerTable.appendRecords([{ id: '001', name: '山田太郎', email: 'yamada@example.com' }]);

// データの更新
const yamada = customerTable.findByKey('name', '山田太郎');
if (yamada) {
  yamada.hash.email = 'new-email@example.com';
  customerTable.save();
}
```
