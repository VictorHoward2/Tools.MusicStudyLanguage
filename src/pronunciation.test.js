import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pronunciationMatch } from './pronunciation.js'

test('compares spoken text without penalizing punctuation or traditional spelling', () => {
  assert.equal(pronunciationMatch('銀行，我来了。', '银行我来了').score, 100)
  assert.equal(pronunciationMatch('你好', '你好。').exactText, true)
  assert.equal(pronunciationMatch('他', '她').score, 100)
  assert.equal(pronunciationMatch('他', '她').exactText, false)
  assert.equal(pronunciationMatch('你', '好').score, 0)
  assert.equal(pronunciationMatch('你好，我来了', '你好来了').score, 80)
  assert.equal(pronunciationMatch('你好', 'silence'), null)
})
