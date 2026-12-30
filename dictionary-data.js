import { Converter } from 'opencc-js/t2cn'

const simplify = Converter({ from: 't', to: 'cn' })

export function parseCedict(text) {
  const index = new Map()
  for (const row of text.split('\n')) {
    const entry = /^([^\s]+) ([^\s]+) \[{1,2}([^\]]+)\]{1,2} \/(.+)\/$/.exec(row.trim())
    if (!entry) continue
    const [, traditional, simplified, reading, meanings] = entry
    const item = { traditional, simplified, reading, meanings: meanings.split('/').map(meaning => meaning.trim()).filter(Boolean) }
    for (const spelling of new Set([traditional, simplified])) {
      if (!index.has(spelling)) index.set(spelling, [])
      index.get(spelling).push(item)
    }
  }
  return index
}

export function parseVietnameseWiktionary(text) {
  const index = new Map()
  for (const line of text.split('\n')) {
    if (!line) continue
    const { word, forms, meanings } = JSON.parse(line)
    const entry = { word, meanings }
    for (const spelling of new Set([word, ...forms, simplify(word)])) {
      if (!index.has(spelling)) index.set(spelling, [])
      const choices = index.get(spelling)
      if (!choices.some(item => item.word === word && item.meanings.join('\n') === meanings.join('\n'))) choices.push(entry)
    }
  }
  return index
}

export function lookupVietnamese(word, direct, viaEnglish) {
  const simplified = simplify(word)
  const translated = viaEnglish.get(word) ?? viaEnglish.get(simplified)
  if (translated?.length) return { source: 'cvdict', entries: translated.slice(0, 8) }
  const wiktionary = direct.get(word) ?? direct.get(simplified)
  if (wiktionary?.length) return { source: 'wiktionary', entries: wiktionary.slice(0, 4) }
  return null
}
