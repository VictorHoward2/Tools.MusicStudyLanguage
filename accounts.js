import express from 'express'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { z } from 'zod'
import { publicOriginForRequest } from './request-origin.js'

const minute = 60_000
const sessionLife = 7 * 24 * 60 * minute
const deriveKey = promisify(scrypt)
const scryptOptions = { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 }
const digest = token => createHash('sha256').update(token).digest('hex')
const usernamePattern = /^[a-z0-9][a-z0-9._-]{2,31}$/
const han = /\p{Script=Han}/u
const limit = 4 * 1024 * 1024

const text = max => z.string().max(max)
const safeName = key => !['__proto__', 'constructor', 'prototype'].includes(key)
const lessonId = z.string().regex(/^[a-zA-Z0-9-]{1,60}$/).refine(safeName)
const safeKey = text(1500).min(1).refine(safeName)
const meanings = z.array(text(1000)).max(40)
const analysis = z.object({
  translation: text(1600),
  grammar: z.array(z.object({ pattern: text(600), detail: text(1600) })).max(20),
  words: z.array(z.object({ word: text(80), type: text(160), meanings })).max(75),
})
const line = z.object({
  text: text(240).regex(han),
  start: z.number().finite().min(0).optional(),
  end: z.number().finite().min(0).optional(),
  analysis: analysis.optional(),
  sentenceMeaning: z.object({ text: text(1600).min(1), source: z.enum(['direct-api', 'english-pivot', 'local-model']) }).optional(),
})
const lesson = z.object({
  id: lessonId,
  title: text(300).min(1),
  lines: z.array(line).min(1).max(400),
  video: z.string().regex(/^[\w-]{11}$/).optional(),
  audio: z.literal(true).optional(),
})
const bookmark = z.object({
  text: text(240).regex(han),
  pinyin: text(1200),
  local: z.tuple([text(180), meanings]).optional(),
  english: meanings.optional(),
})
const map = (key, schema) => z.record(key, schema.nullable()).optional()
const changes = z.strictObject({
  lessons: map(lessonId, lesson),
  bookmarks: map(safeKey, bookmark),
  positions: map(lessonId, z.number().int().min(0).max(399)),
  completed: map(z.string().regex(/^[a-zA-Z0-9-]{1,60}:\d{1,3}$/).refine(key => safeName(key.split(':')[0])), z.literal(true)),
  review: map(z.string().regex(/^(?:word|sentence):[\s\S]{1,1500}$/), z.literal(true)),
  settings: z.strictObject({ active: lessonId.optional(), showPinyin: z.boolean().optional(), showTranslation: z.boolean().optional() }).optional(),
})
const emptyProfile = { lessons: {}, bookmarks: {}, positions: {}, completed: {}, review: {}, settings: {} }

export function accountRoutes({ dbPath, publicOrigin, legacyOrigin }) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(dbPath)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 2500;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      profile TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
  `)
  const byUsername = db.prepare('SELECT id, username, salt, password_hash, profile FROM accounts WHERE username = ?')
  const bySession = db.prepare(`
    SELECT accounts.id, accounts.username, accounts.profile FROM sessions
    JOIN accounts ON accounts.id = sessions.account_id WHERE token_hash = ? AND expires > ?
  `)
  const createAccount = db.prepare('INSERT OR IGNORE INTO accounts (username, salt, password_hash, profile) VALUES (?, ?, ?, ?)')
  const setProfile = db.prepare('UPDATE accounts SET profile = ? WHERE id = ?')
  const addSession = db.prepare('INSERT INTO sessions (token_hash, account_id, expires) VALUES (?, ?, ?)')
  const dropSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?')
  const dropExpired = db.prepare('DELETE FROM sessions WHERE expires <= ?')

  const router = express.Router()
  const cookieName = publicOrigin?.startsWith('https:') ? '__Host-han_ca' : 'han_ca'
  const cookie = { httpOnly: true, sameSite: 'lax', secure: cookieName.startsWith('__Host-'), path: '/' }
  const fakeSalt = randomBytes(16)
  const buckets = new Map()
  let running = 0
  function consume(key, maximum, interval) {
    const now = Date.now()
    const prior = buckets.get(key)
    if (!prior || prior.until <= now) {
      if (!prior && buckets.size >= 10_000) return false
      buckets.set(key, { uses: 1, until: now + interval })
      return true
    }
    return prior.uses++ < maximum
  }
  setInterval(() => {
    const now = Date.now()
    for (const [key, bucket] of buckets) if (bucket.until <= now) buckets.delete(key)
    dropExpired.run(now)
  }, minute).unref()

  const sessionToken = req => req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${cookieName}=([a-f0-9]{64})(?:;|$)`))?.[1]
  const accountFor = req => {
    const token = sessionToken(req)
    return token && bySession.get(digest(token), Date.now())
  }
  const sessionData = account => ({ username: account.username, profile: JSON.parse(account.profile) })
  function openSession(req, res, account) {
    const existing = sessionToken(req)
    if (existing) dropSession.run(digest(existing))
    const token = randomBytes(32).toString('hex')
    addSession.run(digest(token), account.id, Date.now() + sessionLife)
    res.cookie(cookieName, token, { ...cookie, maxAge: sessionLife })
    return res.json(sessionData(account))
  }

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (['GET', 'HEAD'].includes(req.method)) return next()
    const site = req.get('sec-fetch-site')
    const origin = req.get('origin')
    if (req.get('x-han-ca') !== '1' || (site && site !== 'same-origin') ||
      (origin && origin !== publicOriginForRequest(req, publicOrigin, legacyOrigin))) return res.sendStatus(403)
    next()
  })
  const smallJson = express.json({ limit: '2kb' })
  function credentialEndpoint(register) {
    return async (req, res) => {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : ''
      const password = req.body?.password
      if (!usernamePattern.test(username) || typeof password !== 'string' ||
        Buffer.byteLength(password) > 256 || (register ? [...password].length < 12 : !password)) return res.sendStatus(400)
      const ip = req.ip
      if (running >= 2 || !consume(`login:ip:${ip}`, 24, 15 * minute) ||
        !consume(`login:user:${username}`, 10, 15 * minute) ||
        (register && !consume(`register:${ip}`, 6, 60 * minute))) return res.sendStatus(429)
      const stored = byUsername.get(username)
      const salt = register ? randomBytes(16) : stored ? Buffer.from(stored.salt, 'hex') : fakeSalt
      let key
      running++
      try { key = await deriveKey(password, salt, 64, scryptOptions) }
      finally { running-- }
      if (!register) {
        if (!stored || !timingSafeEqual(key, Buffer.from(stored.password_hash, 'hex'))) return res.sendStatus(401)
        return openSession(req, res, stored)
      }
      if (!createAccount.run(username, salt.toString('hex'), key.toString('hex'), JSON.stringify(emptyProfile)).changes) return res.sendStatus(409)
      return openSession(req, res, byUsername.get(username))
    }
  }
  router.post('/register', smallJson, credentialEndpoint(true))
  router.post('/login', smallJson, credentialEndpoint(false))
  router.get('/session', (req, res) => {
    const account = accountFor(req)
    return account ? res.json(sessionData(account)) : res.sendStatus(401)
  })
  router.post('/logout', (req, res) => {
    const token = sessionToken(req)
    const account = accountFor(req)
    if (account && req.get('x-han-ca-user') !== account.username) return res.sendStatus(401)
    if (token) dropSession.run(digest(token))
    return res.clearCookie(cookieName, cookie).sendStatus(204)
  })
  router.patch('/profile', (req, res, next) => {
    if (!accountFor(req)) return res.sendStatus(401)
    next()
  }, express.json({ limit }), (req, res) => {
    const parsed = changes.safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    for (const [key, value] of Object.entries(parsed.data.lessons ?? {})) {
      if (value && key !== value.id) return res.sendStatus(400)
    }
    const account = accountFor(req)
    if (!account || req.get('x-han-ca-user') !== account.username) return res.sendStatus(401)
    const profile = JSON.parse(account.profile)
    for (const [section, delta] of Object.entries(parsed.data)) {
      if (!delta) continue
      for (const [key, value] of Object.entries(delta)) {
        if (value === null) delete profile[section][key]
        else profile[section][key] = value
      }
    }
    const serialized = JSON.stringify(profile)
    if (Buffer.byteLength(serialized) > limit) return res.sendStatus(413)
    setProfile.run(serialized, account.id)
    res.sendStatus(204)
  })
  return router
}
