import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import express from 'express'
import { accountRoutes } from './accounts.js'
import { profileChanges } from './src/account.js'

test('authenticated updates are account-scoped and logout revokes the cookie', async () => {
  const app = express()
  app.set('trust proxy', 'loopback')
  app.use('/account', accountRoutes({ dbPath: ':memory:', publicOrigin: 'https://msl.example.test', legacyOrigin: 'https://old.example.test' }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}/account/`
  const request = (path, { method = 'GET', body, cookie, username, browserOrigin = 'https://msl.example.test', host } = {}) =>
    fetch(base + path, { method, headers: {
      'X-Han-Ca': '1', Origin: browserOrigin,
      ...(host && { 'X-Forwarded-Host': host }),
      ...(cookie && { Cookie: cookie }), ...(username && { 'X-Han-Ca-User': username }),
      ...(body && { 'Content-Type': 'application/json' }),
    }, body: body && JSON.stringify(body) })
  const create = username => request('register', { method: 'POST', body: { username, password: 'test fixture only 123' } })
  try {
    assert.equal((await request('session')).status, 401)
    const first = await create('account-one')
    assert.equal(first.status, 200)
    const setCookie = first.headers.get('set-cookie')
    assert.match(setCookie, /^__Host-han_ca=/)
    assert.match(setCookie, /HttpOnly/)
    assert.match(setCookie, /Secure/)
    const cookie = setCookie.split(';')[0]
    const second = await create('account-two')
    const secondary = second.headers.get('set-cookie').split(';')[0]
    const sentenceMeaning = { text: 'Ngày mai gặp ở thư viện.', source: 'english-pivot' }
    const patch = { method: 'PATCH', username: 'account-one', body: {
      completed: { 'moon-river:0': true },
      lessons: { practice: { id: 'practice', title: 'Câu luyện tập', lines: [{ text: '明天在图书馆见。', sentenceMeaning }] } },
    } }
    assert.equal((await request('profile', patch)).status, 401)
    assert.equal((await request('profile', { ...patch, cookie: secondary })).status, 401)
    assert.equal((await request('profile', { ...patch, cookie, browserOrigin: 'https://other.example.test' })).status, 403)
    assert.equal((await request('profile', { ...patch, cookie, browserOrigin: 'https://old.example.test' })).status, 403)
    assert.equal((await request('profile', { ...patch, cookie, browserOrigin: 'https://old.example.test', host: 'old.example.test' })).status, 204)
    assert.equal((await request('profile', { ...patch, cookie })).status, 204)
    const mine = await (await request('session', { cookie })).json()
    const theirs = await (await request('session', { cookie: secondary })).json()
    assert.deepEqual(mine.profile.completed, { 'moon-river:0': true })
    assert.deepEqual(mine.profile.lessons.practice.lines[0].sentenceMeaning, sentenceMeaning)
    assert.deepEqual(theirs.profile.completed, {})
    assert.deepEqual(theirs.profile.lessons, {})
    assert.equal((await request('logout', { method: 'POST', cookie, username: 'account-one' })).status, 204)
    assert.equal((await request('session', { cookie })).status, 401)
  } finally {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
})

test('profile deltas preserve independent edits and explicitly remove deleted items', () => {
  assert.deepEqual(profileChanges(
    { completed: { 'moon-river:0': true, 'moon-river:1': true }, settings: { showPinyin: true } },
    { completed: { 'moon-river:1': true, 'moon-river:2': true }, settings: { showPinyin: false } },
  ), { completed: { 'moon-river:0': null, 'moon-river:2': true }, settings: { showPinyin: false } })
})
