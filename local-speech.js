import express from 'express'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { constants, setPriority } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { publicOriginForRequest } from './request-origin.js'

const modes = {
  file: { bytes: 24_000_000, timeout: 165_000, quota: 3 },
  dictation: { bytes: 2_000_000, timeout: 45_000, quota: 8 },
  practice: { bytes: 1_000_000, timeout: 35_000, quota: 12 },
}
const han = /\p{Script=Han}/u

export function localSpeech({ python, model, publicOrigin, legacyOrigin }) {
  const enabled = Boolean(python && model && existsSync(python) &&
    ['model.bin', 'config.json', 'tokenizer.json'].every(file => existsSync(join(model, file))))
  const router = express.Router()
  const readers = Object.fromEntries(Object.entries(modes).map(([mode, options]) => [
    mode, express.raw({ type: 'application/octet-stream', limit: options.bytes, inflate: false }),
  ]))
  const attempts = new Map()
  let busy = false
  const script = fileURLToPath(new URL('./speech_worker.py', import.meta.url))

  setInterval(() => {
    const now = Date.now()
    for (const [key, attempt] of attempts) if (attempt.expires < now) attempts.delete(key)
  }, 60_000).unref()

  router.post('/:mode', (req, res, next) => {
    if (!enabled) return res.sendStatus(503)
    const mode = req.params.mode
    if (!Object.hasOwn(modes, mode)) return res.sendStatus(404)
    const site = req.get('sec-fetch-site')
    const origin = req.get('origin')
    if (req.get('x-han-ca') !== '1' || (site && site !== 'same-origin') ||
        (origin && origin !== publicOriginForRequest(req, publicOrigin, legacyOrigin))) return res.sendStatus(403)
    if (busy) return res.status(429).json({ error: 'busy' })
    const key = `${mode}:${req.ip}`
    const now = Date.now()
    const prior = attempts.get(key)
    if (!prior && attempts.size >= 4096) return res.status(429).json({ error: 'busy' })
    const attempt = prior?.expires > now ? prior : { count: 0, expires: now + 60_000 }
    if (attempt.count >= modes[mode].quota) return res.status(429).json({ error: 'quota' })
    attempt.count++
    attempts.set(key, attempt)
    readers[mode](req, res, next)
  }, (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'audio' })
    if (busy) return res.status(429).json({ error: 'busy' })
    busy = true
    const child = spawn(python, [script, model, req.params.mode], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    const chunks = []
    let bytes = 0
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; child.kill() }, modes[req.params.mode].timeout)
    if (child.pid) {
      try { setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* CPU threads remain capped */ }
    }
    child.stdout.on('data', chunk => {
      bytes += chunk.length
      if (bytes > 512_000) child.kill()
      else chunks.push(chunk)
    })
    child.stderr.resume()
    child.stdin.on('error', () => {})
    child.on('error', () => {})
    res.on('close', () => { if (!res.writableFinished) child.kill() })
    child.on('close', code => {
      clearTimeout(timer)
      busy = false
      if (res.destroyed) return
      if (code !== 0) return res.status(timedOut ? 504 : 502).json({ error: timedOut ? 'timeout' : 'worker' })
      try {
        const output = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (output.error) return res.status(422).json({ error: output.error })
        const segments = output.segments.filter(segment => han.test(segment.text))
        if (!segments.length) return res.status(422).json({ error: 'no-speech' })
        res.json({ text: segments.map(segment => segment.text).join('\n'), segments })
      } catch { res.status(502).json({ error: 'worker' }) }
    })
    child.stdin.end(req.body)
  })
  return { enabled, router }
}
