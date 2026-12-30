import { setImmediate } from 'node:timers/promises'
import { convert, pinyin } from 'pinyin-pro'
import { hasHan, localGlossFor, localGlossWords, toSimplified } from './src/lesson.js'

const pageSize = 20
const sorts = new Set(['relevance', 'hsk-asc', 'hsk-desc', 'pinyin-asc', 'pinyin-desc', 'length-asc', 'length-desc'])
const fold = text => text.toLowerCase().normalize('NFD').replace(/\p{Mark}/gu, '').replaceAll('đ', 'd').replace(/\s+/g, ' ').trim()
const pinyinKey = text => fold(text.toLowerCase().replace(/u:|u\u0308|ü/g, 'v')).replace(/[\s'’·.-]|[0-5](?!\d)/g, '')
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0

export function dictionarySearchOptions(params) {
  const { q = '', edition = '3', level = 'all', sort = 'relevance', page = '1' } = params
  if (typeof q !== 'string' || [...q].length > 80 || !['2', '3'].includes(edition) ||
    (level !== 'all' && (typeof level !== 'string' || !/^[0-7]$/.test(level) || (edition === '2' && level === '7'))) ||
    !sorts.has(sort) || typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page)) return null
  return { q: q.trim(), edition, level, sort, page: Number(page) }
}

export async function buildDictionarySearch({ dictionary, vietDirect, vietViaEnglish, hskWords }) {
  const words = new Set([...Object.keys(hskWords), ...localGlossWords])
  for (const source of [dictionary, vietViaEnglish]) {
    for (const [spelling, entries] of source) {
      if (entries.some(entry => entry.simplified === spelling)) words.add(spelling)
    }
  }
  for (const [spelling, entries] of vietDirect) {
    if (entries.some(entry => entry.word === spelling)) words.add(toSimplified(spelling))
  }

  const rows = []
  for (const word of words) {
    const length = [...word].length
    if (!hasHan(word) || length > 40) continue
    const english = dictionary.get(word) ?? []
    const vietnamese = vietViaEnglish.get(word) ?? vietDirect.get(word) ?? []
    const local = localGlossFor(word)?.[1]
    const readings = [...new Set([...english, ...vietnamese].map(entry => entry.reading).filter(Boolean))]
    if (!readings.length) readings.push(pinyin(word, { toneType: 'num' }))
    const aliases = [...new Set([...english, ...vietnamese].map(entry => entry.traditional ?? entry.word))]
      .filter(alias => alias && alias !== word)
    const viMeanings = local ?? vietnamese.flatMap(entry => entry.meanings)
    const enMeanings = english.flatMap(entry => entry.meanings)
    rows.push({
      word, aliases, length, reading: readings[0], pinyinKeys: readings.map(pinyinKey),
      vietnamese: Boolean(viMeanings.length), gloss: viMeanings[0] ?? enMeanings[0] ?? '',
      meaningKey: fold([...viMeanings, ...enMeanings].join(' | ')), levels: hskWords[word] ?? [0, 0],
    })
    if (rows.length % 4000 === 0) await setImmediate()
  }
  const byPinyin = (a, b) => compare(a.pinyinKeys[0], b.pinyinKeys[0]) || compare(a.word, b.word)
  rows.sort(byPinyin)

  return ({ q, edition, level, sort, page }) => {
    const standard = edition === '3' ? 0 : 1
    const query = fold(q)
    const roman = pinyinKey(q)
    const chinese = hasHan(q) ? toSimplified(q) : ''
    const hskLevel = row => row.levels[standard] || 0
    const matches = []
    for (const row of rows) {
      if (level !== 'all' && hskLevel(row) !== Number(level)) continue
      let rank = 0
      if (query) {
        if (chinese) {
          if (row.word === q || row.aliases.includes(q)) rank = 0
          else if (row.word === chinese) rank = 1
          else if (row.word.startsWith(chinese) || row.aliases.some(alias => alias.startsWith(q))) rank = 2
          else if (row.word.includes(chinese) || row.aliases.some(alias => alias.includes(q))) rank = 3
          else continue
        } else if (roman && row.pinyinKeys.includes(roman)) rank = 0
        else if (roman && row.pinyinKeys.some(reading => reading.startsWith(roman))) rank = 1
        else if (row.meaningKey.includes(query)) rank = 2
        else continue
      }
      matches.push({ row, rank })
    }

    const byHsk = (a, b, direction) => {
      const first = hskLevel(a), second = hskLevel(b)
      return first && second ? direction * (first - second) : Number(!first) - Number(!second)
    }
    const order = {
      relevance: (a, b) => a.rank - b.rank || byHsk(a.row, b.row, 1),
      'hsk-asc': (a, b) => byHsk(a.row, b.row, 1),
      'hsk-desc': (a, b) => byHsk(a.row, b.row, -1),
      'pinyin-asc': () => 0,
      'pinyin-desc': (a, b) => byPinyin(b.row, a.row),
      'length-asc': (a, b) => a.row.length - b.row.length,
      'length-desc': (a, b) => b.row.length - a.row.length,
    }
    matches.sort(order[sort])
    const total = matches.length
    const pages = Math.max(1, Math.ceil(total / pageSize))
    const current = Math.min(page, pages)
    const items = matches.slice((current - 1) * pageSize, current * pageSize).map(({ row }) => ({
      text: row.word, traditional: row.aliases[0] ?? '', pinyin: convert(row.reading.replaceAll('u:', 'v')).replaceAll('v', 'ü'),
      gloss: row.gloss.slice(0, 160), vietnamese: row.vietnamese, level: hskLevel(row),
    }))
    return { items, total, page: current, pages }
  }
}
