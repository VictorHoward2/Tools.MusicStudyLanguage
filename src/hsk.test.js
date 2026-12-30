import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hskBand, lookupHsk } from './hsk.js'

test('returns each edition and vocabulary type for the complete word', () => {
  assert.deepEqual(lookupHsk('說話'), { current: 1, previous: 2, types: ['động từ'] })
  assert.deepEqual(lookupHsk('朋友'), { current: 1, previous: 1, types: ['danh từ'] })
  assert.deepEqual(lookupHsk('月光'), { current: 6, previous: null, types: ['danh từ'] })
  assert.equal(lookupHsk('朋友月光'), null)
})

test('preserves multiple parts of speech and the combined advanced band', () => {
  assert.deepEqual(lookupHsk('安靜')?.types, ['tính từ', 'động từ'])
  assert.deepEqual(lookupHsk('研究')?.types, ['danh từ', 'động từ'])
  assert.equal(hskBand(lookupHsk('謠言')?.current), '7–9')
})
