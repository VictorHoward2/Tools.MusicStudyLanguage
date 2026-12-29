export async function accountRequest(path, method = 'GET', body, username) {
  const headers = { 'X-Han-Ca': '1' }
  if (username) headers['X-Han-Ca-User'] = username
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch(`/api/account/${path}`, {
    method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw Object.assign(new Error('Account request failed'), { status: response.status })
  return response.status === 204 ? undefined : response.json()
}

export function profileFromState({ lessons, bookmarks, progress, reviewQueue, active, showPinyin, showTranslation }) {
  return {
    lessons: Object.fromEntries(lessons.map(item => [item.id, item])),
    bookmarks: Object.fromEntries(bookmarks.map(word => [`${word.text}|${word.pinyin}`, word])),
    positions: Object.fromEntries(Object.entries(progress).map(([id, item]) => [id, item.index])),
    completed: Object.fromEntries(Object.entries(progress).flatMap(([id, item]) => item.done.map(line => [`${id}:${line}`, true]))),
    review: { ...reviewQueue },
    settings: { active, showPinyin, showTranslation },
  }
}

export function stateFromProfile(profile) {
  const progress = Object.fromEntries(Object.entries(profile.positions).map(([id, index]) => [id, { index, done: [] }]))
  for (const key of Object.keys(profile.completed)) {
    const [id, index] = key.split(':')
    const item = progress[id] ??= { index: 0, done: [] }
    item.done.push(Number(index))
  }
  return { lessons: Object.values(profile.lessons), bookmarks: Object.values(profile.bookmarks).reverse(), progress, reviewQueue: { ...profile.review }, ...profile.settings }
}

export function includeGuestData(profile, guest) {
  const local = profileFromState({
    lessons: guest.lessons ?? [], bookmarks: guest.bookmarks ?? [], progress: guest.progress ?? {}, reviewQueue: guest.reviewQueue ?? {},
    active: guest.active ?? 'moon-river', showPinyin: guest.showPinyin ?? true, showTranslation: guest.showTranslation ?? true,
  })
  return Object.fromEntries(Object.keys(profile).map(section => [section, { ...local[section], ...profile[section] }]))
}

export function profileChanges(previous, current) {
  const patch = {}
  for (const [section, entries] of Object.entries(current)) {
    const delta = {}
    for (const key of new Set([...Object.keys(previous[section]), ...Object.keys(entries)])) {
      if (JSON.stringify(entries[key]) !== JSON.stringify(previous[section][key])) delta[key] = entries[key] ?? null
    }
    if (Object.keys(delta).length) patch[section] = delta
  }
  return patch
}

function combinePatches(first, second) {
  return Object.fromEntries([...new Set([...Object.keys(first), ...Object.keys(second)])].map(section => [
    section, { ...first[section], ...second[section] },
  ]))
}

export function startProfileSync(username, initial, onStatus) {
  let baseline = structuredClone(initial)
  let pending = {}
  let sending
  let timer

  function flush() {
    clearTimeout(timer)
    if (sending) return sending
    if (!Object.keys(pending).length) return Promise.resolve(true)
    onStatus('saving')
    sending = (async () => {
      while (Object.keys(pending).length) {
        const patch = pending
        pending = {}
        try { await accountRequest('profile', 'PATCH', patch, username) }
        catch (error) {
          pending = combinePatches(patch, pending)
          onStatus(error.status === 401 ? 'expired' : 'error')
          if (!error.status || error.status === 429 || error.status >= 500) timer = setTimeout(flush, 5000)
          return false
        }
      }
      onStatus('saved')
      return true
    })().finally(() => { sending = undefined })
    return sending
  }

  return {
    save(profile) {
      const snapshot = structuredClone(profile)
      pending = combinePatches(pending, profileChanges(baseline, snapshot))
      baseline = snapshot
      return flush()
    },
    flush,
    dirty: () => Boolean(sending || Object.keys(pending).length),
    close: () => clearTimeout(timer),
  }
}
