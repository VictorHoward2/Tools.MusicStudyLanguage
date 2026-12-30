import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import express from 'express'
import { accountRoutes } from './accounts.js'
import { profileChanges } from './src/account.js'

test('authenticated updates are account-scoped and logout revokes the cookie', async () => {
  const app = express()
  app.use('/account', accountRoutes({ dbPath: ':memory:', publicOrigin: 'https://msl.example.test' }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}/account/`
  const request = (path, { method = 'GET', body, cookie, username, browserOrigin = 'https://msl.example.test' } = {}) =>
    fetch(base + path, { method, headers: {
      'X-Han-Ca': '1', Origin: browserOrigin,
      ...(cookie && { Cookie: cookie }), ...(username && { 'X-Han-Ca-User': username }),
      ...(body && { 'Content-Type': 'application/json' }),
    }, body: body && JSON.stringify(body) })
  const create = (username, password = 'test1234') => request('register', { method: 'POST', body: { username, password } })
  try {
    assert.equal((await request('session')).status, 401)
    assert.equal((await create('account-one', 'test123')).status, 400)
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

test('publications require owner consent and expose only the shared lesson fields', async () => {
  const app = express()
  app.use('/account', accountRoutes({ dbPath: ':memory:', admins: [3], publicOrigin: 'https://msl.example.test' }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const api = `http://127.0.0.1:${server.address().port}/account/`
  const request = (path, method = 'GET', session = {}, body) => fetch(api + path, {
    method, headers: { Origin: 'https://msl.example.test', 'X-Han-Ca': '1', 'Content-Type': 'application/json', ...session },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  async function register(username) {
    const response = await request('register', 'POST', {}, { username, password: 'fixture password 123' })
    assert.equal(response.status, 200)
    const data = await response.json()
    assert.equal(data.admin, username === 'moderator-fixture')
    return { 'X-Han-Ca-User': username, Cookie: response.headers.get('set-cookie').split(';')[0] }
  }
  const fixture = {
    id: 'own-lesson', title: 'Câu luyện tập', audio: true, video: 'abcdefghijk',
    lines: [{ text: '大家好。', start: 1, end: 2, sentenceMeaning: { text: 'Chào mọi người.', source: 'direct-api' } }],
  }
  const get = async (path, session) => (await request(path, 'GET', session)).json()
  try {
    const owner = await register('owner-fixture')
    const other = await register('other-fixture')
    const admin = await register('moderator-fixture')
    assert.equal((await request('admin/publications')).status, 401)
    assert.equal((await request('admin/history', 'GET', other)).status, 403)
    const patch = value => request('profile', 'PATCH', owner, { lessons: { 'own-lesson': value } })
    const publish = (session, authorized = true) => request('library/publish/own-lesson', 'POST', session, { authorized })
    assert.equal((await patch(fixture)).status, 204)
    assert.deepEqual((await get('library')).items, [])
    assert.deepEqual((await get('admin/publications', admin)).items, [])
    assert.equal((await publish({})).status, 401)
    assert.equal((await publish(other)).status, 404)
    assert.equal((await publish(owner, false)).status, 400)
    const first = await publish(owner)
    assert.equal(first.status, 201)
    const { id } = await first.json()
    const route = `library/${id}`
    assert.deepEqual((await get('library')).items, [{ id, title: fixture.title, lineCount: 1 }])
    assert.deepEqual(await get(route), { id, title: fixture.title, video: fixture.video, public: true, lines: [{ text: '大家好。', start: 1, end: 2 }] })
    assert.deepEqual(await get('library/mine', other), [])
    assert.equal((await request(route, 'DELETE', other)).status, 403)
    assert.equal((await patch({ ...fixture, title: 'Câu đã sửa' })).status, 204)
    assert.equal((await get(route)).title, 'Câu đã sửa')
    assert.equal((await get('admin/publications?q=cau%20da%20sua&status=public', admin)).items[0].id, id)
    const hide = `admin/publications/${id}/hide`
    const restore = `admin/publications/${id}/restore`
    assert.equal((await request(hide, 'POST', owner, { reason: 'Owner cannot moderate' })).status, 403)
    assert.equal((await request(hide, 'POST', admin, { reason: 'Cần kiểm tra nội dung' })).status, 204)
    assert.equal((await request(hide, 'POST', admin)).status, 409)
    assert.equal((await request(route)).status, 404)
    const [hidden] = (await get('admin/publications?status=hidden', admin)).items
    assert.equal(hidden.id, id)
    assert.equal(hidden.restorable, 1)
    assert.equal(Object.hasOwn(hidden, 'content'), false)
    assert.equal((await patch({ ...fixture, title: 'Bản sửa riêng tư' })).status, 204)
    assert.equal((await request(restore, 'POST', admin, { reason: 'Đã kiểm tra' })).status, 204)
    assert.equal((await get(route)).title, 'Câu đã sửa')
    const history = (await get('admin/history', admin)).items
    assert.deepEqual(history.map(row => [row.action, row.reason, row.admin]), [
      ['restore', 'Đã kiểm tra', 'moderator-fixture'], ['hide', 'Cần kiểm tra nội dung', 'moderator-fixture'],
    ])
    assert.equal((await request(route, 'DELETE', owner)).status, 204)
    assert.equal((await request(route)).status, 404)
    const again = await (await publish(owner)).json()
    assert.equal((await request(`library/${again.id}`, 'DELETE', admin)).status, 204)
    assert.equal((await publish(owner)).status, 409)
    assert.equal((await request(`library/${again.id}`, 'DELETE', owner)).status, 204)
    assert.equal((await request(`admin/publications/${again.id}/restore`, 'POST', admin, {})).status, 409)
    assert.equal((await get('admin/publications?status=withdrawn', admin)).items[0].id, again.id)
    assert.ok((await get('session', owner)).profile.lessons[fixture.id])
    assert.deepEqual((await get('library')).items, [])
    const another = { ...fixture, id: 'delete-fixture' }
    assert.equal((await request('profile', 'PATCH', owner, { lessons: { [another.id]: another } })).status, 204)
    const removed = await (await request(`library/publish/${another.id}`, 'POST', owner, { authorized: true })).json()
    assert.equal((await request('profile', 'PATCH', owner, { lessons: { [another.id]: null } })).status, 204)
    assert.equal((await request(`library/${removed.id}`)).status, 404)
  } finally {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
})
