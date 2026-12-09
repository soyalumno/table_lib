import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'

// dist/src/table.js をグローバルに読み込む（GASと同じスコープモデル）
// strict mode の class 宣言はブロックスコープになるため、明示的に globalThis へ代入する
const tableJs = fs.readFileSync(path.resolve(__dirname, '../dist/src/table.js'), 'utf-8')
const patchedJs = tableJs
  .replace('"use strict";', '')
  .replace(/^class Table/m, '(globalThis as any).Table = class Table')
  .replace(/^function buildTable/m, '(globalThis as any).buildTable = function buildTable')
// TypeScript annotation は eval で動かないため、pure JS にキャストして実行
eval(patchedJs.replace(/\(globalThis as any\)/g, 'globalThis'))

const Table = (globalThis as any).Table as any
const buildTable = (globalThis as any).buildTable as any

// noloading: true でインスタンスを作るヘルパー（API呼び出しなし）
function createTable(range: string, pk = '', opts: Record<string, any> = {}) {
  return new Table(range, pk, { ssId: 'test-id', noloading: true, ...opts })
}

// テスト用にheadとrecordsをセットするヘルパー
function setupTable(range: string, pk: string, heads: string[], data: Record<string, string>[]) {
  const tbl = createTable(range, pk)
  tbl.head = heads
  tbl.primary_key = pk || heads[0]
  // 読み込み済みのテーブルとして扱う(appendRecords が読み込み済み用の経路を通る)
  ;(tbl as any).loaded = true
  // recordMap / records / hashes を手動セット
  tbl.records = data.map((hash, i) => ({
    head: heads,
    hash,
    row: tbl.head_row + 1 + i,
  }))
  tbl.hashes = data
  // recordMapを構築（privateだがテスト用にアクセス）
  ;(tbl as any).recordMap = new Map()
  for (const r of tbl.records) {
    const pkVal = r.hash[tbl.primary_key]
    if (pkVal) (tbl as any).recordMap.set(pkVal, r)
  }
  return tbl
}

// ============================================================
// colname2number / numeric2Colname
// ============================================================
describe('colname2number', () => {
  const tbl = createTable('Sheet1!A1:Z100')

  it('A → 1', () => expect(tbl.colname2number('A')).toBe(1))
  it('Z → 26', () => expect(tbl.colname2number('Z')).toBe(26))
  it('AA → 27', () => expect(tbl.colname2number('AA')).toBe(27))
  it('AZ → 52', () => expect(tbl.colname2number('AZ')).toBe(52))
  it('BA → 53', () => expect(tbl.colname2number('BA')).toBe(53))
  it('ZZ → 702', () => expect(tbl.colname2number('ZZ')).toBe(702))
  it('小文字も変換できる', () => expect(tbl.colname2number('a')).toBe(1))
})

describe('numeric2Colname', () => {
  const tbl = createTable('Sheet1!A1:Z100')

  it('1 → A', () => expect(tbl.numeric2Colname(1)).toBe('A'))
  it('26 → Z', () => expect(tbl.numeric2Colname(26)).toBe('Z'))
  it('27 → AA', () => expect(tbl.numeric2Colname(27)).toBe('AA'))
  it('52 → AZ', () => expect(tbl.numeric2Colname(52)).toBe('AZ'))
  it('53 → BA', () => expect(tbl.numeric2Colname(53)).toBe('BA'))
  it('702 → ZZ', () => expect(tbl.numeric2Colname(702)).toBe('ZZ'))
})

describe('colname2number と numeric2Colname の往復変換', () => {
  const tbl = createTable('Sheet1!A1:Z100')

  for (const col of ['A', 'B', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']) {
    it(`${col} → number → ${col}`, () => {
      expect(tbl.numeric2Colname(tbl.colname2number(col))).toBe(col)
    })
  }
})

// ============================================================
// コンストラクタ range パース
// ============================================================
describe('コンストラクタ range パース', () => {
  it('標準的なrange', () => {
    const tbl = createTable('Sheet1!A1:Z100')
    expect(tbl.sheet).toBe('Sheet1')
    expect(tbl.head_row).toBe(1)
    expect(tbl.tail_row).toBe(100)
    expect(tbl.head_col).toBe('A')
    expect(tbl.tail_col).toBe('Z')
  })

  it('日本語シート名', () => {
    const tbl = createTable('つぶやき!B5:ZZ200')
    expect(tbl.sheet).toBe('つぶやき')
    expect(tbl.head_row).toBe(5)
    expect(tbl.tail_row).toBe(200)
    expect(tbl.head_col).toBe('B')
    expect(tbl.tail_col).toBe('ZZ')
  })

  it('開放範囲（tail_row なし）', () => {
    const tbl = createTable('main!A1:ZZ')
    expect(tbl.head_row).toBe(1)
    expect(tbl.tail_row).toBeNaN()
    expect(tbl.tail_col).toBe('ZZ')
  })

  it('ヘッダー行が5行目', () => {
    const tbl = createTable('main!A5:Z')
    expect(tbl.head_row).toBe(5)
  })

  it('offsetの設定', () => {
    const tbl = createTable('Sheet1!A1:Z100', '', { offset: 4 })
    expect(tbl.offset).toBe(4)
  })

  it('primary_keyの設定', () => {
    const tbl = createTable('Sheet1!A1:Z100', 'ID')
    expect(tbl.primary_key).toBe('ID')
  })

  it('primary_key未指定は空文字', () => {
    const tbl = createTable('Sheet1!A1:Z100')
    expect(tbl.primary_key).toBe('')
  })
})

// ============================================================
// isTRow タイプガード
// ============================================================
describe('isTRow', () => {
  it('row プロパティが number なら true', () => {
    expect(Table.isTRow({ head: [], hash: {}, row: 1 })).toBe(true)
  })

  it('row が undefined なら false', () => {
    expect(Table.isTRow({ head: [], hash: {} })).toBe(false)
  })

  it('row が string なら false', () => {
    expect(Table.isTRow({ head: [], hash: {}, row: '1' })).toBe(false)
  })

  it('Hash オブジェクトなら false', () => {
    expect(Table.isTRow({ ID: '101', foo: 'bar' })).toBe(false)
  })
})

// ============================================================
// toCol / toKey
// ============================================================
describe('toCol', () => {
  it('先頭列Aからの見出し変換', () => {
    const tbl = setupTable('Sheet1!A1:D100', 'ID', ['ID', 'name', 'email', 'age'], [])
    expect(tbl.toCol('ID')).toBe('A')
    expect(tbl.toCol('name')).toBe('B')
    expect(tbl.toCol('email')).toBe('C')
    expect(tbl.toCol('age')).toBe('D')
  })

  it('先頭列がBの場合', () => {
    const tbl = setupTable('Sheet1!B1:E100', 'ID', ['ID', 'name', 'email', 'age'], [])
    expect(tbl.toCol('ID')).toBe('B')
    expect(tbl.toCol('age')).toBe('E')
  })

  it('同名の見出しの nth 指定', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'v1', ['v1', 'dup', 'dup'], [])
    expect(tbl.toCol('dup', 0)).toBe('B')
    expect(tbl.toCol('dup', 1)).toBe('C')
  })

  it('存在しない見出しで例外を投げる (B-5)', () => {
    const tbl = setupTable('Sheet1!A1:D100', 'ID', ['ID', 'name', 'email', 'age'], [])
    expect(() => tbl.toCol('nonexistent')).toThrowError(/toCol:.*nonexistent/)
  })

  it('nth が範囲外で例外を投げる', () => {
    const tbl = setupTable('Sheet1!A1:D100', 'ID', ['ID', 'name', 'email', 'age'], [])
    expect(() => tbl.toCol('ID', 1)).toThrowError(/toCol:/)
  })
})

describe('toKey', () => {
  it('列名から見出し名に変換', () => {
    const tbl = setupTable('Sheet1!A1:D100', 'ID', ['ID', 'name', 'email', 'age'], [])
    expect(tbl.toKey('A')).toBe('ID')
    expect(tbl.toKey('D')).toBe('age')
  })

  it('先頭列がBの場合', () => {
    const tbl = setupTable('Sheet1!B1:E100', 'ID', ['ID', 'name', 'email', 'age'], [])
    expect(tbl.toKey('B')).toBe('ID')
    expect(tbl.toKey('E')).toBe('age')
  })
})

// ============================================================
// toHash (private、getExistRecords経由で間接テスト)
// ============================================================
describe('toHash', () => {
  it('基本的な変換', () => {
    const tbl = createTable('Sheet1!A1:C100', 'ID')
    const toHash = (tbl as any).toHash.bind(tbl)
    const result = toHash([
      ['ID', 'name', 'age'],
      ['1', 'Alice', '30'],
      ['2', 'Bob', '25'],
    ])
    expect(result).toEqual([
      { ID: '1', name: 'Alice', age: '30' },
      { ID: '2', name: 'Bob', age: '25' },
    ])
  })

  it('空セルは空文字に', () => {
    const tbl = createTable('Sheet1!A1:B100', 'ID')
    const toHash = (tbl as any).toHash.bind(tbl)
    const result = toHash([
      ['ID', 'name'],
      ['1', undefined],
      ['2', null],
    ])
    expect(result[0].name).toBe('')
    expect(result[1].name).toBe('')
  })

  it('useFirstColumn: true（デフォルト）— 同名見出しの先頭を優先', () => {
    const tbl = createTable('Sheet1!A1:C100', 'ID')
    const toHash = (tbl as any).toHash.bind(tbl)
    const result = toHash([
      ['ID', 'val', 'val'],
      ['1', 'first', 'second'],
    ], { useFirstColumn: true })
    expect(result[0].val).toBe('first')
  })

  it('useFirstColumn: false — 同名見出しの末尾を優先', () => {
    const tbl = createTable('Sheet1!A1:C100', 'ID')
    const toHash = (tbl as any).toHash.bind(tbl)
    const result = toHash([
      ['ID', 'val', 'val'],
      ['1', 'first', 'second'],
    ], { useFirstColumn: false })
    expect(result[0].val).toBe('second')
  })

  it('見出しの前後空白はトリムされる', () => {
    const tbl = createTable('Sheet1!A1:B100', 'ID')
    const toHash = (tbl as any).toHash.bind(tbl)
    const result = toHash([
      ['  ID  ', ' name '],
      ['1', 'Alice'],
    ])
    expect(result[0]).toHaveProperty('ID', '1')
    expect(result[0]).toHaveProperty('name', 'Alice')
  })
})

// ============================================================
// toValues (private)
// ============================================================
describe('toValues', () => {
  it('Hash → 配列変換', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'ID', ['ID', 'name', 'age'], [])
    const toValues = (tbl as any).toValues.bind(tbl)
    expect(toValues({ ID: '1', name: 'Alice', age: '30' })).toEqual(['1', 'Alice', '30'])
  })

  it('Row → 配列変換', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'ID', ['ID', 'name', 'age'], [])
    const toValues = (tbl as any).toValues.bind(tbl)
    const row = { head: ['ID', 'name', 'age'], hash: { ID: '1', name: 'Alice', age: '30' }, row: 2 }
    expect(toValues(row)).toEqual(['1', 'Alice', '30'])
  })

  it('"NaN" 文字列は undefined に変換される', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'val'], [])
    const toValues = (tbl as any).toValues.bind(tbl)
    expect(toValues({ ID: '1', val: 'NaN' })).toEqual(['1', undefined])
  })

  it('head の列順で出力される', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'ID', ['c', 'b', 'a'], [])
    const toValues = (tbl as any).toValues.bind(tbl)
    expect(toValues({ a: '3', b: '2', c: '1' })).toEqual(['1', '2', '3'])
  })
})

// ============================================================
// migration 同一判定 (B-3)
// ============================================================
describe('migration 同一判定', () => {
  it('完全一致ならAPIを呼ばない', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'ID', ['ID', 'name', 'age'], [])
    const batchClearSpy = vi.fn()
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchClear = batchClearSpy
    tbl.migration(['ID', 'name', 'age'])
    expect(batchClearSpy).not.toHaveBeenCalled()
  })

  it('先頭部分一致だが列数が少ない場合は実行する (B-3修正)', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'ID', ['ID', 'name', 'age'], [])
    const batchClearSpy = vi.fn()
    const updateSpy = vi.fn()
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchClear = batchClearSpy
    ;(globalThis as any).Sheets.Spreadsheets.Values.update = updateSpy
    tbl.migration(['ID', 'name'])
    expect(batchClearSpy).toHaveBeenCalled()
    expect(updateSpy).toHaveBeenCalled()
  })

  it('先頭部分一致だが列数が多い場合は実行する', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'ID', ['ID', 'name', 'age'], [])
    const batchClearSpy = vi.fn()
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchClear = batchClearSpy
    tbl.migration(['ID', 'name', 'age', 'extra'])
    expect(batchClearSpy).toHaveBeenCalled()
  })

  it('値が異なる場合は実行する', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'ID', ['ID', 'name', 'age'], [])
    const batchClearSpy = vi.fn()
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchClear = batchClearSpy
    tbl.migration(['ID', 'name', 'email'])
    expect(batchClearSpy).toHaveBeenCalled()
  })
})

// ============================================================
// findRecord / findByKey / lastRow
// ============================================================
describe('findRecord', () => {
  const data = [
    { ID: '101', name: 'Alice' },
    { ID: '102', name: 'Bob' },
    { ID: '103', name: 'Charlie' },
  ]

  it('Hash で検索', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data)
    const r = tbl.findRecord({ ID: '102', name: '' })
    expect(r?.hash.name).toBe('Bob')
  })

  it('主キー文字列で検索', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data)
    const r = tbl.findRecord('103')
    expect(r?.hash.name).toBe('Charlie')
  })

  it('Row で検索', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data)
    const row = tbl.records[0]
    const r = tbl.findRecord(row)
    expect(r?.hash.ID).toBe('101')
  })

  it('存在しないキーは undefined', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data)
    expect(tbl.findRecord('999')).toBeUndefined()
  })

  it('recordMap が空なら undefined', () => {
    const tbl = createTable('Sheet1!A1:B100', 'ID')
    expect(tbl.findRecord('any')).toBeUndefined()
  })
})

describe('findByKey', () => {
  it('指定したキーと値で検索', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: '1', name: 'Alice' },
      { ID: '2', name: 'Bob' },
    ])
    const r = tbl.findByKey('name', 'Bob')
    expect(r?.hash.ID).toBe('2')
  })

  it('見つからなければ undefined', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: '1', name: 'Alice' },
    ])
    expect(tbl.findByKey('name', 'Unknown')).toBeUndefined()
  })
})

describe('lastRow', () => {
  it('最後のデータ行番号を返す', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: '1', name: 'Alice' },
      { ID: '2', name: 'Bob' },
      { ID: '', name: 'empty' },
    ])
    expect(tbl.lastRow()).toBe(3) // 最後にPKがある行=row 3 (head_row+1+1)
  })

  it('データなしの場合は head_row を返す', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [])
    expect(tbl.lastRow()).toBe(1)
  })
})

// ============================================================
// groupBy
// ============================================================
describe('groupBy', () => {
  const data = [
    { ID: '1', group: 'A', val: '10' },
    { ID: '2', group: 'B', val: '20' },
    { ID: '3', group: 'A', val: '30' },
    { ID: '4', group: '', val: '40' },
  ]

  it('コールバック結果でグルーピング', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'ID', ['ID', 'group', 'val'], data)
    const result = tbl.groupBy((h: any) => h.group)
    expect(result.get('A')).toHaveLength(2)
    expect(result.get('B')).toHaveLength(1)
  })

  it('空文字列のグループは無視される', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'ID', ['ID', 'group', 'val'], data)
    const result = tbl.groupBy((h: any) => h.group)
    expect(result.has('')).toBe(false)
  })

  it('外部 hashes を渡せる', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'ID', ['ID', 'group', 'val'], [])
    const result = tbl.groupBy((h: any) => h.group, data)
    expect(result.get('A')).toHaveLength(2)
  })
})

// ============================================================
// retry
// ============================================================
describe('retry', () => {
  it('成功すれば1回で返る', () => {
    const tbl = createTable('Sheet1!A1:Z100')
    const fn = vi.fn(() => 'ok')
    expect(tbl.retry(fn)).toBe('ok')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('1回失敗してリトライで成功', () => {
    const tbl = createTable('Sheet1!A1:Z100')
    let call = 0
    const fn = () => {
      call++
      if (call === 1) throw new Error('Rate Limit Exceeded')
      return 'recovered'
    }
    expect(tbl.retry(fn)).toBe('recovered')
  })

  it('maxRetries 回失敗したら例外を投げる', () => {
    const tbl = createTable('Sheet1!A1:Z100')
    const fn = () => { throw new Error('Backend Error') }
    expect(() => tbl.retry(fn, { maxRetries: 2 })).toThrowError('Backend Error')
  })

  it('既定では一時エラーでないメッセージを即座に投げる', () => {
    const tbl = createTable('Sheet1!A1:Z100')
    const fn = vi.fn(() => { throw new Error('Unable to parse range') })
    expect(() => tbl.retry(fn)).toThrowError('Unable to parse range')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('retryableErrors 明示時はメッセージに関係なく instanceof でリトライする', () => {
    const tbl = createTable('Sheet1!A1:Z100')
    class CustomError extends Error {}
    let call = 0
    const fn = () => {
      call++
      if (call === 1) throw new CustomError('permanent-looking message')
      return 'recovered'
    }
    expect(tbl.retry(fn, { retryableErrors: [CustomError] })).toBe('recovered')
    expect(call).toBe(2)
  })

  it('retryableErrors に含まれないエラーは即座に投げる', () => {
    const tbl = createTable('Sheet1!A1:Z100')
    class CustomError extends Error {}
    let callCount = 0
    const fn = () => { callCount++; throw new TypeError('not retryable') }
    expect(() => tbl.retry(fn, { retryableErrors: [CustomError] })).toThrowError('not retryable')
    expect(callCount).toBe(1)
  })
})

// ============================================================
// buildTable ヘルパー
// ============================================================
describe('buildTable', () => {
  it('Table インスタンスを返す', () => {
    const tbl = buildTable('Sheet1!A1:Z100', 'ID', { ssId: 'test', noloading: true })
    expect(tbl).toBeInstanceOf(Table)
    expect(tbl.primary_key).toBe('ID')
  })
})

// ============================================================
// 重複主キー警告 (C-8)
// ============================================================
describe('重複主キー警告', () => {
  const mockBatchGet = (values: string[][]) => {
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchGet = () => ({ valueRanges: [{ values }] })
  }
  const restoreBatchGet = () => {
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchGet = () => ({ valueRanges: [] })
  }

  it('重複が複数あっても console.warn は読み込み1回につき1回だけ（件数と例を含む）', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockBatchGet([
      ['ID', 'name'],
      ['1', 'a'], ['1', 'b'], ['1', 'c'],
      ['2', 'd'], ['2', 'e'],
      ['3', 'f'], ['3', 'g'],
      ['4', 'h'], ['4', 'i'],
      ['5', 'j'],
    ])

    createTable('Sheet1!A1:B100', 'ID').getExistRecords()

    expect(warnSpy).toHaveBeenCalledTimes(1)
    const msg = warnSpy.mock.calls[0][0] as string
    expect(msg).toContain('主キー "ID" の重複が 5件あります')
    expect(msg).toContain('(テーブル: Sheet1!A1:B100)')
    expect(msg).toContain('例: "1", "2", "3"。')
    expect(msg).not.toContain('"4"')
    warnSpy.mockRestore()
    restoreBatchGet()
  })

  it('重複が無ければ console.warn は呼ばれない', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockBatchGet([['ID', 'name'], ['1', 'a'], ['2', 'b']])

    createTable('Sheet1!A1:B100', 'ID').getExistRecords()

    expect(warnSpy).not.toHaveBeenCalled()
    warnSpy.mockRestore()
    restoreBatchGet()
  })
})

// ============================================================
// applyDirtyRecords ファントムレコード防止 (T2)
// ============================================================
describe('applyDirtyRecords ファントムレコード防止 (T2)', () => {
  it('sync+rows+PKなし最小hashで既存行への部分マージになり、ファントムが増えない', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'ID', ['ID', 'name', 'note'], [
      { ID: '1', name: 'Alice', note: 'orig' },
      { ID: '2', name: 'Bob', note: 'keep' },
    ])
    const row = tbl.records[1].row
    const before = tbl.records.length

    tbl.updateRecords([{ note: 'updated' }], [row], { postWrite: 'sync' })

    // ファントムレコードが追加されていない
    expect(tbl.records.length).toBe(before)
    // 既存レコードのハッシュに部分マージされている
    expect(tbl.records[0].hash).toEqual({ ID: '1', name: 'Alice', note: 'orig' })
    expect(tbl.records[1].hash).toEqual({ ID: '2', name: 'Bob', note: 'updated' })
  })
})

// ============================================================
// toValues 重複見出し (T4: 先頭列のみ書き込み)
// ============================================================
describe('重複見出しへの書き込み (T4)', () => {
  it('updateRecords経由で重複見出しの2列目以降はundefinedで送信される(先頭列のみ書き込み)', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'v1', ['v1', 'dup', 'dup'], [
      { v1: '1', dup: 'orig' },
    ])
    const batchUpdateSpy = vi.fn(() => ({}))
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchUpdate = batchUpdateSpy

    tbl.updateRecords([{ v1: '1', dup: 'updated' }], [tbl.records[0].row], { postWrite: 'skip' })

    const sentValues = batchUpdateSpy.mock.calls[0][0].data[0].values[0]
    expect(sentValues).toEqual(['1', 'updated', undefined])

    // batchUpdate を元に戻す
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchUpdate = () => ({})
  })
})

// ============================================================
// 部分ハッシュ更新 (T7: hashに無い列はundefined送信で既存値保持)
// ============================================================
describe('部分ハッシュ更新 (T7)', () => {
  it('updateRecords経由でhashにキーの無い列はundefinedで送信される(既存値保持)', () => {
    const tbl = setupTable('Sheet1!A1:C100', 'v1', ['v1', 'v2', 'v3'], [
      { v1: '1', v2: 'orig2', v3: 'orig3' },
    ])
    const batchUpdateSpy = vi.fn(() => ({}))
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchUpdate = batchUpdateSpy

    tbl.updateRecords([{ v1: '1' }], [tbl.records[0].row], { postWrite: 'skip' })

    const sentValues = batchUpdateSpy.mock.calls[0][0].data[0].values[0]
    expect(sentValues).toEqual(['1', undefined, undefined])

    // batchUpdate を元に戻す
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchUpdate = () => ({})
  })
})

// ============================================================
// updateRecords rows件数不一致 (T6)
// ============================================================
describe('updateRecords rows件数不一致 (T6)', () => {
  it('rowsとrecordsの件数が不一致なら例外を投げる', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: '1', name: 'Alice' },
    ])
    expect(() => tbl.updateRecords(
      [{ ID: '1', name: 'x' }, { ID: '2', name: 'y' }],
      [2],
    )).toThrowError(/updateRecords:.*rows.*1.*records.*2/)
  })
})

// ============================================================
// save 行番号維持
// ============================================================
describe('save 行番号維持', () => {
  it('全レコードの row を updateRecords に渡す', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: '', name: 'No ID' },
      { ID: '1', name: 'Alice' },
    ]);
    const updateRecordsSpy = vi.spyOn(tbl, 'updateRecords').mockImplementation(() => ({
      dirty_rows: [],
      dirty_records: [],
    }));

    tbl.save();

    expect(updateRecordsSpy).toHaveBeenCalledWith(tbl.records, [2, 3]);
  });

  it('主キーが空でも末尾へ追記せず自分の行へ書き戻す', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: '', name: 'No ID' },
      { ID: '1', name: 'Alice' },
    ]);
    const batchUpdateSpy = vi.fn(() => ({}));
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchUpdate = batchUpdateSpy;

    tbl.save();

    expect(batchUpdateSpy.mock.calls[0][0].data.map((item: any) => item.range)).toEqual([
      'Sheet1!A2',
      'Sheet1!A3',
    ]);
  });
});

// ============================================================
// updateRecords 大量行・互換オプション
// ============================================================
describe('updateRecords v15', () => {
  it('200,000件の dirty_rows でも RangeError を出さない', () => {
    const tbl = setupTable('Sheet1!A1:A', 'ID', ['ID'], []);
    const count = 200000;
    const records = Array.from({ length: count }, (_, i) => ({ ID: String(i + 1) }));
    const rows = Array.from({ length: count }, (_, i) => i + 2);
    ;(globalThis as any).Sheets.Spreadsheets.Values.batchUpdate = () => ({});

    expect(() => tbl.updateRecords(records, rows, { postWrite: 'skip' })).not.toThrow();
  });

  it('noloading: true を sync として扱う', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: '1', name: 'Alice' },
    ]);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords');

    tbl.updateRecords([{ name: 'Updated' }], [2], { noloading: true });

    expect(getExistRecordsSpy).not.toHaveBeenCalled();
    expect(tbl.records[0].hash).toEqual({ ID: '1', name: 'Updated' });
  });

  it('postWrite を noloading より優先する', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: '1', name: 'Alice' },
    ]);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords').mockReturnValue(tbl.records);

    tbl.updateRecords([{ name: 'Updated' }], [2], { postWrite: 'reload', noloading: true });

    expect(getExistRecordsSpy).toHaveBeenCalledTimes(1);
  });
});

// ============================================================
// resetTable postWrite
// ============================================================
describe('resetTable postWrite', () => {
  it('reload で全行を再読込する', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], []);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords').mockReturnValue(tbl.records);

    tbl.resetTable([{ ID: '1', name: 'Alice' }], { postWrite: 'reload' });

    expect(getExistRecordsSpy).toHaveBeenCalledTimes(1);
  });

  it('sync で入力レコードからメモリを再構築する', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: 'old', name: 'Old' },
    ]);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords');

    tbl.resetTable([{ ID: 'new', name: 'New' }], { postWrite: 'sync' });

    expect(getExistRecordsSpy).not.toHaveBeenCalled();
    expect(tbl.records).toEqual([{
      head: ['ID', 'name'],
      hash: { ID: 'new', name: 'New' },
      row: 2,
    }]);
    expect(tbl.hashes).toEqual([{ ID: 'new', name: 'New' }]);
    expect(tbl.findRecord('new')).toBe(tbl.records[0]);
    expect(tbl.findRecord('old')).toBeUndefined();
  });

  it('skip でメモリを更新しない', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: 'old', name: 'Old' },
    ]);

    tbl.resetTable([{ ID: 'new', name: 'New' }], { postWrite: 'skip' });

    expect(tbl.hashes).toEqual([{ ID: 'old', name: 'Old' }]);
  });

  it('noloading: true を skip として扱う', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: 'old', name: 'Old' },
    ]);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords');

    tbl.resetTable([{ ID: 'new', name: 'New' }], { noloading: true });

    expect(getExistRecordsSpy).not.toHaveBeenCalled();
    expect(tbl.hashes).toEqual([{ ID: 'old', name: 'Old' }]);
  });

  it('head_row + 1 から update し resize を呼ぶ', () => {
    const tbl = setupTable('Sheet1!B5:C100', 'ID', ['ID', 'name'], []);
    const updateSpy = vi.fn(() => ({}));
    const resizeSpy = vi.spyOn(tbl, 'resize');
    ;(globalThis as any).Sheets.Spreadsheets.Values.update = updateSpy;

    tbl.resetTable([{ ID: '1', name: 'Alice' }], { postWrite: 'skip' });

    expect(updateSpy.mock.calls[0][2]).toBe('Sheet1!B6');
    expect(resizeSpy).toHaveBeenCalledWith(6, 3);
  });
});

// ============================================================
// appendRecords postWrite
// ============================================================
describe('appendRecords postWrite', () => {
  it('reload で全行を再読込する', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], []);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords').mockReturnValue(tbl.records);

    tbl.appendRecords([{ ID: '1', name: 'Alice' }], { postWrite: 'reload' });

    expect(getExistRecordsSpy).toHaveBeenCalledTimes(1);
  });

  it('sync で書き込んだ行番号のレコードをメモリに追加する', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: '1', name: 'Alice' },
    ]);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords');

    tbl.appendRecords([{ ID: '2', name: 'Bob' }], { postWrite: 'sync' });

    expect(getExistRecordsSpy).not.toHaveBeenCalled();
    expect(tbl.records[1]).toEqual({
      head: ['ID', 'name'],
      hash: { ID: '2', name: 'Bob' },
      row: 3,
    });
    expect(tbl.findRecord('2')).toBe(tbl.records[1]);
  });

  it('sync で重複主キーを追記しても新しい行としてメモリに追加する', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], [
      { ID: '1', name: 'Alice' },
    ]);

    tbl.appendRecords([{ ID: '1', name: 'Alice 2' }], { postWrite: 'sync' });

    expect(tbl.records).toHaveLength(2);
    expect(tbl.records[1]).toEqual({
      head: ['ID', 'name'],
      hash: { ID: '1', name: 'Alice 2' },
      row: 3,
    });
    expect(tbl.findRecord('1')).toBe(tbl.records[1]);
  });

  it('skip でメモリを更新しない', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], []);

    tbl.appendRecords([{ ID: '1', name: 'Alice' }], { postWrite: 'skip' });

    expect(tbl.records).toEqual([]);
  });

  it('noloading: true を skip として扱う', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], []);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords');

    tbl.appendRecords([{ ID: '1', name: 'Alice' }], { noloading: true });

    expect(getExistRecordsSpy).not.toHaveBeenCalled();
    expect(tbl.records).toEqual([]);
  });

  it('lastRow() + 1 から update し resize を呼ぶ', () => {
    const tbl = setupTable('Sheet1!B5:C100', 'ID', ['ID', 'name'], [
      { ID: '1', name: 'Alice' },
    ]);
    const updateSpy = vi.fn(() => ({}));
    const resizeSpy = vi.spyOn(tbl, 'resize');
    ;(globalThis as any).Sheets.Spreadsheets.Values.update = updateSpy;

    tbl.appendRecords([{ ID: '2', name: 'Bob' }], { postWrite: 'skip' });

    expect(updateSpy.mock.calls[0][2]).toBe('Sheet1!B7');
    expect(resizeSpy).toHaveBeenCalledWith(7, 3);
  });
});

// ============================================================
// deleteRecords postWrite
// ============================================================
describe('deleteRecords postWrite', () => {
  const data = [
    { ID: '1', name: 'Alice' },
    { ID: '2', name: 'Bob' },
  ];

  it('reload で全行を再読込する', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords').mockReturnValue(tbl.records);

    tbl.deleteRecords([tbl.records[0]], { postWrite: 'reload' });

    expect(getExistRecordsSpy).toHaveBeenCalledTimes(1);
  });

  it('sync で該当レコードをメモリから取り除く', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords');

    tbl.deleteRecords([tbl.records[0]], { postWrite: 'sync' });

    expect(getExistRecordsSpy).not.toHaveBeenCalled();
    expect(tbl.hashes).toEqual([{ ID: '2', name: 'Bob' }]);
    expect(tbl.findRecord('1')).toBeUndefined();
    expect(tbl.findRecord('2')).toBe(tbl.records[0]);
  });

  it('skip でメモリを更新しない', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data);

    tbl.deleteRecords([tbl.records[0]], { postWrite: 'skip' });

    expect(tbl.records).toHaveLength(2);
  });

  it('noloading: true を skip として扱う', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords');

    tbl.deleteRecords([tbl.records[0]], { noloading: true });

    expect(getExistRecordsSpy).not.toHaveBeenCalled();
    expect(tbl.records).toHaveLength(2);
  });
});

// ============================================================
// deleteRecordsFromRow postWrite
// ============================================================
describe('deleteRecordsFromRow postWrite', () => {
  const data = [
    { ID: '1', name: 'Alice' },
    { ID: '2', name: 'Bob' },
  ];

  it('reload で全行を再読込する', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords').mockReturnValue(tbl.records);

    tbl.deleteRecordsFromRow([2], { postWrite: 'reload' });

    expect(getExistRecordsSpy).toHaveBeenCalledTimes(1);
  });

  it('sync で該当行のレコードをメモリから取り除く', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords');

    tbl.deleteRecordsFromRow([3], { postWrite: 'sync' });

    expect(getExistRecordsSpy).not.toHaveBeenCalled();
    expect(tbl.hashes).toEqual([{ ID: '1', name: 'Alice' }]);
    expect(tbl.findRecord('2')).toBeUndefined();
  });

  it('skip でメモリを更新しない', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data);

    tbl.deleteRecordsFromRow([2], { postWrite: 'skip' });

    expect(tbl.records).toHaveLength(2);
  });

  it('noloading: true を skip として扱う', () => {
    const tbl = setupTable('Sheet1!A1:B100', 'ID', ['ID', 'name'], data);
    const getExistRecordsSpy = vi.spyOn(tbl, 'getExistRecords');

    tbl.deleteRecordsFromRow([2], { noloading: true });

    expect(getExistRecordsSpy).not.toHaveBeenCalled();
    expect(tbl.records).toHaveLength(2);
  });
});

// ============================================================
// 分割読み込み (issue #1) / 未読み込みでの追記 (issue #2)
// ============================================================
describe('分割読み込みと未読み込み追記', () => {
  const g = globalThis as any
  const values = () => g.Sheets.Spreadsheets.Values
  const tooLarge = () => new Error('HttpResponseException: レスポンス コード: 413。メッセージ: response too large。')
  let origBatchGet: any
  let origUpdate: any
  let warnSpy: any

  // range 文字列(例 'S!A2:B5' / 'S!A2:B')から開始行と終了行(無ければ NaN)を取る
  const parseRows = (range: string) => {
    const [, a1] = range.split('!')
    const [from, to] = a1.split(':')
    return [parseInt(from.replace(/\D/g, '')), parseInt(to.replace(/\D/g, ''))]
  }

  // grid: シートの行番号(1始まり) → 行データ。末尾の空行は省略するAPIの挙動を再現する
  const makeSheet = (grid: Record<number, string[]>, onCall?: (ranges: string[]) => void) => {
    const calls: string[][] = []
    values().batchGet = (_id: string, opt: { ranges: string[] }) => {
      calls.push(opt.ranges)
      onCall?.(opt.ranges)
      return {
        valueRanges: opt.ranges.map((range) => {
          const [start, endRaw] = parseRows(range)
          const end = isNaN(endRaw) ? Math.max(...Object.keys(grid).map(Number)) : endRaw
          const rows: string[][] = []
          for (let r = start; r <= end; r++) rows.push(grid[r] || [])
          while (rows.length > 0 && rows[rows.length - 1].length === 0) rows.pop()
          return rows.length > 0 ? { values: rows } : {}
        }),
      }
    }
    return calls
  }

  beforeEach(() => {
    origBatchGet = values().batchGet
    origUpdate = values().update
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    values().batchGet = origBatchGet
    values().update = origUpdate
    warnSpy.mockRestore()
    vi.restoreAllMocks()
  })

  // 行1が見出し、行2..N が本文。interior に空行を含むデータ
  const gridWithGap = () => {
    const grid: Record<number, string[]> = { 1: ['ID', 'name'] }
    for (let r = 2; r <= 20; r++) grid[r] = [`id${r}`, `n${r}`]
    delete grid[8]
    delete grid[9]
    delete grid[10]
    delete grid[11]
    return grid
  }

  it('既定は batchGet 1回・従来と同じ範囲で読む', () => {
    const calls = makeSheet(gridWithGap())
    const tbl = new Table('S!A1:B100', 'ID', { ssId: 'x' })
    expect(calls).toEqual([['S!A1:B100']])
    expect(tbl.records[0].row).toBe(2)
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('offset>0 の既定は [見出し, 本文] の1回', () => {
    const calls = makeSheet(gridWithGap())
    new Table('S!A1:B100', 'ID', { ssId: 'x', offset: 2 })
    expect(calls).toEqual([['S!A1:B1', 'S!A4:B100']])
  })

  it('413 で分割読み込みに切り替え、チャンク境界をまたぐ空行でも行番号が合う', () => {
    const grid = gridWithGap()
    const expected = new Table('S!A1:B100', 'ID', { ssId: 'x', noloading: true })
    makeSheet(grid)
    expected.getExistRecords()

    // 1回目(全体読み)だけ 413。その後は 50,000行ずつ(tail_row までの1チャンク)で読み直す
    let n = 0
    const calls = makeSheet(grid, () => { if (n++ === 0) throw tooLarge() })
    const tbl = new Table('S!A1:B100', 'ID', { ssId: 'x' })
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(warnSpy.mock.calls[0][0]).toContain('50000行ずつ')
    expect(calls[1]).toEqual(['S!A1:B1', 'S!A2:B100'])
    expect(tbl.records.map((r: any) => r.row)).toEqual(expected.records.map((r: any) => r.row))
    expect(tbl.hashes).toEqual(expected.hashes)
  })

  it('413 以外のエラーは分割せずそのまま投げる', () => {
    values().batchGet = () => { throw new Error('Unable to parse range') }
    expect(() => new Table('S!A1:B100', 'ID', { ssId: 'x' })).toThrow('Unable to parse range')
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('英語ロケールの 413 メッセージでも分割に切り替わる', () => {
    let n = 0
    makeSheet(gridWithGap(), () => { if (n++ === 0) throw new Error('Response Code: 413. Message: response too large.') })
    new Table('S!A1:B100', 'ID', { ssId: 'x' })
    expect(warnSpy).toHaveBeenCalledTimes(1)
  })

  it('chunkRows 指定: 範囲ごとに分割し、空行をまたいでも単発読みと同じ結果になる', () => {
    const grid: Record<number, string[]> = { 1: ['ID', 'name'] }
    // 行2..2500 のうち 1500..2600 付近を空にして、中間チャンクを丸ごと空にする
    for (let r = 2; r <= 4500; r++) if (r < 1200 || r > 3300) grid[r] = [`id${r}`, `n${r}`]
    const single = new Table('S!A1:B5000', 'ID', { ssId: 'x', noloading: true })
    makeSheet(grid)
    single.getExistRecords()

    const calls = makeSheet(grid)
    const tbl = new Table('S!A1:B5000', 'ID', { ssId: 'x', chunkRows: 1000 })
    expect(calls).toEqual([
      ['S!A1:B1', 'S!A2:B1001'],
      ['S!A1002:B2001'],
      ['S!A2002:B3001'],
      ['S!A3002:B4001'],
      ['S!A4002:B5000'],
    ])
    expect(tbl.records.map((r: any) => r.row)).toEqual(single.records.map((r: any) => r.row))
    expect(tbl.hashes).toEqual(single.hashes)
    expect(tbl.records[tbl.records.length - 1].row).toBe(4500)
    // 既定の読み込みでは警告しない
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('chunkRows 指定 + 終端なし: getLastRow までを分割して読み、グリッドの余りは読まない', () => {
    const grid: Record<number, string[]> = { 1: ['ID', 'name'], 2: ['a', '1'], 2200: ['z', '9'] }
    const sheet = g.SpreadsheetApp.openById().getSheetByName()
    // グリッドは100万行、値のある最終行は2500行
    vi.spyOn(sheet, 'getMaxRows').mockReturnValue(1000000)
    const lastSpy = vi.spyOn(sheet, 'getLastRow').mockReturnValue(2500)
    const calls = makeSheet(grid)
    const tbl = new Table('S!A1:B', 'ID', { ssId: 'x', chunkRows: 1000 })
    expect(lastSpy).toHaveBeenCalled()
    expect(calls).toEqual([
      ['S!A1:B1', 'S!A2:B1001'],
      ['S!A1002:B2001'],
      ['S!A2002:B2500'],
    ])
    expect(tbl.records.map((r: any) => r.row)).toEqual(Array.from({ length: 2199 }, (_, i) => i + 2))
    expect(tbl.records[0].hash).toEqual({ ID: 'a', name: '1' })
    expect(tbl.records[2198].hash).toEqual({ ID: 'z', name: '9' })
  })

  it('chunkRows + offset: 本文の開始行から分割し、行番号が offset 分ずれる', () => {
    const grid: Record<number, string[]> = { 1: ['ID', 'name'] }
    for (let r = 4; r <= 2500; r++) grid[r] = [`id${r}`, `n${r}`]
    const calls = makeSheet(grid)
    const tbl = new Table('S!A1:B2500', 'ID', { ssId: 'x', chunkRows: 1000, offset: 2 })
    expect(calls[0]).toEqual(['S!A1:B1', 'S!A4:B1003'])
    expect(tbl.records[0].row).toBe(4)
    expect(tbl.records[0].hash.ID).toBe('id4')
    expect(tbl.records[tbl.records.length - 1].row).toBe(2500)
  })

  it('チャンク内で 413: 行数を半分にして同じ行から読み直す。最小1,000で再 throw', () => {
    const grid: Record<number, string[]> = { 1: ['ID'] }
    for (let r = 2; r <= 6000; r++) grid[r] = [`id${r}`]
    // 3000行を超える範囲は 413
    const calls = makeSheet(grid, (ranges) => {
      const [s, e] = parseRows(ranges[ranges.length - 1])
      if (e - s + 1 > 3000) throw tooLarge()
    })
    const tbl = new Table('S!A1:A6000', 'ID', { ssId: 'x', chunkRows: 4000 })
    // 4000(413) → 2000 で同じ行から。以降も2000のまま
    expect(calls.slice(0, 3)).toEqual([
      ['S!A1:A1', 'S!A2:A4001'],
      ['S!A1:A1', 'S!A2:A2001'],
      ['S!A2002:A4001'],
    ])
    expect(tbl.records).toHaveLength(5999)

    // 常に 413 → 4000→2000→1000 で再 throw
    const calls2 = makeSheet(grid, () => { throw tooLarge() })
    expect(() => new Table('S!A1:A6000', 'ID', { ssId: 'x', chunkRows: 4000 })).toThrow('response too large')
    expect(calls2.map((c) => c[c.length - 1])).toEqual(['S!A2:A4001', 'S!A2:A2001', 'S!A2:A1001'])
  })

  it('chunkRows が正の整数でなければコンストラクタで例外にする(読み込まない)', () => {
    const calls = makeSheet({ 1: ['ID'] })
    for (const bad of [0, -1, 1.5, NaN, Infinity]) {
      expect(() => new Table('S!A1:A', 'ID', { ssId: 'x', chunkRows: bad })).toThrow('chunkRows')
    }
    expect(calls).toHaveLength(0)
  })

  it('getLastRow を読むときにシートが無い(null)なら明確なエラーにする', () => {
    makeSheet({ 1: ['ID'] })
    const ss = g.SpreadsheetApp.openById()
    vi.spyOn(ss, 'getSheetByName').mockReturnValue(null)
    expect(() => new Table('S!A1:A', 'ID', { ssId: 'x', chunkRows: 1000 })).toThrow('見つかりません')
  })

  // ---------------- 未読み込みでの追記 ----------------
  it('noloading の appendRecords は 見出し と主キー列だけ読み、末尾の次の行へ書く', () => {
    const grid: Record<number, string[]> = { 1: ['ID', 'name'], 2: ['1', 'a'], 3: ['2', 'b'], 4: ['', 'x'], 6: ['3', 'c'] }
    const calls = makeSheet(grid)
    const updateSpy = vi.fn(() => ({}))
    values().update = updateSpy
    const tbl = new Table('S!A1:B', 'ID', { ssId: 'x', noloading: true })
    tbl.appendRecords([{ ID: '4', name: 'd' }], { postWrite: 'skip' })
    expect(calls).toEqual([['S!A1:B1'], ['S!A2:A']])
    expect(updateSpy.mock.calls[0][2]).toBe('S!A7')
    expect((updateSpy.mock.calls[0] as any)[0].values).toEqual([['4', 'd']])
    expect(tbl.head).toEqual(['ID', 'name'])
  })

  it('offset 付きでも主キー列は見出しの次の行から読み、offset より前の行を上書きしない', () => {
    // データは行2..3 だけ(offset=5 の本文開始行7より前)
    const calls = makeSheet({ 1: ['ID', 'name'], 2: ['1', 'a'], 3: ['2', 'b'] })
    const updateSpy = vi.fn(() => ({}))
    values().update = updateSpy
    const tbl = new Table('S!A1:B', 'ID', { ssId: 'x', noloading: true, offset: 5 })
    tbl.appendRecords([{ ID: '3', name: 'c' }], { postWrite: 'skip' })
    expect(calls).toEqual([['S!A1:B1'], ['S!A2:A']])
    expect(updateSpy.mock.calls[0][2]).toBe('S!A4')
  })

  it('空のシートでは見出しの次の行へ書く', () => {
    makeSheet({ 1: ['ID', 'name'] })
    const updateSpy = vi.fn(() => ({}))
    values().update = updateSpy
    const tbl = new Table('S!A3:B', 'ID', { ssId: 'x', noloading: true })
    makeSheet({ 3: ['ID', 'name'] })
    tbl.appendRecords([{ ID: '1', name: 'a' }], { postWrite: 'skip' })
    expect(updateSpy.mock.calls[0][2]).toBe('S!A4')
  })

  it('skip で連続して追記しても、毎回主キー列を読み直して別の行に書く', () => {
    const grid: Record<number, string[]> = { 1: ['ID', 'name'], 2: ['1', 'a'] }
    makeSheet(grid)
    const updateSpy = vi.fn(() => ({}))
    values().update = updateSpy
    const tbl = new Table('S!A1:B', 'ID', { ssId: 'x', noloading: true })
    tbl.appendRecords([{ ID: '2', name: 'b' }], { postWrite: 'skip' })
    grid[3] = ['2', 'b']
    tbl.appendRecords([{ ID: '3', name: 'c' }], { postWrite: 'skip' })
    expect(updateSpy.mock.calls.map((c: any[]) => c[2])).toEqual(['S!A3', 'S!A4'])
    expect(tbl.records).toEqual([])
  })

  it('sync で追記するとメモリに正しい行番号のレコードが入る', () => {
    makeSheet({ 1: ['ID', 'name'], 2: ['1', 'a'], 3: ['2', 'b'] })
    values().update = vi.fn(() => ({}))
    const tbl = new Table('S!A1:B', 'ID', { ssId: 'x', noloading: true })
    tbl.appendRecords([{ ID: '3', name: 'c' }, { ID: '4', name: 'd' }], { postWrite: 'sync' })
    expect(tbl.records.map((r: any) => r.row)).toEqual([4, 5])
    expect(tbl.findRecord('4').hash).toEqual({ ID: '4', name: 'd' })
  })

  it('主キーが見出しに無いと例外を投げ、書き込まない', () => {
    makeSheet({ 1: ['ID', 'name'] })
    const updateSpy = vi.fn(() => ({}))
    values().update = updateSpy
    const tbl = new Table('S!A1:B', 'nokey', { ssId: 'x', noloading: true })
    expect(() => tbl.appendRecords([{ ID: '1' }], { postWrite: 'skip' })).toThrow('nokey')
    expect(updateSpy).not.toHaveBeenCalled()
  })

  it('未読み込みの追記でも 413 なら分割読み込みに切り替わる', () => {
    const grid: Record<number, string[]> = { 1: ['ID', 'name'], 2: ['1', 'a'], 3: ['2', 'b'] }
    let n = 0
    const calls = makeSheet(grid, (ranges) => { if (ranges[0] === 'S!A2:A' && n++ === 0) throw tooLarge() })
    const updateSpy = vi.fn(() => ({}))
    values().update = updateSpy
    const tbl = new Table('S!A1:B', 'ID', { ssId: 'x', noloading: true })
    tbl.appendRecords([{ ID: '3', name: 'c' }], { postWrite: 'skip' })
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(calls[calls.length - 1]).toEqual(['S!A2:A1000'])
    expect(updateSpy.mock.calls[0][2]).toBe('S!A4')
  })

  it('読み込み済みテーブルの追記は従来どおり(追加の batchGet なし)', () => {
    const calls = makeSheet({ 1: ['ID', 'name'], 2: ['1', 'a'] })
    values().update = vi.fn(() => ({}))
    const tbl = new Table('S!A1:B', 'ID', { ssId: 'x' })
    expect(calls).toHaveLength(1)
    tbl.appendRecords([{ ID: '2', name: 'b' }], { postWrite: 'skip' })
    expect(calls).toHaveLength(1)
    expect((values().update as any).mock.calls[0][2]).toBe('S!A3')
  })
})
