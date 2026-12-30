import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lookupVietnamese, parseCedict, parseVietnameseWiktionary } from './dictionary-data.js'

const englishPivot = parseCedict(`# CVDICT fixture
銀行 银行 [yin2 hang2] /ngân hàng/
傳感器 传感器 [chuan2 gan3 qi4] /cảm biến/thiết bị chuyển đổi/
`)
const direct = parseVietnameseWiktionary(JSON.stringify({
  word: '銀行', forms: ['银行'], meanings: ['Ngân hàng.'],
}))

test('prefers Vietnamese definitions linked directly to the Chinese entry', () => {
  assert.deepEqual(lookupVietnamese('银行', direct, englishPivot), {
    source: 'wiktionary', entries: [{ word: '銀行', meanings: ['Ngân hàng.'] }],
  })
  assert.equal(lookupVietnamese('銀行', direct, englishPivot).source, 'wiktionary')
})

test('marks English-pivot definitions separately and indexes both scripts', () => {
  for (const word of ['傳感器', '传感器']) {
    const result = lookupVietnamese(word, direct, englishPivot)
    assert.equal(result.source, 'cvdict')
    assert.deepEqual(result.entries[0].meanings, ['cảm biến', 'thiết bị chuyển đổi'])
  }
  assert.equal(lookupVietnamese('自造無詞條', direct, englishPivot), null)
})
