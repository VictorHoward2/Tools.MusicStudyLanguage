import dataset from '../data/hsk-levels.json' with { type: 'json' }
import { toSimplified } from './lesson.js'

const { words, parts } = dataset
const vietnamese = {
  adjective: 'tính từ',
  adverb: 'trạng từ',
  auxiliary: 'trợ từ',
  conjunction: 'liên từ',
  correlative: 'từ hô ứng',
  distinguishing: 'từ phân biệt',
  interjection: 'thán từ',
  measure: 'lượng từ',
  noun: 'danh từ',
  numeral: 'số từ',
  onomatopoeia: 'từ tượng thanh',
  particle: 'trợ từ',
  prefix: 'tiền tố',
  preposition: 'giới từ',
  pronoun: 'đại từ',
  suffix: 'hậu tố',
  verb: 'động từ',
}

export function lookupHsk(word) {
  if (typeof word !== 'string') return null
  const spelling = word.trim().normalize('NFC')
  const key = Object.hasOwn(words, spelling) ? spelling : toSimplified(spelling)
  if (!Object.hasOwn(words, key)) return null
  const [current, previous, ...partIds] = words[key]
  const types = [...new Set(partIds.map(id => vietnamese[parts[id]]).filter(Boolean))]
  return { current: current || null, previous: previous || null, types }
}

export function hskBand(level) {
  return level === 7 ? '7–9' : level ? String(level) : ''
}
