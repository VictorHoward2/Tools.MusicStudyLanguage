import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseLyrics, parseYouTube, sample, tokensFor } from './lesson.js'

test('extracts only valid YouTube video IDs on supported hosts', () => {
  const id = 'ab_cd-12345'
  for (const url of [`youtu.be/${id}?si=test`, `https://m.youtube.com/watch?v=${id}&t=30`, `https://www.youtube.com/shorts/${id}`]) assert.equal(parseYouTube(url), id)
  for (const url of [`https://youtube.com.example.org/watch?v=${id}`, `https://example.org/?v=${id}`, 'youtube.com/watch?v=short', '']) assert.equal(parseYouTube(url), null)
})

test('preserves order and context of the original text while generating pinyin', () => {
  assert.equal(tokensFor(sample.lines[0])[0].pinyin, 'yuè guāng')
  const text = '銀行在這裡，請等一等！'
  const tokens = tokensFor({ text })
  assert.equal(tokens.map(token => token.text).join(''), text)
  assert.equal(tokens.find(token => token.text === '銀行').pinyin, 'yín háng')
})

test('parses manual lyrics and keeps only lines with Han characters', () => {
  assert.deepEqual(parseLyrics('Title\r\n月光。你好！\n\n晚風'), [
    { text: '月光。' }, { text: '你好！' }, { text: '晚風' },
  ])
})

test('parses timestamped cues, preserving timing and ignoring invalid blocks', () => {
  const vtt = '\uFEFFWEBVTT\r\n\r\nNOTE 說明\r\n\r\n00:05.100 --> 00:08.500 align:start\r\n<c>晚風</c>&nbsp;吹過\r\n\r\na\r\n00:01.000 --> 00:03.000\r\n月光\r\n\r\n00:10.000 --> 00:09.000\r\n錯誤'
  assert.deepEqual(parseLyrics(vtt), [{ text: '月光', start: 1, end: 3 }, { text: '晚風 吹過', start: 5.1, end: 8.5 }])
  assert.deepEqual(parseLyrics('1\n00:00:02,000 --> 00:00:04,500\n你好', true), [{ text: '你好', start: 2, end: 4.5 }])
  assert.deepEqual(parseLyrics('只有一行', true), [])
})
