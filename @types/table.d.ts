// Type definitions for Table class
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

/** 指定した範囲のテーブルを読み書きするための抽象クラス */
declare class Table<THeader extends iHeader, TRow extends iRow, THash extends iHash> {
    /** 見出し行番号 */
    head_row: number;
    /** 最終行番号 */
    tail_row: number;
    /** 先頭列 */
    head_col: string;
    /** 最終列 */
    tail_col: string;
    /** シート名 */
    sheet: string;
    /** テーブル範囲 */
    range: string;
    /** オフセット */
    offset: number;
    /** 分割読み込みの行数(指定時は常に分割して読む。省略時は1回で読み、応答が大きすぎる場合だけ自動で分割する) */
    chunkRows?: number;
    /** Hashの主キー */
    primary_key: string;
    private _ss?;
    /** スプレッドシートオブジェクト */
    get ss(): GoogleAppsScript.Spreadsheet.Spreadsheet;
    /** スプレッドシートID */
    ssId: string;
    /** 見出し */
    head: THeader[];
    /** データオブジェクト */
    records: TRow[];
    /** データ実体 */
    hashes: THash[];
    private recordMap;
    /** グリッドサイズのキャッシュ(resizeでのSpreadsheetApp読み取り回数を削減) */
    private _maxRows?;
    private _maxCols?;
    /** シートを1回でも読み込んだか(noloadingのまま追記するときの判定に使う) */
    private loaded;
    /** 変換オプション */
    toHashOption?: {
        useFirstColumn: boolean; /** 同名の列がある場合、先頭の列を優先 */
    };
    /** batchGetのレンダリングオプション */
    valueRenderOption: 'FORMATTED_VALUE' | 'UNFORMATTED_VALUE' | 'FORMULA';
    /** Type Guard */
    static isTRow<TRow extends iRow>(value: unknown): value is TRow;
    /**
     * Tableクラスコンストラクタ
     * @param range テーブル範囲文字列
     * @param primary_key 主キーのカラム名文字列
     * @param options オプション(ssId / noloading / offset / chunkRows[分割読み込みの行数。指定時は常に分割して読む])
     */
    constructor(range: string, primary_key?: string, options?: {
        ssId?: string;
        noloading?: boolean;
        offset?: number;
        chunkRows?: number;
    });
    /**
     * ヘッダー行の作成
     * @param head ヘッダー配列
     */
    create(head: THeader[]): void;
    /**
     * 見出し行の変更
     * @param head 新しいヘッダー配列
     */
    migration(head: THeader[]): void;
    /**
     * レンダリングオプションの変更
     * FORMATTED_VALUE: セルの表示される形式で値を取得します。数値や日付は文字列として返されますが、数式は評価された値として返されます。
     * UNFORMATTED_VALUE: セルのフォーマットを無視して、値を取得します。数値や日付も数値型として返されます。
     * FORMULA: セルの数式を取得します。数式が存在する場合はそのまま返されます。
     * @param option レンダリングオプション
     */
    setValueRenderOption(option: 'FORMATTED_VALUE' | 'UNFORMATTED_VALUE' | 'FORMULA'): void;
    /**
     * 見出し名を列名に変換する
     * @param key 見出し名
     * @param nth 同名の見出しが複数あるときの何番目か(0始まり)
     */
    toCol(key: THeader, nth?: number): string;
    /**
     * 列名を見出し名に変換する
     * @param col 列名(アルファベット)
     */
    toKey(col: string): THeader;
    /**
     * データが存在する最終行を探す
     * @param key 探す列の見出し名(省略時は主キー)
     */
    lastRow(key?: string): number;
    /**
     * 条件にマッチする先頭のRecordを返す
     * @param target 検索条件(Hash or Row)
     */
    findRecord(target: THash | TRow | string): TRow | undefined;
    /** 指定したキーと一致する先頭のRecordを返す */
    findByKey(key: THeader, value: string): TRow | undefined;
    /**
     * 指定した範囲のデータをRow形式で取得
     * @returns レコード配列
     */
    getExistRecords(): TRow[];
    /** 応答サイズ超過(413 response too large)のエラーか */
    private isResponseTooLarge;
    /**
     * 指定した列範囲の見出し行・本文を読む
     * - chunkRows 未指定: 1回の batchGet で読む。応答が大きすぎる場合だけ、50,000行ずつの分割読み込みに切り替える
     * - chunkRows 指定: 常にその行数から分割して読む
     * @param full テーブル全体の列範囲か(true かつ offset=0 のときは this.range をそのまま1回で読む)
     */
    private readRows;
    private headerRange;
    private bodyRange;
    /** 1回の batchGet で読む */
    private readRowsSingle;
    /**
     * 本文を chunk 行ずつ読む(応答が大きすぎるときは行数を半分にして同じ行から読み直す。最小1,000行)
     * APIは各範囲の末尾の空行を省くため、後ろのチャンクにデータがあるときは空行を補って行番号を保つ
     */
    private readRowsChunked;
    /**
     * 指定したデータでテーブルを再作成する
     * @param records レコード配列
     * @param options オプション
     */
    resetTable(records: THash[] | TRow[], options?: {
        postWrite?: 'reload' | 'sync' | 'skip';
        /** @deprecated postWrite を使う */
        noloading?: boolean;
    }): void;
    /**
     * 指定したデータでシートを上書きする(一致するデータが無ければ末尾に追加)
     *
     * hash に含まれない列は undefined として送信され、Sheets API は該当セルを既存値のまま保持する(上書きされない)。
     * 特定の列だけ更新するには `{列: 値}` の最小ハッシュ + rows(書き込み先の行番号)を渡す。
     * 例: `tbl.updateRecords([{ note: '更新' }], [3])` → 3行目の note 列のみ更新
     * なお値に文字列 'NaN' を渡した場合も undefined に変換され、該当セルは既存値のまま保持される。
     *
     * @param records レコード配列
     * @param rows 行番号配列
     * @returns 更新結果
     * @param options.postWrite 書き込み後のメモリ更新方式
     *   - 'reload' (デフォルト): getExistRecords() でシート全行を再読込
     *   - 'sync': applyDirtyRecords() で書き込んだ内容だけメモリにマージ (APIコール0回)
     *     recordMapが空の場合は 'reload' にフォールバック
     *     数式セルの計算結果は反映されない点に注意
     *   - 'skip': 何もしない (メモリは stale のまま)
     */
    updateRecords(records: THash[] | TRow[], rows?: number[], options?: {
        postWrite?: 'reload' | 'sync' | 'skip';
        /** @deprecated postWrite を使う */
        noloading?: boolean;
    }): {
        dirty_rows: number[];
        dirty_records: TRow[];
    };
    /**
     * 書き込み済みデータをメモリ上のレコードにマージする (API再読込なし)
     * - 既存レコード (書き込み行一致): hash を部分マージ
     * - 新規レコード: 全カラムを空文字で初期化した上で hash をマージし、records/hashes/recordMap に追加
     */
    private applyDirtyRecords;
    /**
     * recordsの内容をシートに反映
     */
    save(): void;
    /**
     * 指定したデータをテーブルの末尾に追記する
     * @param records レコード配列
     * @param options.postWrite 書き込み後のメモリ更新方式
     * @param options.noloading true時は postWrite: 'skip' として扱う
     */
    appendRecords(records: THash[] | TRow[], options?: {
        postWrite?: 'reload' | 'sync' | 'skip';
        /** @deprecated postWrite を使う */
        noloading?: boolean;
    }): void;
    /**
     * 未読み込みのテーブルで、見出しと主キー列だけを読んで追記先の行番号を返す
     * (loaded は立てない。次の追記でも主キー列を読み直すので、postWrite 'skip' の連続追記でも位置がずれない)
     */
    private locateAppendRow;
    /**
     * 指定したレコードを削除
     * @param records レコード配列
     * @param options.postWrite 書き込み後のメモリ更新方式
     * @param options.noloading true時は postWrite: 'skip' として扱う
     */
    deleteRecords(records: THash[] | TRow[], options?: {
        postWrite?: 'reload' | 'sync' | 'skip';
        /** @deprecated postWrite を使う */
        noloading?: boolean;
    }): void;
    /**
     * 指定した行のレコードを削除
     * @param rows 行番号配列
     * @param options.postWrite 書き込み後のメモリ更新方式
     * @param options.noloading true時は postWrite: 'skip' として扱う
     */
    deleteRecordsFromRow(rows: number[], options?: {
        postWrite?: 'reload' | 'sync' | 'skip';
        /** @deprecated postWrite を使う */
        noloading?: boolean;
    }): void;
    /**
     * 指定した列でデータを並び替え
     * @param column 列名
     * @param ascending 昇順フラグ
     */
    sortRecords(column: THeader, ascending?: boolean): void;
    /**
     * 指定したコールバック関数でグルーピング
     * @param cb グルーピングキーを返すコールバック
     * @param hashes 対象のHash配列(省略時は全件)
     */
    groupBy(cb: (hash: THash) => string, hashes?: THash[]): Map<string, THash[]>;
    /**
     * シートのグリッドサイズを変更(縮小は不可)
     * @param rows 行数
     * @param columns 列数
     */
    resize(rows: number, columns: number): void;
    /**
     * アルファベットを列番号に変換
     * @param column_name 列名(アルファベット)
     */
    colname2number(column_name: string): number;
    /**
     * 列番号をアルファベットに変換
     * @param num 列番号
     */
    numeric2Colname(num: number): string;
    /**
     * 指定された関数を実行し、エラーが発生した場合はリトライする
     * @param callback コールバック関数
     * @param options オプション
     * @returns コールバック関数の戻り値
     */
    retry<T>(callback: (...args: never[]) => T, options?: {
        maxRetries?: number;
        delay?: number;
        backoffFactor?: number;
        retryableErrors?: (new (...args: never[]) => Error)[];
    }): T;
    /**
     * Range.getValuesのラッパー
     * @param range 範囲
     * @returns 値の二次元配列
     */
    getValues(range: string): CellValue[][];
    /**
     * Range.getValueのラッパー
     * @param range 範囲
     * @returns 単一の値
     */
    getValue(range: string): CellValue;
    /**
     * Range.setValuesのラッパー
     * @param range 範囲
     * @param values 値の二次元配列
     */
    setValues(range: string, values: CellValue[][]): void;
    /**
     * Range.setValueのラッパー
     * @param range 範囲
     * @param value 値
     */
    setValue(range: string, value: CellValue): void;
    private rowFactory;
    private toValues;
    /** 二次元のテーブルデータを見出しをキーとしたオブジェクト配列に変換する */
    private toHash;
}
/**
 * テーブルを構築するヘルパー関数
 * @param range テーブル範囲文字列
 * @param primary_key 主キーのカラム名文字列
 * @returns 新しいTableインスタンス
 */
declare function buildTable<THeader extends iHeader, TRow extends iRow, THash extends iHash>(range: string, primary_key?: string, options?: {
    ssId?: string;
    noloading?: boolean;
    offset?: number;
    chunkRows?: number;
}): Table<THeader, TRow, THash>;

declare const table_lib: {
  buildTable: typeof buildTable;
};
