import express from 'express'
import { Converter } from 'opencc-js/t2cn'

const LRCLIB_BASE = 'https://lrclib.net/api'
const MYMEMORY_BASE = 'https://api.mymemory.translated.net/get'
const USER_AGENT = 'HanCa-MusicStudyLanguage/1.0 (+https://github.com/VictorHoward2/Tools.MusicStudyLanguage)'
const han = /\p{Script=Han}/u
const hanChars = /\p{Script=Han}/gu
const metaLine = /^\s*\[(?:ar|ti|al|by|offset|length|re|ve|au):/i
const lrcStamp = /^\[(\d{1,3}:[0-5]\d(?:[.,]\d{1,3})?)\]/
const cacheTtlMs = 5 * 60_000
const maxCacheEntries = 100
const maxLyricsLength = 100_000
const simplify = Converter({ from: 't', to: 'cn' })

export function validateLyricsQuery(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  const length = [...trimmed].length
  if (length < 1 || length > 120) return null
  return trimmed
}

export function validateTrackId(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value)
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return /^\d{1,12}$/.test(trimmed) && Number(trimmed) > 0 ? trimmed : null
}

export function countLyricsLines(text) {
  if (typeof text !== 'string') return 0
  let count = 0
  for (const row of text.split(/\r?\n/)) {
    if (metaLine.test(row)) continue
    if (han.test(row)) count++
  }
  return count
}

export function detectScript(text) {
  if (typeof text !== 'string') return 'unknown'
  const chars = text.match(hanChars)
  if (!chars?.length) return 'unknown'
  let changed = 0
  const simplified = simplify(text)
  if (simplified.length === text.length) {
    for (let i = 0; i < text.length; i++) {
      if (text[i] !== simplified[i] && han.test(text[i])) changed++
    }
  } else {
    changed = text === simplified ? 0 : 1
  }
  if (changed === 0) return 'simplified'
  return changed / chars.length >= 0.04 ? 'traditional' : 'mixed'
}

function firstLyricsStamp(synced) {
  if (typeof synced !== 'string') return ''
  for (const row of synced.split(/\r?\n/)) {
    const match = row.trim().match(lrcStamp)
    if (match && han.test(row)) return match[1]
  }
  return ''
}

function firstLyricsLine(text) {
  if (typeof text !== 'string') return ''
  for (const row of text.split(/\r?\n/)) {
    const cleaned = row.replace(/^\s*(?:\[\d{1,3}:[0-5]\d(?:[.,]\d{1,3})?\])+/, '').trim()
    if (metaLine.test(row) || !han.test(cleaned)) continue
    return simplify(cleaned).replace(/\s+/g, '')
  }
  return ''
}

function normalizeMatchText(value) {
  return simplify(String(value ?? '')).toLowerCase().replace(/[\s·•\-_()（）【】[\]]+/g, '')
}

function durationScore(duration) {
  return Number.isFinite(duration) && duration > 0 ? duration : 0
}

export function normalizeSearchResults(items, query, limit = 12) {
  if (!Array.isArray(items)) return []
  const needle = normalizeMatchText(query)
  const deduped = new Map()

  for (const item of items) {
    if (!item || item.instrumental) continue
    const id = validateTrackId(item.id)
    if (!id) continue
    const synced = typeof item.syncedLyrics === 'string' ? item.syncedLyrics : ''
    const plain = typeof item.plainLyrics === 'string' ? item.plainLyrics : ''
    const syncedCount = countLyricsLines(synced)
    const plainCount = countLyricsLines(plain)
    const hasSynced = syncedCount > 0 && synced.length <= maxLyricsLength
    const hasPlain = plainCount > 0 && plain.length <= maxLyricsLength
    if (!hasSynced && !hasPlain) continue

    const bestLyrics = hasSynced ? synced : plain
    const trackName = typeof item.trackName === 'string' ? item.trackName.trim().slice(0, 120) : ''
    const artistName = typeof item.artistName === 'string' ? item.artistName.trim().slice(0, 120) : ''
    const albumName = typeof item.albumName === 'string' ? item.albumName.trim().slice(0, 120) : ''
    const duration = Number.isFinite(item.duration) && item.duration > 0 ? Math.round(item.duration) : null
    const candidate = {
      id,
      trackName,
      artistName,
      albumName,
      duration,
      hasSynced,
      hasPlain,
      lineCount: hasSynced ? syncedCount : plainCount,
      script: detectScript(bestLyrics),
    }

    const dedupeKey = [
      normalizeMatchText(artistName),
      hasSynced ? '1' : '0',
      candidate.lineCount,
      firstLyricsStamp(bestLyrics),
      firstLyricsLine(bestLyrics),
    ].join('|')
    const existing = deduped.get(dedupeKey)
    if (!existing) {
      deduped.set(dedupeKey, candidate)
      continue
    }
    const existingScore = durationScore(existing.duration)
    const candidateScore = durationScore(candidate.duration)
    if (candidateScore > existingScore || (candidateScore === existingScore && candidate.trackName.length < existing.trackName.length)) {
      deduped.set(dedupeKey, candidate)
    }
  }

  return [...deduped.values()].sort((a, b) => {
    if (a.hasSynced !== b.hasSynced) return a.hasSynced ? -1 : 1
    const aTrack = normalizeMatchText(a.trackName)
    const bTrack = normalizeMatchText(b.trackName)
    const aExact = needle && aTrack === needle ? 1 : 0
    const bExact = needle && bTrack === needle ? 1 : 0
    if (aExact !== bExact) return bExact - aExact
    const aMatch = needle && (aTrack.includes(needle) || normalizeMatchText(a.artistName).includes(needle)) ? 1 : 0
    const bMatch = needle && (bTrack.includes(needle) || normalizeMatchText(b.artistName).includes(needle)) ? 1 : 0
    if (aMatch !== bMatch) return bMatch - aMatch
    if (a.lineCount !== b.lineCount) return b.lineCount - a.lineCount
    return durationScore(b.duration) - durationScore(a.duration)
  }).slice(0, limit)
}

export function extractLyrics(item) {
  if (!item || item.instrumental) return null
  const id = validateTrackId(item.id)
  if (!id) return null
  const synced = typeof item.syncedLyrics === 'string' ? item.syncedLyrics.trim() : ''
  const plain = typeof item.plainLyrics === 'string' ? item.plainLyrics.trim() : ''
  const useSynced = countLyricsLines(synced) > 0 && synced.length <= maxLyricsLength
  const usePlain = countLyricsLines(plain) > 0 && plain.length <= maxLyricsLength
  if (!useSynced && !usePlain) return null
  const lyrics = useSynced ? synced : plain
  return {
    id,
    trackName: typeof item.trackName === 'string' ? item.trackName.trim().slice(0, 120) : '',
    artistName: typeof item.artistName === 'string' ? item.artistName.trim().slice(0, 120) : '',
    albumName: typeof item.albumName === 'string' ? item.albumName.trim().slice(0, 120) : '',
    duration: Number.isFinite(item.duration) && item.duration > 0 ? Math.round(item.duration) : null,
    format: useSynced ? 'lrc' : 'plain',
    lyrics,
    script: detectScript(lyrics),
    source: 'lrclib',
  }
}

function createCache() {
  const store = new Map()
  return {
    get(key) {
      const entry = store.get(key)
      if (!entry) return undefined
      if (entry.expires <= Date.now()) {
        store.delete(key)
        return undefined
      }
      return entry.value
    },
    set(key, value) {
      if (store.size >= maxCacheEntries) {
        const oldest = store.keys().next().value
        if (oldest !== undefined) store.delete(oldest)
      }
      store.set(key, { value, expires: Date.now() + cacheTtlMs })
    },
  }
}

function cleanTranslatedTitle(value) {
  if (typeof value !== 'string') return ''
  return value.trim().replace(/^[\s"'“”‘’《》【】]+|[\s"'“”‘’。！？.!?,，；;：《》【】]+$/g, '')
}

export function extractTranslationCandidates(data, limit = 2) {
  if (!data || Number(data.responseStatus) !== 200) return []
  const candidates = []
  const seen = new Set()
  const push = raw => {
    const cleaned = cleanTranslatedTitle(raw)
    if (!cleaned || !han.test(cleaned) || [...cleaned].length > 40) return
    const key = simplify(cleaned)
    if (seen.has(key)) return
    seen.add(key)
    candidates.push(cleaned)
  }
  push(data.responseData?.translatedText)
  if (Array.isArray(data.matches)) {
    const matches = [...data.matches].sort((a, b) => Number(b?.match || 0) - Number(a?.match || 0))
    for (const match of matches) {
      if (candidates.length >= limit) break
      if (Number(match?.match) < 0.85 || Number(match?.quality) === 0) continue
      push(match?.translation)
    }
  }
  return candidates.slice(0, limit)
}

export function lyricsRoutes({ fetchImpl = fetch, timeoutMs = 10_000, rateLimit = 15 } = {}) {
  const router = express.Router()
  const searchCache = createCache()
  const trackCache = createCache()
  const translationCache = createCache()
  const buckets = new Map()

  function consume(key) {
    const now = Date.now()
    const prior = buckets.get(key)
    if (!prior || prior.expires <= now) {
      if (!prior && buckets.size >= 4096) return false
      buckets.set(key, { count: 1, expires: now + 60_000 })
      return true
    }
    return prior.count++ < rateLimit
  }

  setInterval(() => {
    const now = Date.now()
    for (const [key, bucket] of buckets) if (bucket.expires <= now) buckets.delete(key)
  }, 60_000).unref()

  async function upstreamJson(url) {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (response.status === 404) return null
    if (response.status === 429) throw Object.assign(new Error('Rate limited'), { status: 429 })
    if (!response.ok) throw Object.assign(new Error(`Upstream status ${response.status}`), { status: 502 })
    return response.json()
  }

  async function translateToChinese(query) {
    const key = query.toLowerCase()
    const cached = translationCache.get(key)
    if (cached) return cached
    try {
      const url = `${MYMEMORY_BASE}?q=${encodeURIComponent(query)}&langpair=${encodeURIComponent('vi|zh-CN')}`
      const response = await fetchImpl(url, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(Math.min(timeoutMs, 6_000)),
      })
      if (!response.ok) return []
      const data = await response.json()
      const candidates = extractTranslationCandidates(data)
      if (candidates.length) translationCache.set(key, candidates)
      return candidates
    } catch {
      return []
    }
  }

  router.get('/search', async (req, res) => {
    const query = validateLyricsQuery(req.query.q)
    if (!query) return res.status(400).json({ error: 'query' })
    const cacheKey = query.toLowerCase()
    const cached = searchCache.get(cacheKey)
    if (cached) return res.json(cached)
    if (!consume(`search:${req.ip}`)) return res.status(429).json({ error: 'quota' })
    try {
      const data = await upstreamJson(`${LRCLIB_BASE}/search?q=${encodeURIComponent(query)}`)
      let results = normalizeSearchResults(data, query)
      let translatedQuery
      if (!results.length && !han.test(query)) {
        const candidates = await translateToChinese(query)
        if (candidates.length) {
          translatedQuery = candidates[0]
          for (const candidate of candidates) {
            const retryData = await upstreamJson(`${LRCLIB_BASE}/search?q=${encodeURIComponent(candidate)}`)
            const retryResults = normalizeSearchResults(retryData, candidate)
            if (retryResults.length) {
              results = retryResults
              translatedQuery = candidate
              break
            }
          }
        }
      }
      const payload = { results, source: 'lrclib', ...(translatedQuery ? { translatedQuery } : {}) }
      searchCache.set(cacheKey, payload)
      res.json(payload)
    } catch (error) {
      if (error.status === 429) return res.status(429).json({ error: 'upstream-quota' })
      if (error.name === 'TimeoutError' || error.name === 'AbortError') return res.status(504).json({ error: 'timeout' })
      res.status(502).json({ error: 'upstream' })
    }
  })

  router.get('/:id', async (req, res) => {
    const id = validateTrackId(req.params.id)
    if (!id) return res.status(400).json({ error: 'id' })
    const cached = trackCache.get(id)
    if (cached) return res.json(cached)
    if (!consume(`get:${req.ip}`)) return res.status(429).json({ error: 'quota' })
    try {
      const data = await upstreamJson(`${LRCLIB_BASE}/get/${id}`)
      if (!data) return res.status(404).json({ error: 'not-found' })
      const track = extractLyrics(data)
      if (!track) return res.status(422).json({ error: 'no-lyrics' })
      trackCache.set(id, track)
      res.json(track)
    } catch (error) {
      if (error.status === 429) return res.status(429).json({ error: 'upstream-quota' })
      if (error.name === 'TimeoutError' || error.name === 'AbortError') return res.status(504).json({ error: 'timeout' })
      res.status(502).json({ error: 'upstream' })
    }
  })

  return router
}
