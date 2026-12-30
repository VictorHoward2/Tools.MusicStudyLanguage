import express from 'express'
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { z } from 'zod'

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
const publicationId = /^pub-[a-f0-9-]{36}$/
const searchKey = value => value.toLowerCase().normalize('NFD').replace(/\p{Mark}/gu, '').replaceAll('đ', 'd')

export function provisionAccount(dbPath, username) {
  if (!usernamePattern.test(username)) throw new Error('Invalid account username')
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA busy_timeout = 2500; PRAGMA foreign_keys = ON; BEGIN IMMEDIATE')
  try {
    const created = db.prepare('INSERT INTO accounts (username, salt, password_hash, profile) VALUES (?, ?, ?, ?)')
      .run(username, randomBytes(16).toString('hex'), randomBytes(64).toString('hex'), JSON.stringify(emptyProfile))
    const token = randomBytes(32).toString('hex')
    db.prepare('INSERT INTO account_activations (account_id, token_hash, expires) VALUES (?, ?, ?)')
      .run(created.lastInsertRowid, digest(token), Date.now() + 24 * 60 * minute)
    db.exec('COMMIT')
    return { id: created.lastInsertRowid, token }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  } finally { db.close() }
}

function publicLesson(item) {
  const { title, video, lines } = item
  return { title, video, lines: lines.map(({ text, start, end }) => ({ text, start, end })) }
}

export function accountRoutes({ dbPath, publicOrigin, admins = [] }) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(dbPath)
  db.function('publication_search_key', { deterministic: true }, searchKey)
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
    CREATE TABLE IF NOT EXISTS account_activations (
      account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS publications (
      id TEXT PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      lesson_id TEXT NOT NULL,
      title TEXT NOT NULL,
      line_count INTEGER NOT NULL,
      content TEXT NOT NULL,
      published_at INTEGER NOT NULL,
      hidden INTEGER NOT NULL DEFAULT 0,
      UNIQUE(owner_id, lesson_id)
    );
    CREATE INDEX IF NOT EXISTS publication_listing ON publications(hidden, published_at DESC, id DESC);
    CREATE TABLE IF NOT EXISTS moderation_history (
      id INTEGER PRIMARY KEY,
      publication_id TEXT NOT NULL,
      title TEXT NOT NULL,
      admin_username TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('hide', 'restore')),
      reason TEXT NOT NULL,
      happened_at INTEGER NOT NULL
    );
  `)
  const byUsername = db.prepare('SELECT id, username, salt, password_hash, profile FROM accounts WHERE username = ?')
  const byActivation = db.prepare(`SELECT accounts.id, accounts.username, accounts.profile FROM account_activations
    JOIN accounts ON accounts.id = account_id WHERE token_hash = ? AND expires > ?`)
  const consumeActivation = db.prepare('DELETE FROM account_activations WHERE token_hash = ? AND expires > ?')
  const setCredentials = db.prepare('UPDATE accounts SET salt = ?, password_hash = ? WHERE id = ?')
  const bySession = db.prepare(`
    SELECT accounts.id, accounts.username, accounts.profile FROM sessions
    JOIN accounts ON accounts.id = sessions.account_id WHERE token_hash = ? AND expires > ?
  `)
  const createAccount = db.prepare('INSERT OR IGNORE INTO accounts (username, salt, password_hash, profile) VALUES (?, ?, ?, ?)')
  const setProfile = db.prepare('UPDATE accounts SET profile = ? WHERE id = ?')
  const addSession = db.prepare('INSERT INTO sessions (token_hash, account_id, expires) VALUES (?, ?, ?)')
  const dropSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?')
  const dropExpired = db.prepare('DELETE FROM sessions WHERE expires <= ?')
  const publication = db.prepare('SELECT * FROM publications WHERE id = ?')
  const ownedPublication = db.prepare('SELECT id, hidden FROM publications WHERE owner_id = ? AND lesson_id = ?')
  const ownedPublications = db.prepare('SELECT id, lesson_id AS lessonId, hidden FROM publications WHERE owner_id = ?')
  const listPublications = db.prepare('SELECT id, title, line_count AS lineCount FROM publications WHERE hidden = 0 ORDER BY published_at DESC, id DESC LIMIT 25 OFFSET ?')
  const publish = db.prepare('INSERT INTO publications (id, owner_id, lesson_id, title, line_count, content, published_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
  const updatePublication = db.prepare('UPDATE publications SET title = ?, line_count = ?, content = ? WHERE owner_id = ? AND lesson_id = ? AND hidden = 0')
  const removePublication = db.prepare('DELETE FROM publications WHERE id = ?')
  const removeOwnedPublication = db.prepare('DELETE FROM publications WHERE owner_id = ? AND lesson_id = ? AND hidden = 0')
  const setPublicationHidden = db.prepare('UPDATE publications SET hidden = ? WHERE id = ?')
  const withdrawPublication = db.prepare("UPDATE publications SET hidden = 2, content = '{}' WHERE owner_id = ? AND lesson_id = ? AND hidden = 1")
  const logModeration = db.prepare('INSERT INTO moderation_history (publication_id, title, admin_username, action, reason, happened_at) VALUES (?, ?, ?, ?, ?, ?)')
  const adminPublications = db.prepare(`
    SELECT publications.id, title, line_count AS lineCount, hidden, published_at AS publishedAt, accounts.username AS owner,
      (hidden = 1 AND content <> '{}') AS restorable
    FROM publications JOIN accounts ON accounts.id = owner_id
    WHERE (? = -1 OR hidden = ?) AND instr(publication_search_key(title || ' ' || username || ' ' || publications.id), ?) > 0
    ORDER BY published_at DESC, publications.id DESC LIMIT 25 OFFSET ?
  `)
  const moderationHistory = db.prepare(`
    SELECT id, publication_id AS publicationId, title, admin_username AS admin, action, reason, happened_at AS happenedAt
    FROM moderation_history ORDER BY id DESC LIMIT 25 OFFSET ?
  `)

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
  const isAdmin = account => Boolean(account && admins.includes(account.id))
  const sessionData = account => ({ username: account.username, admin: isAdmin(account), profile: JSON.parse(account.profile) })
  function createSession(req, account) {
    const existing = sessionToken(req)
    if (existing) dropSession.run(digest(existing))
    const token = randomBytes(32).toString('hex')
    addSession.run(digest(token), account.id, Date.now() + sessionLife)
    return token
  }
  function sendSession(res, account, token) {
    res.cookie(cookieName, token, { ...cookie, maxAge: sessionLife })
    return res.json(sessionData(account))
  }
  const openSession = (req, res, account) => sendSession(res, account, createSession(req, account))

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (['GET', 'HEAD'].includes(req.method)) return next()
    const site = req.get('sec-fetch-site')
    const origin = req.get('origin')
    if (req.get('x-han-ca') !== '1' || (site && site !== 'same-origin') ||
      (origin && origin !== (publicOrigin || `http://${req.get('host')}`))) return res.sendStatus(403)
    next()
  })
  const smallJson = express.json({ limit: '2kb' })
  function pageOffset(raw = '1') {
    return typeof raw === 'string' && /^[1-9]\d{0,4}$/.test(raw) ? (Number(raw) - 1) * 24 : null
  }

  function pageResult(rows) {
    return { items: rows.slice(0, 24), hasNext: rows.length > 24 }
  }

  function moderate(id, account, action, reason) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const row = publication.get(id)
      const canChange = row && (action === 'hide' ? row.hidden === 0 : row.hidden === 1 && row.content !== '{}')
      if (canChange) {
        setPublicationHidden.run(action === 'hide' ? 1 : 0, row.id)
        logModeration.run(row.id, row.title, account.username, action, reason, Date.now())
      }
      db.exec('COMMIT')
      return canChange ? 204 : row ? 409 : 404
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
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
  router.post('/activate', smallJson, async (req, res) => {
    const { token, password } = req.body ?? {}
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || typeof password !== 'string' ||
      [...password].length < 12 || Buffer.byteLength(password) > 256) return res.sendStatus(400)
    if (running >= 2 || !consume(`activate:${req.ip}`, 12, 15 * minute)) return res.sendStatus(429)
    const tokenHash = digest(token)
    const account = byActivation.get(tokenHash, Date.now())
    if (!account) return res.sendStatus(404)
    const salt = randomBytes(16)
    let key
    running++
    try { key = await deriveKey(password, salt, 64, scryptOptions) } finally { running-- }
    db.exec('BEGIN IMMEDIATE')
    let session
    try {
      const used = consumeActivation.run(tokenHash, Date.now()).changes
      if (used) {
        setCredentials.run(salt.toString('hex'), key.toString('hex'), account.id)
        session = createSession(req, account)
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    return session ? sendSession(res, account, session) : res.sendStatus(404)
  })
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
  router.get('/library', (req, res) => {
    const offset = pageOffset(req.query.page)
    if (offset === null) return res.sendStatus(400)
    res.json(pageResult(listPublications.all(offset)))
  })
  router.get('/library/mine', (req, res) => {
    const account = accountFor(req)
    return account ? res.json(ownedPublications.all(account.id)) : res.sendStatus(401)
  })
  router.get('/library/:id', (req, res) => {
    const row = publicationId.test(req.params.id) && publication.get(req.params.id)
    if (!row || row.hidden) return res.sendStatus(404)
    res.json({ ...JSON.parse(row.content), id: row.id, public: true })
  })
  router.post('/library/publish/:id', smallJson, (req, res) => {
    const account = accountFor(req)
    if (!account || req.get('x-han-ca-user') !== account.username) return res.sendStatus(401)
    const id = lessonId.safeParse(req.params.id)
    if (!id.success || req.body?.authorized !== true) return res.sendStatus(400)
    const profile = JSON.parse(account.profile)
    const item = Object.hasOwn(profile.lessons, id.data) && profile.lessons[id.data]
    if (!item) return res.sendStatus(404)
    const existing = ownedPublication.get(account.id, id.data)
    if (existing?.hidden) return res.sendStatus(409)
    if (existing) return res.json(existing)
    if (!consume(`publish:${account.id}`, 20, 60 * minute)) return res.sendStatus(429)
    const key = `pub-${randomUUID()}`
    publish.run(key, account.id, id.data, item.title, item.lines.length, JSON.stringify(publicLesson(item)), Date.now())
    res.status(201).json({ id: key, hidden: 0 })
  })
  router.delete('/library/:id', (req, res) => {
    const account = accountFor(req)
    if (!account || req.get('x-han-ca-user') !== account.username) return res.sendStatus(401)
    const row = publicationId.test(req.params.id) && publication.get(req.params.id)
    if (!row) return res.sendStatus(404)
    if (row.owner_id === account.id) {
      if (row.hidden) withdrawPublication.run(account.id, row.lesson_id)
      else removePublication.run(row.id)
    } else if (isAdmin(account) && !row.hidden) return res.sendStatus(moderate(row.id, account, 'hide', ''))
    else return res.sendStatus(403)
    res.sendStatus(204)
  })
  router.use('/admin', (req, res, next) => {
    const account = accountFor(req)
    if (!account) return res.sendStatus(401)
    if (!isAdmin(account)) return res.sendStatus(403)
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.get('x-han-ca-user') !== account.username) return res.sendStatus(401)
    res.locals.admin = account
    next()
  })
  router.get('/admin/publications', (req, res) => {
    const { q = '', status = 'all' } = req.query
    const offset = pageOffset(req.query.page)
    if (offset === null || typeof q !== 'string' || q.length > 100 || !['all', 'public', 'hidden', 'withdrawn'].includes(status)) return res.sendStatus(400)
    const visibility = { all: -1, public: 0, hidden: 1, withdrawn: 2 }[status]
    res.json(pageResult(adminPublications.all(visibility, visibility, searchKey(q.trim()), offset)))
  })
  router.get('/admin/history', (req, res) => {
    const offset = pageOffset(req.query.page)
    if (offset === null) return res.sendStatus(400)
    res.json(pageResult(moderationHistory.all(offset)))
  })
  router.post('/admin/publications/:id/:action', smallJson, (req, res) => {
    const { id, action } = req.params
    const reason = req.body?.reason ?? ''
    if (!publicationId.test(id) || !['hide', 'restore'].includes(action) || typeof reason !== 'string' || reason.length > 300) return res.sendStatus(400)
    res.sendStatus(moderate(id, res.locals.admin, action, reason.trim()))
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
    db.exec('BEGIN IMMEDIATE')
    try {
      setProfile.run(serialized, account.id)
      for (const [key, value] of Object.entries(parsed.data.lessons ?? {})) {
        if (value === null) {
          removeOwnedPublication.run(account.id, key)
          withdrawPublication.run(account.id, key)
        }
        else if (ownedPublication.get(account.id, key)) updatePublication.run(value.title, value.lines.length, JSON.stringify(publicLesson(value)), account.id, key)
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    res.sendStatus(204)
  })
  return router
}
