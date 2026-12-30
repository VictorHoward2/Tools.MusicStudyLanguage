import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dictionaryParts } from './dictionary-parts.js'
import { localGlossFor } from './src/lesson.js'

const dictionary = new Map(['设', '下', '設', '朋友', '小', '小朋友', '好', '好友', '着'].map(word => [
  word, [{ meanings: [word] }],
]))

test('splits an unlisted phrase into complete dictionary entries and leaves an exact entry intact', () => {
  assert.deepEqual(dictionaryParts('設下', dictionary).map(part => part.word), ['設', '下'])
  assert.deepEqual(dictionaryParts('小朋友好', dictionary).map(part => part.word), ['小朋友', '好'])
  assert.deepEqual(dictionaryParts('小朋友', dictionary), [])
  assert.deepEqual(dictionaryParts('小朋友了', dictionary), [])
  assert.deepEqual(dictionaryParts('小朋友123', dictionary), [])
})

test('the supplement explains 设下 in simplified and traditional writing', () => {
  assert.equal(localGlossFor('设下')?.[0], 'cụm động từ')
  assert.deepEqual(localGlossFor('設下'), localGlossFor('设下'))
})
