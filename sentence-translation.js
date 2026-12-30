import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { Converter } from 'opencc-js/t2cn'

const endpoint = 'https://api.mymemory.translated.net/get'
const worker = fileURLToPath(new URL('./translate_sentence.py', import.meta.url))
const simplify = Converter({ from: 't', to: 'cn' })
const han = /\p{Script=Han}/u
const latin = /\p{Script=Latin}/u
const escaped = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ' }

function usableTranslation(value, original) {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text.length <= 1600 && latin.test(text) && !han.test(text) &&
    text.toLowerCase() !== original.trim().toLowerCase() && !/^mymemory warning\b/i.test(text) ? text : null
}

export function localSentenceTranslator({ python, model }) {
  if (!python || !model) return null
  let busy = false
  return async text => {
    if (busy) return null
    busy = true
    try {
      return await new Promise(resolve => {
        const process = execFile(python, [worker, model], { windowsHide: true, timeout: 8_000, maxBuffer: 16_384 },
          (error, stdout) => resolve(error ? null : stdout))
        process.stdin.on('error', () => {})
        process.stdin.end(simplify(text), 'utf8')
      })
    } finally {
      busy = false
    }
  }
}

export function sentenceTranslator({ fetchImpl = fetch, local = null } = {}) {
  async function apiTranslate(text, from, to) {
    // MyMemory caps each source segment at 500 UTF-8 bytes.
    if (Buffer.byteLength(text, 'utf8') > 500) return null
    const query = new URLSearchParams({ q: text, langpair: `${from}|${to}` })
    try {
      const response = await fetchImpl(`${endpoint}?${query}`, {
        headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4_000),
      })
      if (!response.ok) return null
      const data = await response.json()
      if (Number(data.responseStatus) !== 200) return null
      const value = data.responseData?.translatedText
      const decoded = typeof value === 'string' ? value.replace(/&(?:amp|quot|apos|lt|gt|nbsp|#39);/g, match => escaped[match]) : null
      return usableTranslation(decoded, text)
    } catch {
      return null
    }
  }

  return async text => {
    const direct = await apiTranslate(text, 'zh-CN', 'vi')
    if (direct) return { text: direct, source: 'direct-api' }

    const english = await apiTranslate(text, 'zh-CN', 'en')
    const pivot = english && await apiTranslate(english, 'en', 'vi')
    if (pivot) return { text: pivot, source: 'english-pivot' }

    const translated = local && usableTranslation(await local(text), text)
    return translated ? { text: translated, source: 'local-model' } : null
  }
}
