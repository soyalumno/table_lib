type VerifyHeader = 'ID' | 'name' | 'note';
type VerifyHash = Record<VerifyHeader, string>;
type VerifyRow = {
  head: VerifyHeader[],
  hash: VerifyHash,
  row: number,
};
type VerifyTable = Table<VerifyHeader, VerifyRow, VerifyHash>;

type RestoreHeader = 'ID' | 'foo';
type RestoreHash = Record<RestoreHeader, string>;
type RestoreRow = {
  head: RestoreHeader[],
  hash: RestoreHash,
  row: number,
};

type VerifyCase = {
  name: string,
  run: (ssId: string, sheet: GoogleAppsScript.Spreadsheet.Sheet) => string,
};

type VerifyCounts = {
  ok: number,
  ng: number,
};

function doTest_() {
  const startedAt = Date.now();
  const ss = SpreadsheetApp.getActive();
  const ssId = ss.getId();
  const mainSheet = ss.getSheetByName('main');
  if (!mainSheet)
    throw new Error('main sheet not found');

  if (!ss.getSheetByName('verify'))
    ss.insertSheet('verify');
  prepareVerifySheet_(ssId);

  const counts: VerifyCounts = { ok: 0, ng: 0 };
  const cases: VerifyCase[] = [
    { name: 'save_keeps_rows', run: caseSaveKeepsRows_ },
    { name: 'append_position_with_offset_rows', run: caseAppendPositionWithOffsetRows_ },
    { name: 'append_resize_grid', run: caseAppendResizeGrid_ },
    { name: 'reset_sync_matches_reload', run: caseResetSyncMatchesReload_ },
    { name: 'append_sync_matches_reload', run: caseAppendSyncMatchesReload_ },
    { name: 'delete_sync_matches_reload', run: caseDeleteSyncMatchesReload_ },
    { name: 'update_noloading_compat', run: caseUpdateNoloadingCompat_ },
    { name: 'update_rows_moves_pk', run: caseUpdateRowsMovesPk_ },
    { name: 'partial_hash_preserves_columns', run: casePartialHashPreservesColumns_ },
    { name: 'duplicate_header_writes_first_only', run: caseDuplicateHeaderWritesFirstOnly_ },
    { name: 'retry_transient_retries', run: caseRetryTransientRetries_ },
    { name: 'retry_non_transient_throws_once', run: caseRetryNonTransientThrowsOnce_ },
    { name: 'retry_explicit_classes', run: caseRetryExplicitClasses_ },
    { name: 'bulk_update_2000_rows', run: caseBulkUpdate2000Rows_ },
    { name: 'chunked_read_matches_single', run: caseChunkedReadMatchesSingle_ },
    { name: 'lazy_append_position', run: caseLazyAppendPosition_ },
  ];

  try {
    cases.forEach((testCase, index) => {
      // 書き込みクォータ(1分60回/ユーザー)を超えないようケース間を空ける
      if (index > 0)
        Utilities.sleep(4000);
      runVerifyCase_(ssId, mainSheet, testCase, counts);
    });
  } finally {
    withQuotaRetry_(() => restoreMain_(ssId, mainSheet));
  }

  const elapsed = Date.now() - startedAt;
  const summary = `OK ${counts.ok} / NG ${counts.ng} / total ${elapsed}ms`;
  appendVerifyRow_(ssId, [new Date().toISOString(), 'summary', `OK ${counts.ok} / NG ${counts.ng}`, `total ${elapsed}ms`]);
  Logger.log(summary);
  return { ...counts, elapsed };
}

/**
 * CI 用: GitHub Actions から clasp run で呼ぶ GAS 内検証の入口(doTest_ は名前が _ で終わる非公開関数のため API から呼べない)
 * NG が1件でもあれば例外を投げる。clasp run は例外でも終了コード0のため、CI 側は --json の error も見る
 */
function ciVerify() {
  const result = doTest_();
  if (result.ng > 0)
    throw new Error(`ciVerify: NG ${result.ng}件 (OK ${result.ok}件)。verify シートを確認してください`);
  return result;
}

function runVerifyCase_(
  ssId: string,
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
  testCase: VerifyCase,
  counts: VerifyCounts,
) {
  const startedAt = Date.now();
  try {
    const detail = testCase.run(ssId, sheet);
    counts.ok++;
    appendVerifyRow_(ssId, [
      new Date().toISOString(),
      testCase.name,
      'OK',
      `${detail}; elapsed=${Date.now() - startedAt}ms`,
    ]);
  } catch (error) {
    counts.ng++;
    appendVerifyRow_(ssId, [
      new Date().toISOString(),
      testCase.name,
      'NG',
      `${formatVerifyError_(error)}; elapsed=${Date.now() - startedAt}ms`,
    ]);
  }
}

function caseSaveKeepsRows_(ssId: string) {
  clearMain_(ssId);
  const input: VerifyHash[] = [
    { ID: '1', name: 'one', note: 'n1' },
    { ID: '2', name: 'two', note: 'n2' },
    { ID: '', name: 'blank', note: 'n3' },
    { ID: '4', name: 'four-a', note: 'n4' },
    { ID: '4', name: 'four-b', note: 'n5' },
  ];
  const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], input);
  const expected = input.map((hash, index) => ({ ...hash, name: `saved-${index + 1}` }));
  tbl.records.forEach((record, index) => { record.hash.name = expected[index].name; });
  tbl.save();

  const raw = readRawValues_(ssId);
  assertVerifyEqual_(raw.length - 1, 5, 'expected rows=5');
  assertRawTable_(raw, 1, ['ID', 'name', 'note'], expected);
  assertReloadMatches_(ssId, 'main!A1:ZZ', expected, [2, 3, 4, 5, 6]);
  return 'expected=5 rows in place; actual=5 rows in place';
}

function caseAppendPositionWithOffsetRows_(ssId: string) {
  clearMain_(ssId);
  valuesApi_().update(
    { values: [['title'], ['memo']] },
    ssId,
    'main!A1',
    { valueInputOption: 'RAW' },
  );
  const initial: VerifyHash[] = [
    { ID: '1', name: 'one', note: 'n1' },
    { ID: '2', name: 'two', note: 'n2' },
    { ID: '3', name: 'three', note: 'n3' },
  ];
  const appended: VerifyHash[] = [
    { ID: '4', name: 'four', note: 'n4' },
    { ID: '5', name: 'five', note: 'n5' },
  ];
  const tbl = resetVerifyTable_(ssId, 'main!A3:ZZ', ['ID', 'name', 'note'], initial);
  tbl.appendRecords(appended);

  const raw = readRawValues_(ssId);
  assertVerifyEqual_(rawCell_(raw, 1, 1), 'title', 'expected A1=title');
  assertVerifyEqual_(rawCell_(raw, 2, 1), 'memo', 'expected A2=memo');
  assertRawTable_(raw, 3, ['ID', 'name', 'note'], [...initial, ...appended]);
  assertReloadMatches_(ssId, 'main!A3:ZZ', [...initial, ...appended], [4, 5, 6, 7, 8]);
  return 'expected=append at rows 7-8 and titles preserved; actual=matched';
}

function caseAppendResizeGrid_(
  ssId: string,
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
) {
  clearMain_(ssId);
  shrinkRowsTo_(sheet, 12);
  try {
    const initial = makeVerifyRecords_(1, 8, 'initial');
    const appended = makeVerifyRecords_(9, 6, 'appended');
    const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], initial);
    tbl.appendRecords(appended);

    const raw = readRawValues_(ssId);
    assertRawTable_(raw, 1, ['ID', 'name', 'note'], [...initial, ...appended]);
    appended.forEach((hash, index) => {
      assertVerifyEqual_(rawCell_(raw, 10 + index, 1), hash.ID, `expected row ${10 + index} ID=${hash.ID}`);
    });
    assertVerifyTrue_(sheet.getMaxRows() >= 15, `expected maxRows>=15; actual=${sheet.getMaxRows()}`);
    assertReloadMatches_(ssId, 'main!A1:ZZ', [...initial, ...appended], makeRows_(2, 14));
    return `expected=6 rows at 10-15 and maxRows>=15; actual=maxRows ${sheet.getMaxRows()}`;
  } finally {
    ensureMinimumGrid_(sheet, 1000, 26);
  }
}

function caseResetSyncMatchesReload_(ssId: string) {
  clearMain_(ssId);
  const expected = makeVerifyRecords_(1, 4, 'reset-sync');
  const tbl = buildVerifyTable_(ssId, 'main!A1:ZZ', true);
  tbl.create(['ID', 'name', 'note']);
  tbl.resetTable(expected, { postWrite: 'sync' });

  const raw = readRawValues_(ssId);
  assertRawTable_(raw, 1, ['ID', 'name', 'note'], expected);
  assertMemoryMatchesReload_(ssId, 'main!A1:ZZ', tbl);
  return 'expected=sync memory equals reload; actual=matched';
}

function caseAppendSyncMatchesReload_(ssId: string) {
  clearMain_(ssId);
  const initial = makeVerifyRecords_(1, 3, 'initial');
  const appended = makeVerifyRecords_(4, 2, 'append-sync');
  const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], initial);
  tbl.appendRecords(appended, { postWrite: 'sync' });

  const raw = readRawValues_(ssId);
  assertRawTable_(raw, 1, ['ID', 'name', 'note'], [...initial, ...appended]);
  assertMemoryMatchesReload_(ssId, 'main!A1:ZZ', tbl);
  return 'expected=append sync memory equals reload; actual=matched';
}

function caseDeleteSyncMatchesReload_(ssId: string) {
  clearMain_(ssId);
  const initial = makeVerifyRecords_(1, 3, 'delete-sync');
  const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], initial);
  const target = tbl.findRecord('3');
  assertVerifyTrue_(target !== undefined, 'expected=findRecord(3) before delete; actual=undefined');
  tbl.deleteRecords([target], { postWrite: 'sync' });

  const raw = readRawValues_(ssId);
  assertVerifyEqual_(rawCell_(raw, 4, 1), '', 'expected deleted row 4 ID empty');
  assertVerifyEqual_(rawCell_(raw, 2, 1), '1', 'expected row 2 ID=1');
  assertVerifyEqual_(rawCell_(raw, 3, 1), '2', 'expected row 3 ID=2');
  assertVerifyTrue_(tbl.findRecord('3') === undefined, 'expected=findRecord(3) undefined after delete; actual=found');
  assertMemoryMatchesReload_(ssId, 'main!A1:ZZ', tbl);
  return 'expected=deleted key absent and remaining memory equals reload; actual=matched';
}

function caseUpdateNoloadingCompat_(ssId: string) {
  clearMain_(ssId);
  const initial = makeVerifyRecords_(1, 3, 'compat');
  const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], initial);
  tbl.updateRecords(
    [{ note: 'compat-updated' } as VerifyHash],
    [3],
    { noloading: true },
  );

  const raw = readRawValues_(ssId);
  assertVerifyEqual_(rawCell_(raw, 3, 3), 'compat-updated', 'expected C3=compat-updated');
  assertMemoryMatchesReload_(ssId, 'main!A1:ZZ', tbl);
  return 'expected=noloading true behaves as sync; actual=matched';
}

function caseUpdateRowsMovesPk_(ssId: string) {
  clearMain_(ssId);
  const initial: VerifyHash[] = [
    { ID: '1', name: 'one', note: 'n1' },
    { ID: '2', name: 'two', note: 'n2' },
  ];
  const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], initial);
  tbl.updateRecords(
    [{ ID: '2', name: 'moved' } as VerifyHash],
    [6],
    { postWrite: 'sync' },
  );

  const raw = readRawValues_(ssId);
  assertVerifyEqual_(rawCell_(raw, 6, 1), '2', 'expected A6=2');
  assertVerifyEqual_(rawCell_(raw, 6, 2), 'moved', 'expected B6=moved');
  assertVerifyEqual_(tbl.findRecord('2')?.row, 6, `expected memory row=6; actual=${tbl.findRecord('2')?.row}`);
  const reloaded = buildVerifyTable_(ssId, 'main!A1:ZZ');
  assertVerifyEqual_(reloaded.findRecord('2')?.row, 6, `expected reload row=6; actual=${reloaded.findRecord('2')?.row}`);
  return 'expected=key 2 written and indexed at row 6; actual=matched';
}

function casePartialHashPreservesColumns_(ssId: string) {
  clearMain_(ssId);
  const initial: VerifyHash[] = [
    { ID: '1', name: 'one', note: 'n1' },
    { ID: '2', name: 'two', note: 'keep-note' },
  ];
  const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], initial);
  tbl.updateRecords([{ name: 'only-name' } as VerifyHash], [3]);

  const raw = readRawValues_(ssId);
  assertVerifyEqual_(rawCell_(raw, 3, 1), '2', 'expected A3=2');
  assertVerifyEqual_(rawCell_(raw, 3, 2), 'only-name', 'expected B3=only-name');
  assertVerifyEqual_(rawCell_(raw, 3, 3), 'keep-note', 'expected C3=keep-note');
  const reloaded = buildVerifyTable_(ssId, 'main!A1:ZZ');
  assertVerifyEqual_(reloaded.findRecord('2')?.hash.note, 'keep-note', 'expected reload note=keep-note');
  return 'expected=ID and note preserved; actual=matched';
}

function caseDuplicateHeaderWritesFirstOnly_(ssId: string) {
  clearMain_(ssId);
  const initial: VerifyHash[] = [{ ID: '1', name: 'initial', note: 'n1' }];
  const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'name', 'note'], initial);
  valuesApi_().update(
    { values: [['left', 'right']] },
    ssId,
    'main!B2:C2',
    { valueInputOption: 'RAW' },
  );
  tbl.updateRecords([{ ID: '1', name: 'x' } as VerifyHash], [2]);

  const raw = readRawValues_(ssId);
  assertVerifyEqual_(rawCell_(raw, 2, 2), 'x', 'expected first name column=x');
  assertVerifyEqual_(rawCell_(raw, 2, 3), 'right', 'expected second name column=right');
  const reloaded = buildVerifyTable_(ssId, 'main!A1:ZZ');
  assertVerifyEqual_(reloaded.findRecord('1')?.hash.name, 'x', 'expected reload first name=x');
  return 'expected=first duplicate header updated only; actual=matched';
}

function caseRetryTransientRetries_(ssId: string) {
  clearMain_(ssId);
  const initial = makeVerifyRecords_(1, 1, 'retry-transient');
  const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], initial);
  let calls = 0;
  const result = tbl.retry(() => {
    calls++;
    if (calls < 3)
      throw new Error('Rate Limit Exceeded');
    return 'ok';
  });

  assertVerifyEqual_(result, 'ok', `expected result=ok; actual=${result}`);
  assertVerifyEqual_(calls, 3, `expected calls=3; actual=${calls}`);
  assertRawTable_(readRawValues_(ssId), 1, ['ID', 'name', 'note'], initial);
  assertReloadMatches_(ssId, 'main!A1:ZZ', initial, [2]);
  return 'expected=result ok and calls 3; actual=matched';
}

function caseRetryNonTransientThrowsOnce_(ssId: string) {
  clearMain_(ssId);
  const initial = makeVerifyRecords_(1, 1, 'retry-non-transient');
  const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], initial);
  let calls = 0;
  let thrown: unknown;
  try {
    tbl.retry(() => {
      calls++;
      throw new Error('Unable to parse range: foo');
    });
  } catch (error) {
    thrown = error;
  }

  assertVerifyTrue_(thrown instanceof Error, 'expected non-transient error; actual=no error');
  assertVerifyEqual_((thrown as Error).message, 'Unable to parse range: foo', 'expected parse error message');
  assertVerifyEqual_(calls, 1, `expected calls=1; actual=${calls}`);
  assertRawTable_(readRawValues_(ssId), 1, ['ID', 'name', 'note'], initial);
  assertReloadMatches_(ssId, 'main!A1:ZZ', initial, [2]);
  return 'expected=non-transient error after 1 call; actual=matched';
}

function caseRetryExplicitClasses_(ssId: string) {
  clearMain_(ssId);
  const initial = makeVerifyRecords_(1, 1, 'retry-class');
  const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], initial);
  let typeCalls = 0;
  let typeThrown: unknown;
  try {
    tbl.retry(() => {
      typeCalls++;
      throw new TypeError('x');
    }, { retryableErrors: [TypeError] });
  } catch (error) {
    typeThrown = error;
  }

  let normalCalls = 0;
  let normalThrown: unknown;
  try {
    tbl.retry(() => {
      normalCalls++;
      throw new Error('Rate Limit Exceeded');
    }, { retryableErrors: [TypeError] });
  } catch (error) {
    normalThrown = error;
  }

  assertVerifyTrue_(typeThrown instanceof TypeError, 'expected TypeError after retries; actual=different');
  assertVerifyEqual_(typeCalls, 3, `expected TypeError calls=3; actual=${typeCalls}`);
  assertVerifyTrue_(normalThrown instanceof Error, 'expected normal Error; actual=no error');
  assertVerifyEqual_(normalCalls, 1, `expected normal Error calls=1; actual=${normalCalls}`);
  assertRawTable_(readRawValues_(ssId), 1, ['ID', 'name', 'note'], initial);
  assertReloadMatches_(ssId, 'main!A1:ZZ', initial, [2]);
  return 'expected=TypeError 3 calls and normal Error 1 call; actual=matched';
}

function caseBulkUpdate2000Rows_(ssId: string) {
  clearMain_(ssId);
  const initial = makeVerifyRecords_(1, 2000, 'bulk');
  const tbl = resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], initial);
  const updates = initial.map((_, index) => ({ note: `updated-${index + 1}` } as VerifyHash));
  const rows = makeRows_(2, 2000);
  const startedAt = Date.now();
  tbl.updateRecords(updates, rows, { postWrite: 'sync' });
  const updateElapsed = Date.now() - startedAt;

  const raw = readRawValues_(ssId);
  assertVerifyEqual_(rawCell_(raw, 2, 3), 'updated-1', 'expected first note=updated-1');
  const tail = readValues_(ssId, 'main!A2001:C2001');
  assertVerifyEqual_(rawCell_(tail, 1, 3), 'updated-2000', 'expected 2000th note=updated-2000');
  assertMemoryMatchesReload_(ssId, 'main!A1:ZZ', tbl);
  assertVerifyEqual_(tbl.hashes.length, 2000, `expected hashes=2000; actual=${tbl.hashes.length}`);
  return `expected=2000 updated; actual=${tbl.hashes.length}; update=${updateElapsed}ms; mode=single request`;
}

function caseChunkedReadMatchesSingle_(ssId: string) {
  clearMain_(ssId);
  // 途中に完全な空行(行4・5・9)を含むデータ。行12〜30は空のまま(末尾の空行はAPIが省く)
  const blank: VerifyHash = { ID: '', name: '', note: '' };
  const input: VerifyHash[] = [
    { ID: '1', name: 'one', note: 'n1' },
    { ID: '2', name: 'two', note: 'n2' },
    blank,
    blank,
    { ID: '5', name: 'five', note: 'n5' },
    { ID: '6', name: 'six', note: 'n6' },
    { ID: '7', name: 'seven', note: 'n7' },
    blank,
    { ID: '9', name: 'nine', note: 'n9' },
    { ID: '10', name: 'ten', note: 'n10' },
  ];
  resetVerifyTable_(ssId, 'main!A1:C30', ['ID', 'name', 'note'], input);
  const single = buildVerifyTable_(ssId, 'main!A1:C30');
  const chunked = buildVerifyTable_(ssId, 'main!A1:C30', false, 7);

  assertVerifyEqual_(
    JSON.stringify(chunked.head),
    JSON.stringify(single.head),
    `expected head=${JSON.stringify(single.head)}; actual=${JSON.stringify(chunked.head)}`,
  );
  assertVerifyEqual_(
    JSON.stringify(chunked.hashes),
    JSON.stringify(single.hashes),
    `expected hashes=${JSON.stringify(single.hashes)}; actual=${JSON.stringify(chunked.hashes)}`,
  );
  assertVerifyEqual_(
    JSON.stringify(chunked.records.map((record) => record.row)),
    JSON.stringify(single.records.map((record) => record.row)),
    'expected chunked rows equal single rows',
  );
  assertVerifyEqual_(chunked.findRecord('10')?.row, 11, `expected key 10 at row 11; actual=${chunked.findRecord('10')?.row}`);
  return `expected=chunkRows 7 equals single read; actual=matched (${single.records.length} records)`;
}

function caseLazyAppendPosition_(ssId: string) {
  clearMain_(ssId);
  const initial = makeVerifyRecords_(1, 3, 'lazy-initial');
  resetVerifyTable_(ssId, 'main!A1:ZZ', ['ID', 'name', 'note'], initial);
  const first = makeVerifyRecords_(4, 2, 'lazy-first');
  const second = makeVerifyRecords_(6, 1, 'lazy-second');
  const tbl = buildVerifyTable_(ssId, 'main!A1:ZZ', true);
  tbl.appendRecords(first, { postWrite: 'skip' });
  tbl.appendRecords(second, { postWrite: 'skip' });

  const raw = readRawValues_(ssId);
  assertRawTable_(raw, 1, ['ID', 'name', 'note'], [...initial, ...first, ...second]);
  assertReloadMatches_(ssId, 'main!A1:ZZ', [...initial, ...first, ...second], [2, 3, 4, 5, 6, 7]);
  return 'expected=appended at rows 5-7 without loading; actual=matched';
}

function prepareVerifySheet_(ssId: string) {
  valuesApi_().batchClear({ ranges: ['verify!A:D'] }, ssId);
  valuesApi_().update(
    { values: [['timestamp', 'case', 'result', 'detail']] },
    ssId,
    'verify!A1:D1',
    { valueInputOption: 'RAW' },
  );
}

function appendVerifyRow_(ssId: string, values: (string | number)[]) {
  withQuotaRetry_(() => valuesApi_().append(
    { values: [values] },
    ssId,
    'verify!A:D',
    { valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' },
  ));
}

function clearMain_(ssId: string) {
  withQuotaRetry_(() => valuesApi_().batchClear({ ranges: ['main!A1:ZZ'] }, ssId));
}

function buildVerifyTable_(ssId: string, range: string, noloading = false, chunkRows?: number) {
  return buildTable<VerifyHeader, VerifyRow, VerifyHash>(range, 'ID', { ssId, noloading, chunkRows });
}

/**
 * 検証テーブルの初期状態を生の Sheets API 1 回で作る(書き込みクォータ節約のため create/resetTable は使わない。
 * create/resetTable 自体は reset_sync_matches_reload で検証する)
 */
function resetVerifyTable_(
  ssId: string,
  range: string,
  head: VerifyHeader[],
  records: VerifyHash[],
) {
  const values = [head as string[], ...records.map((record) => head.map((header) => record[header]))];
  valuesApi_().update(
    { values },
    ssId,
    range.split(':')[0],
    { valueInputOption: 'RAW' },
  );
  return buildVerifyTable_(ssId, range);
}

/** 書き込みクォータ超過(Write requests per minute)なら 61 秒待って 1 回だけやり直す */
function withQuotaRetry_<T>(callback: () => T): T {
  try {
    return callback();
  } catch (error) {
    if (!(error instanceof Error) || !/quota/i.test(error.message))
      throw error;
    Utilities.sleep(61000);
    return callback();
  }
}

function readRawValues_(ssId: string) {
  return readValues_(ssId, 'main!A1:Z50');
}

function readValues_(ssId: string, range: string) {
  const response = valuesApi_().get(ssId, range, { valueRenderOption: 'FORMATTED_VALUE' });
  return (response.values || []).map((row) => row.map((value) => value === undefined ? '' : String(value)));
}

function rawCell_(values: string[][], row: number, column: number) {
  return values[row - 1]?.[column - 1] || '';
}

function assertRawTable_(
  raw: string[][],
  headRow: number,
  head: VerifyHeader[],
  expected: VerifyHash[],
) {
  head.forEach((header, index) => {
    assertVerifyEqual_(rawCell_(raw, headRow, index + 1), header, `expected header ${index + 1}=${header}`);
  });
  expected.forEach((hash, recordIndex) => {
    head.forEach((header, columnIndex) => {
      assertVerifyEqual_(
        rawCell_(raw, headRow + 1 + recordIndex, columnIndex + 1),
        hash[header],
        `expected row ${headRow + 1 + recordIndex} ${header}=${hash[header]}`,
      );
    });
  });
}

function assertReloadMatches_(
  ssId: string,
  range: string,
  expectedHashes: VerifyHash[],
  expectedRows: number[],
) {
  const reloaded = buildVerifyTable_(ssId, range);
  assertVerifyEqual_(
    JSON.stringify(reloaded.hashes),
    JSON.stringify(expectedHashes),
    `expected reload hashes=${JSON.stringify(expectedHashes)}; actual=${JSON.stringify(reloaded.hashes)}`,
  );
  assertVerifyEqual_(
    JSON.stringify(reloaded.records.map((record) => record.row)),
    JSON.stringify(expectedRows),
    `expected reload rows=${JSON.stringify(expectedRows)}; actual=${JSON.stringify(reloaded.records.map((record) => record.row))}`,
  );
}

function assertMemoryMatchesReload_(ssId: string, range: string, tbl: VerifyTable) {
  const reloaded = buildVerifyTable_(ssId, range);
  assertVerifyEqual_(
    JSON.stringify(tbl.hashes),
    JSON.stringify(reloaded.hashes),
    `expected memory hashes=${JSON.stringify(reloaded.hashes)}; actual=${JSON.stringify(tbl.hashes)}`,
  );
  assertVerifyEqual_(
    JSON.stringify(tbl.records.map((record) => record.row)),
    JSON.stringify(reloaded.records.map((record) => record.row)),
    `expected memory rows=${JSON.stringify(reloaded.records.map((record) => record.row))}; actual=${JSON.stringify(tbl.records.map((record) => record.row))}`,
  );
}

function makeVerifyRecords_(startId: number, count: number, prefix: string) {
  const records: VerifyHash[] = [];
  for (let index = 0; index < count; index++) {
    const id = startId + index;
    records.push({ ID: String(id), name: `${prefix}-name-${id}`, note: `${prefix}-note-${id}` });
  }
  return records;
}

function makeRows_(startRow: number, count: number) {
  const rows: number[] = [];
  for (let index = 0; index < count; index++)
    rows.push(startRow + index);
  return rows;
}

function shrinkRowsTo_(sheet: GoogleAppsScript.Spreadsheet.Sheet, rows: number) {
  const maxRows = sheet.getMaxRows();
  if (maxRows > rows)
    sheet.deleteRows(rows + 1, maxRows - rows);
}

function ensureMinimumGrid_(
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
  minimumRows: number,
  minimumColumns: number,
) {
  const maxRows = sheet.getMaxRows();
  if (maxRows < minimumRows)
    sheet.insertRowsAfter(maxRows, minimumRows - maxRows);
  const maxColumns = sheet.getMaxColumns();
  if (maxColumns < minimumColumns)
    sheet.insertColumnsAfter(maxColumns, minimumColumns - maxColumns);
}

function restoreMain_(
  ssId: string,
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
) {
  ensureMinimumGrid_(sheet, 1000, 26);
  clearMain_(ssId);
  const tbl = buildTable<RestoreHeader, RestoreRow, RestoreHash>(
    'main!A1:ZZ',
    'ID',
    { ssId, noloading: true },
  );
  tbl.create(['ID', 'foo']);
  tbl.resetTable([
    { ID: '101', foo: 'test' },
    { ID: '102', foo: 'updated' },
    { ID: '1004', foo: 'appended' },
  ]);
}

function valuesApi_() {
  const api = Sheets!.Spreadsheets?.Values;
  if (!api)
    throw new Error('Sheets.Spreadsheets.Values is unavailable');
  return api;
}

function assertVerifyTrue_(condition: boolean, detail: string): asserts condition {
  if (!condition)
    throw new Error(detail);
}

function assertVerifyEqual_<T>(actual: T, expected: T, detail: string) {
  if (actual !== expected)
    throw new Error(`${detail}; actual=${String(actual)}`);
}

function formatVerifyError_(error: unknown) {
  if (error instanceof Error) {
    const stackTop = (error.stack || '').split('\n')[0] || '(no stack)';
    return `message=${error.message}; stack=${stackTop}`;
  }
  return `message=${String(error)}; stack=(no stack)`;
}
