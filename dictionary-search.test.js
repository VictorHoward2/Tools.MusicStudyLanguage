import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCedict, parseVietnameseWiktionary } from './dictionary-data.js'
import { buildDictionarySearch, dictionarySearchOptions } from './dictionary-search.js'

const search = await buildDictionarySearch({
  dictionary: parseCedict(`銀行 银行 [yin2 hang2] /bank/
愛 爱 [ai4] /to love/
安静 安静 [an1 jing4] /quiet/peaceful/
龍 龙 [long2] /dragon/
女兒 女儿 [nu:3 er2] /daughter/`),
  vietDirect: parseVietnameseWiktionary(JSON.stringify({ word: '河水', forms: [], meanings: ['nước sông'] })),
  vietViaEnglish: parseCedict('銀行 银行 [yin2 hang2] /ngân hàng/'),
  hskWords: { 爱: [1, 1], 安静: [3, 2], 银行: [2, 3], 女儿: [1, 1], 龙: [7, 0] },
})

const find = params => search(dictionarySearchOptions(params))

test('finds both scripts, tone-marked and numbered pinyin, and accent-folded meanings', () => {
  for (const q of ['银行', '銀行', 'yin2 hang2', 'yínháng', 'ngan hang', 'bank']) {
    const [entry] = find({ q }).items
    assert.equal(entry.text, '银行')
    assert.equal(entry.traditional, '銀行')
    assert.equal(entry.pinyin, 'yín háng')
    assert.equal(entry.gloss, 'ngân hàng')
  }
  assert.equal(find({ q: 'nv3 er2' }).items[0].text, '女儿')
  assert.equal(find({ q: 'nước sông' }).items[0].text, '河水')
  assert.equal(find({ q: '设下' }).items[0].text, '设下')
})

test('filters and sorts within the selected HSK standard, leaving unclassified words last', () => {
  assert.equal(find({ edition: '3', level: '2' }).items[0].text, '银行')
  assert.equal(find({ edition: '2', level: '2' }).items[0].text, '安静')
  assert.deepEqual(find({ edition: '3', level: '7' }).items.map(entry => entry.text), ['龙'])
  const ascending = find({ sort: 'hsk-asc' }).items.map(entry => entry.level)
  const descending = find({ sort: 'hsk-desc' }).items.map(entry => entry.level)
  assert.equal(ascending[0], 1)
  assert.equal(descending[0], 7)
  assert.equal(ascending.at(-1), 0)
  assert.equal(descending.at(-1), 0)
  assert.equal(dictionarySearchOptions({ edition: '2', level: '7' }), null)
  assert.equal(dictionarySearchOptions({ page: '0' }), null)
})

test('keeps pagination bounded and returns distinct pages with a stable sort', () => {
  const options = { sort: 'pinyin-asc', level: '0' }
  const first = find(options)
  const second = find({ ...options, page: '2' })
  assert.equal(first.items.length, 20)
  assert.equal(second.page, 2)
  assert.ok(second.items.every(entry => !first.items.some(previous => previous.text === entry.text)))
  assert.equal(find({ ...options, page: '999999' }).page, first.pages)
})
