import { pinyin } from 'pinyin-pro'
import { Converter } from 'opencc-js/t2cn'

const simplify = Converter({ from: 't', to: 'cn' })

function reading(text) {
  return pinyin(simplify(text), { type: 'all' }).filter(item => item.isZh).map(item => item.pinyin)
}

export function pronunciationMatch(target, heard) {
  const expected = reading(target)
  const actual = reading(heard)
  if (!expected.length || !actual.length) return null
  let row = Array.from({ length: actual.length + 1 }, (_, i) => i)
  for (let i = 0; i < expected.length; i++) {
    const next = [i + 1]
    for (let j = 0; j < actual.length; j++) {
      next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + Number(expected[i] !== actual[j])))
    }
    row = next
  }
  const normalizeHan = text => (simplify(text).match(/\p{Script=Han}/gu) ?? []).join('')
  return {
    score: Math.round(100 * (1 - row.at(-1) / Math.max(expected.length, actual.length))),
    expected: expected.join(' '),
    actual: actual.join(' '),
    exactText: normalizeHan(target) === normalizeHan(heard),
  }
}
