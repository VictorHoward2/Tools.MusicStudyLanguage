import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import express from 'express'
import {
  detectScript,
  extractLyrics,
  extractTranslationCandidates,
  lyricsRoutes,
  normalizeSearchResults,
  validateLyricsQuery,
  validateTrackId,
} from './lyrics-search.js'

test('validates lyrics queries and LRCLIB track IDs', () => {
  assert.equal(validateLyricsQuery('  十年人间  '), '十年人间')
  assert.equal(validateLyricsQuery(''), null)
  assert.equal(validateLyricsQuery('   '), null)
  assert.equal(validateLyricsQuery('a'.repeat(121)), null)
  assert.equal(validateLyricsQuery(123), null)

  assert.equal(validateTrackId('26629371'), '26629371')
  assert.equal(validateTrackId(26629371), '26629371')
  assert.equal(validateTrackId('0'), null)
  assert.equal(validateTrackId('12abc'), null)
  assert.equal(validateTrackId('../etc'), null)
})

test('detects simplified vs traditional Chinese text', () => {
  assert.equal(detectScript('月光轻轻落在河面上\n晚风吹过安静的小路'), 'simplified')
  assert.equal(detectScript('時間設下的迷藏\n肆意流淌'), 'traditional')
  assert.equal(detectScript('hello world'), 'unknown')
})

test('filters, deduplicates, and sorts LRCLIB search results', () => {
  const sampleItems = [
    { id: 1, trackName: 'Instrumental', artistName: 'A', instrumental: true, syncedLyrics: '[00:01.00]月光' },
    { id: 2, trackName: 'English Only', artistName: 'B', plainLyrics: 'Moonlight over the river' },
    { id: 3, trackName: '十年人间', artistName: '李常超', duration: 277, plainLyrics: '月光\n晚风\n远方' },
    { id: 4, trackName: '十年人间 (cut)', artistName: '李常超', duration: 120, syncedLyrics: '[00:26.00]月光\n[00:32.00]晚风' },
    { id: 5, trackName: '十年人间', artistName: '李常超', duration: 277, syncedLyrics: '[00:26.00]月光\n[00:32.00]晚风' },
    { id: 6, trackName: '盗墓笔记·十年人间', artistName: '郭聪明', duration: 276, syncedLyrics: '[00:30.00]月光\n[00:33.00]晚风\n[00:36.00]远方' },
    { id: 7, trackName: '十年人间', artistName: '李常超', duration: 277, syncedLyrics: '[00:26.00]月光\r\n[00:32.00]晚风' },
  ]
  const results = normalizeSearchResults(sampleItems, '十年人间')
  assert.deepEqual(results.map(item => item.id), ['5', '3', '6', '4'])
  assert.equal(results[0].duration, 277)
  assert.equal(results[0].hasSynced, true)
  assert.equal(results[0].lineCount, 2)
  assert.equal(results[1].hasSynced, false)
})

test('keeps an exact plain match ahead of timed results and retains different tracks with a shared opening', () => {
  const exact = { id: 90, trackName: '山路', artistName: 'A', duration: 120, plainLyrics: '月光\n山路' }
  const sameOpening = { ...exact, id: 91, trackName: '山風', duration: 180, plainLyrics: '月光\n山風' }
  const synced = Array.from({ length: 12 }, (_, i) => ({
    id: i + 1, trackName: `另一首${i}`, artistName: 'A', syncedLyrics: '[00:01.00]月光',
  }))
  const results = normalizeSearchResults([exact, sameOpening, ...synced], '山路')
  assert.equal(results[0].id, '90')
  assert.deepEqual(normalizeSearchResults([exact, sameOpening], '山路').map(item => item.id), ['90', '91'])
})

test('filters Kana and Hangul without dropping Chinese lines with shared punctuation', () => {
  const japanese = { id: 43, plainLyrics: '明日の空へ行こう。' }
  const korean = { id: 44, syncedLyrics: '[00:02.00]漢字 한글' }
  const hanText = { id: 45, plainLyrics: '月光、河水。' }
  assert.deepEqual(normalizeSearchResults([japanese, korean, hanText], '').map(item => item.id), ['45'])
  assert.equal(extractLyrics(japanese), null)
  assert.equal(extractLyrics(korean), null)
  assert.equal(extractLyrics({ ...hanText, syncedLyrics: '没有歌词时间' }).format, 'plain')
})

test('extracts synced lyrics when present and falls back to plain lyrics', () => {
  assert.deepEqual(extractLyrics({
    id: 10, trackName: 'Song', artistName: 'Singer', duration: 200.4,
    syncedLyrics: '[00:01.00]你好\n[00:03.00]世界', plainLyrics: '你好\n世界',
  }), {
    id: '10', trackName: 'Song', artistName: 'Singer', albumName: '', duration: 200,
    format: 'lrc', lyrics: '[00:01.00]你好\n[00:03.00]世界', script: 'simplified', source: 'lrclib',
  })
  assert.equal(extractLyrics({ id: 11, plainLyrics: '你好\n世界' }).format, 'plain')
  assert.equal(extractLyrics({ id: 12, instrumental: true, syncedLyrics: '[00:01.00]你好' }), null)
  assert.equal(extractLyrics({ id: 13, plainLyrics: 'No Han characters' }), null)
})

test('extracts clean Chinese translation candidates from MyMemory responses', () => {
  assert.deepEqual(extractTranslationCandidates({
    responseStatus: 200,
    responseData: { translatedText: '“十年人间。”' },
    matches: [
      { translation: '十年人间', quality: 74, match: 0.97 },
      { translation: '人间十年', quality: 70, match: 0.85 },
      { translation: 'ignored low quality', quality: 0, match: 0.95 },
      { translation: '“十年？', quality: 74, match: 0.65 },
    ],
  }), ['十年人间', '人间十年'])
  assert.deepEqual(extractTranslationCandidates({
    responseStatus: 429,
    responseData: { translatedText: '十年人间' },
  }), [])
})

test('auto-translates non-Chinese queries when LRCLIB returns no direct results', async () => {
  const seen = []
  let translationFailed = false
  const fakeFetch = async url => {
    seen.push(url)
    if (url.includes('mymemory.translated.net')) {
      if (url.includes(encodeURIComponent('Fail Translate')) && !translationFailed) {
        translationFailed = true
        return new Response('', { status: 500 })
      }
      if (url.includes(encodeURIComponent('No Match'))) {
        return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: '不存在的歌' }, matches: [] }))
      }
      return new Response(JSON.stringify({
        responseStatus: 200,
        responseData: { translatedText: '十年人间' },
        matches: [{ translation: '人间十年', quality: 70, match: 0.85 }],
      }))
    }
    if (url.includes('/search?q=' + encodeURIComponent('十年人间'))) {
      return new Response(JSON.stringify([
        { id: 26629371, trackName: '十年人间', artistName: '李常超', duration: 277, syncedLyrics: '[00:26.00]光' },
      ]))
    }
    return new Response(JSON.stringify([]))
  }

  const app = express()
  app.use('/api/lyrics', lyricsRoutes({ fetchImpl: fakeFetch }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}/api/lyrics`
  try {
    const vn = await (await fetch(`${base}/search?q=${encodeURIComponent('Mười Năm Nhân Gian')}`)).json()
    assert.equal(vn.translatedQuery, '十年人间')
    assert.equal(vn.results[0].id, '26629371')

    const miss = await (await fetch(`${base}/search?q=${encodeURIComponent('No Match')}`)).json()
    assert.equal(miss.translatedQuery, '不存在的歌')
    assert.deepEqual(miss.results, [])

    const retryUrl = `${base}/search?q=${encodeURIComponent('Fail Translate')}`
    const fallback = await fetch(retryUrl)
    assert.equal(fallback.status, 503)
    assert.deepEqual(await fallback.json(), { error: 'translation-unavailable' })
    const recovered = await (await fetch(retryUrl)).json()
    assert.equal(recovered.results[0].id, '26629371')

    const beforeHan = seen.filter(u => u.includes('mymemory')).length
    await fetch(`${base}/search?q=${encodeURIComponent('没有的歌')}`)
    assert.equal(seen.filter(u => u.includes('mymemory')).length, beforeHan)
  } finally {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
})

test('lyrics proxy routes validate input, cache responses, and handle upstream errors', async () => {
  let calls = 0
  const fakeFetch = async url => {
    calls++
    if (url.includes('/search?q=')) {
      return new Response(JSON.stringify([
        { id: 99, trackName: '月光', artistName: 'Tester', duration: 180, syncedLyrics: '[00:05.00]月光落在河面上' },
      ]), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    if (url.endsWith('/get/99')) {
      return new Response(JSON.stringify({
        id: 99, trackName: '月光', artistName: 'Tester', duration: 180, syncedLyrics: '[00:05.00]月光落在河面上',
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    if (url.endsWith('/get/404')) return new Response('', { status: 404 })
    if (url.endsWith('/get/422')) {
      return new Response(JSON.stringify({ id: 422, plainLyrics: 'English only' }), { status: 200 })
    }
    return new Response('', { status: 500 })
  }

  const app = express()
  app.use('/api/lyrics', lyricsRoutes({ fetchImpl: fakeFetch }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}/api/lyrics`
  try {
    assert.equal((await fetch(`${base}/search?q=`)).status, 400)
    assert.equal((await fetch(`${base}/abc`)).status, 400)

    const firstSearch = await (await fetch(`${base}/search?q=${encodeURIComponent('月光')}`)).json()
    const cachedSearch = await (await fetch(`${base}/search?q=${encodeURIComponent('月光')}`)).json()
    assert.equal(firstSearch.results.length, 1)
    assert.equal(firstSearch.results[0].id, '99')
    assert.deepEqual(cachedSearch, firstSearch)
    assert.equal(calls, 1)

    const track = await (await fetch(`${base}/99`)).json()
    assert.equal(track.format, 'lrc')
    assert.equal(track.source, 'lrclib')
    assert.equal(calls, 2)

    assert.equal((await fetch(`${base}/404`)).status, 404)
    assert.equal((await fetch(`${base}/422`)).status, 422)
    assert.equal((await fetch(`${base}/500`)).status, 502)
  } finally {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
})
