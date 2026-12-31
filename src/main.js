import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import '@fontsource-variable/playfair-display'
import HanziWriter from 'hanzi-writer'
import { sample, hasHan, toSimplified, tokensFor, grammarFor, parseLyrics, parseYouTube, timeLabel, localGlossFor } from './lesson.js'
import { audioFormat, audioLimit, loadAudio, removeAudio, saveAudio } from './audio.js'
import { accountRequest, includeGuestData, profileFromState, startProfileSync, stateFromProfile } from './account.js'
import { pronunciationMatch } from './pronunciation.js'
import { canRecord, recordLocally, segmentsToVtt, transcribeLocally } from './local-speech.js'
import { renderAdmin } from './admin.js'
import { mountCat } from './cat.js'
import './style.css'

const icons = import.meta.glob('/node_modules/lucide-static/icons/{audio-lines,music-2,library-big,book-open,book-search,bookmark,circle-help,chevron-right,arrow-up-right,headphones,plus,volume-2,arrow-left,arrow-right,pen-line,sparkles,upload,link-2,x,check,play,rotate-ccw,languages,list,align-left,type,download,search,eye,eye-off,menu,user-round,log-out,mic,square}.svg', { eager: true, query: '?raw', import: 'default' })
const icon = name => icons[`/node_modules/lucide-static/icons/${name}.svg`] ?? ''
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
const han = value => `<span lang="zh">${esc(value)}</span>`
const storageKey = 'han-ca-v1'
function readState() {
  try { return JSON.parse(localStorage.getItem(storageKey)) ?? {} } catch { return {} }
}
const savedState = readState()
let lessons = Array.isArray(savedState.lessons) ? savedState.lessons : []
let bookmarks = Array.isArray(savedState.bookmarks) ? savedState.bookmarks : []
let progress = savedState.progress ?? {}
let reviewQueue = savedState.reviewQueue ?? {}
let lesson = lessons.find(item => item.id === savedState.active) ?? sample
let index = Math.min(Math.max(progress[lesson.id]?.index || 0, 0), lesson.lines.length - 1)
let showPinyin = savedState.showPinyin ?? true
let showTranslation = savedState.showTranslation ?? true
let currentTokens = []
let wordIndex = 0
let panelTab = 'meaning'
let screen = 'study'
let importTab = 'manual'
let config = { youtube: false, ai: false, localSpeech: null }
let lookupVersion = 0
let activeWord
let lookup = new Map()
let lookupHsk
let hskBand = () => ''
let hskLoadFailed = false
const catalog = { q: '', edition: '3', level: 'all', sort: 'relevance', page: 1, items: [], selected: null }
let catalogRequest
let catalogTimer
const analysisPending = new WeakSet()
const translationPending = new WeakSet()
const translationErrors = new WeakMap()
const sentenceSources = {
  'direct-api': 'MyMemory · dịch trực tiếp Trung → Việt',
  'english-pivot': 'MyMemory · dịch qua tiếng Anh trung gian',
  'local-model': 'OPUS-MT · dịch trực tiếp trên máy chủ Hán Ca',
}
let strokeWriters = []
let strokeVersion = 0
let audioURL
let clipEnd = null
let transcription
let microphone
let speakingAttempt
let lyricsSearchController
let lyricsSelectController
let practiceTarget
let review
let account
let profileSync
let syncStatus = 'saved'
let authMode = 'login'
let afterAuth
let activationToken
let libraryPage = 1
let libraryRequest = 0
let publications = new Map()
let lessonOperation
const app = document.querySelector('#app')
const root = location.pathname

function persist() {
  const state = { lessons, bookmarks, progress, reviewQueue, active: lesson.id, showPinyin, showTranslation }
  if (profileSync) {
    profileSync.save(profileFromState(state))
    return true
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(state))
    return true
  } catch {
    toast('Không lưu được dữ liệu học trong trình duyệt này.')
    return false
  }
}
function button(label, glyph, action, className = '', attrs = '') {
  return `<button type="button" class="${className}" data-action="${action}" ${attrs}>${icon(glyph)}${label ? `<span>${label}</span>` : ''}</button>`
}
function iconButton(label, glyph, action, className = 'icon-button', attrs = '') {
  return button('', glyph, action, className, `title="${label}" aria-label="${label}" ${attrs}`)
}
function status() {
  return progress[lesson.id] ??= { index: 0, done: [] }
}
function wordKey(word) { return `${word.text}|${word.pinyin}` }

app.innerHTML = `
  <aside class="sidebar" id="sidebar">
    <a href="${esc(root)}" class="brand" data-action="study" aria-label="Hán Ca, phòng học">
      <img class="logo" src="/han-ca-logo.png" width="43" height="43" alt=""><span><strong>Hán Ca</strong><small>CHINESE THROUGH SONGS</small></span>
    </a>
    <p class="sidebar-label">KHÔNG GIAN HỌC</p>
    <nav aria-label="Điều hướng chính">
      ${button('Phòng học', 'book-open', 'study', 'nav-item')}
      ${button('Thư viện bài hát', 'library-big', 'library', 'nav-item')}
      ${button('Từ điển', 'book-search', 'dictionary', 'nav-item')}
      ${button('Ôn tập', 'rotate-ccw', 'review-hub', 'nav-item')}
      ${button('Từ đã lưu', 'bookmark', 'saved', 'nav-item')}
      ${button('Quản trị', 'user-round', 'admin', 'nav-item', 'hidden')}
    </nav>
    <div class="sidebar-bottom">
      <div class="language"><span class="language-mark" lang="zh">中</span><span><strong>Tiếng Trung</strong><small>Quan Thoại · 简体 / 繁體</small></span></div>
      ${button('Hướng dẫn', 'circle-help', 'help', 'nav-item help-nav')}
    </div>
  </aside>
  <div class="workspace">
    <header class="topbar">
      <div class="breadcrumb">${iconButton('Mở điều hướng', 'menu', 'menu', 'icon-button mobile-menu', 'aria-expanded="false" aria-controls="sidebar"')}<span>Không gian học</span>${icon('chevron-right')}<strong id="crumb">Phòng học</strong></div>
      <div class="top-actions"><div id="account-control">${button('Đăng nhập', 'user-round', 'account', 'secondary top-account')}</div>${button('Nhập bài hát', 'plus', 'import', 'primary top-import')}</div>
    </header>
    <main id="main"></main>
  </div>
  <dialog id="import-dialog">
    <form id="import-form">
      <div class="modal-heading"><div><h2>Nhập bài hát</h2><p>Tạo bài học từ lời hoặc phụ đề tiếng Trung.</p></div>${iconButton('Đóng', 'x', 'close')}</div>
      <div class="dialog-tabs" aria-label="Nguồn bài hát">
        ${button('Dán lời hoặc nhập file', 'align-left', 'mode-manual', 'mode')}
        ${button('Tìm lời bài hát', 'search', 'mode-search', 'mode')}
        ${button('Link YouTube', 'link-2', 'mode-youtube', 'mode')}
        ${button('Tệp âm thanh', 'headphones', 'mode-audio', 'mode')}
      </div>
      <div id="lyrics-search-fields" hidden>
        <label class="field" for="lyrics-search-query">Tên bài hát hoặc ca sĩ</label>
        <div class="lyrics-search-bar">
          <input id="lyrics-search-query" name="lyricsQuery" type="search" maxlength="120" autocomplete="off" placeholder="Ví dụ: 十年人间 hoặc 李常超">
          ${button('Tìm', 'search', 'lyrics-search', 'secondary')}
        </div>
        <label class="consent"><input type="checkbox" name="simplifyLyrics"> Chuyển sang giản thể khi chọn lời</label>
        <p class="hint" id="lyrics-search-status" role="status">Nhập tên bài (tiếng Trung, tiếng Việt hoặc ca sĩ). Nếu chưa thấy, Hán Ca sẽ tự dịch sang tiếng Trung. Dữ liệu từ LRCLIB.</p>
        <ul class="lyrics-results" id="lyrics-results" aria-label="Kết quả tìm lời bài hát" hidden></ul>
      </div>
      <div id="audio-fields" hidden>
        <label class="field">Tệp âm thanh<input name="audio" type="file" accept=".mp3,.wav,.m4a,.flac,.ogg,.webm,.mp4"></label>
        <p class="hint" id="audio-hint"></p>
        <div id="audio-transcription" hidden>
          <label class="consent" id="audio-cloud-consent"><input type="checkbox" name="audioPermission"> Mình đồng ý gửi tệp này tới OpenAI để nhận dạng lời.</label>
          ${button('Nhận dạng tệp với OpenAI', 'sparkles', 'transcribe', 'secondary')}
        </div>
      </div>
      <label class="field">Tên bài hát<input name="title" maxlength="90" placeholder="Ví dụ: Ánh trăng bên sông"></label>
      <div id="youtube-fields" hidden>
        <label class="field">Link YouTube<input name="url" type="text" inputmode="url" autocomplete="off" placeholder="https://www.youtube.com/watch?v=…"></label>
        <p class="hint" id="youtube-hint"></p>
        <div class="youtube-fallback">
          <h3>Dùng bản chép lời hoặc lời cậu có sẵn</h3>
          <p>Mở phần mô tả video rồi chọn <strong>Hiện bản chép lời</strong> nếu có. Chọn tiếng Trung và dán nội dung vào ô bên dưới. Cậu có thể giữ mốc như <code>0:15</code> để nghe lại từng đoạn.</p>
          <p>Nếu video không có bản chép lời tiếng Trung, hãy dán lời cậu có sẵn hoặc chọn tệp TXT, SRT, VTT hay LRC.</p>
          <a id="youtube-transcript-link" class="secondary" target="_blank" rel="noopener noreferrer" hidden>${icon('arrow-up-right')}<span>Mở video để xem bản chép lời</span></a>
        </div>
        <div id="youtube-permission">
          <label class="consent"><input type="checkbox" name="permission"> Mình có quyền nhập lời hoặc phụ đề từ video này.</label>
          ${button('Kết nối YouTube để lấy phụ đề', 'download', 'youtube-connect', 'secondary')}
        </div>
      </div>
      <label class="field">Lời tiếng Trung hoặc phụ đề<textarea name="lyrics" maxlength="100000" rows="5" placeholder="Dán lời ở đây, mỗi câu trên một dòng…"></textarea></label>
      <div class="microphone-tools">
        <div class="microphone-controls">${button('Nhận dạng bằng micro', 'mic', 'microphone', 'secondary')}
          <select name="dictationLocale" aria-label="Ngôn ngữ nhận dạng"><option value="zh-CN">Quan Thoại · giản thể</option><option value="zh-TW">Quan Thoại · phồn thể</option></select></div>
        <label class="consent" id="local-speech-choice" hidden><input name="localSpeech" type="checkbox"> Xử lý trên thiết bị</label>
        <p class="hint" id="microphone-status" role="status">Trình duyệt có thể gửi giọng nói tới dịch vụ nhận dạng của nó.</p>
      </div>
      <label class="file-field">${icon('upload')} <span id="file-label">Chọn tệp TXT, SRT, VTT hoặc LRC</span><input name="file" type="file" accept=".txt,.srt,.vtt,.lrc,text/plain,text/vtt"></label>
      <p class="form-error" id="import-error" role="alert" hidden></p>
      <div class="modal-actions">${button('Hủy', '', 'close', 'secondary')}<button class="primary" type="submit">${icon('arrow-right')}<span>Bắt đầu học</span></button></div>
    </form>
  </dialog>
  <dialog id="auth-dialog" aria-labelledby="auth-title"></dialog>
  <dialog id="lesson-dialog" aria-labelledby="lesson-dialog-title"></dialog>
  <dialog id="pronunciation-dialog" aria-labelledby="pronunciation-title"></dialog>
  <dialog id="help-dialog">
    <div class="modal-heading"><div><h2>Cách học với Hán Ca</h2><p>Đi theo nhịp của riêng cậu.</p></div>${iconButton('Đóng', 'x', 'close')}</div>
    <ol class="help-steps">
      <li><strong>Nhập nội dung.</strong> Dán lời, mở tệp TXT/SRT/VTT/LRC, ghép lời với tệp âm thanh hoặc dán bản chép lời tiếng Trung từ YouTube.</li>
      <li><strong>Đọc từng câu.</strong> Bấm từ tiếng Trung để tra nghĩa, nghe phát âm hoặc xem thứ tự nét.</li>
      <li><strong>Tự kiểm tra.</strong> Ẩn pinyin rồi đọc thành tiếng. Sau khi xem nghĩa và cấu trúc câu, đánh dấu câu đã học.</li>
      <li><strong>Ôn tập.</strong> Mở mục Ôn tập để lật thẻ từ đã lưu hoặc câu đã học. Các mục đánh dấu cần ôn lại được lưu trên trình duyệt này.</li>
    </ol>
    <p class="hint">Dùng phím ← / → để chuyển câu. Phát âm cần giọng tiếng Trung của trình duyệt hoặc hệ điều hành.</p>
  </dialog>
  <dialog id="review-dialog" aria-labelledby="review-title"></dialog>
  <div id="toast" role="status" aria-live="polite"></div>`

mountCat(app)

const main = document.querySelector('#main')
const importDialog = document.querySelector('#import-dialog')
const importForm = document.querySelector('#import-form')
const field = name => importForm.elements.namedItem(name)
const SpeechRecognition = window.SpeechRecognition ?? window.webkitSpeechRecognition
let toastTimer
function toast(text) {
  const element = document.querySelector('#toast')
  element.textContent = text
  element.classList.add('visible')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => element.classList.remove('visible'), 3800)
}

const authDialog = document.querySelector('#auth-dialog')
const lessonDialog = document.querySelector('#lesson-dialog')
const pronunciationDialog = document.querySelector('#pronunciation-dialog')

function paintAccount() {
  const label = { saving: 'Đang đồng bộ', saved: 'Đã đồng bộ', error: 'Chưa đồng bộ', expired: 'Cần đăng nhập lại' }[syncStatus]
  const element = document.querySelector('#account-control')
  const hasFocus = element.contains(document.activeElement)
  document.querySelector('nav [data-action="admin"]').hidden = !account?.admin || syncStatus === 'expired'
  element.innerHTML = account
    ? button(esc(account.username), 'user-round', 'account', 'secondary top-account', `title="${label}"`)
    : button('Đăng nhập', 'user-round', 'account', 'secondary top-account')
  if (hasFocus) element.querySelector('button').focus()
}

function applyState(state) {
  lessons = Array.isArray(state.lessons) ? state.lessons : []
  bookmarks = Array.isArray(state.bookmarks) ? state.bookmarks : []
  progress = state.progress ?? {}
  reviewQueue = state.reviewQueue ?? {}
  lesson = lessons.find(item => item.id === state.active) ?? sample
  index = Math.min(Math.max(progress[lesson.id]?.index ?? 0, 0), lesson.lines.length - 1)
  showPinyin = state.showPinyin ?? true
  showTranslation = state.showTranslation ?? true
  wordIndex = 0
  panelTab = 'meaning'
}

function activateAccount(user, transfer = false) {
  if (account?.username === user.username && syncStatus === 'expired') {
    profileSync.flush()
    return
  }
  profileSync?.close()
  account = { username: user.username, admin: Boolean(user.admin) }
  publications = new Map()
  syncStatus = 'saved'
  const profile = transfer ? includeGuestData(user.profile, readState()) : user.profile
  applyState(stateFromProfile(profile))
  profileSync = startProfileSync(user.username, user.profile, next => {
    if (next === 'error' && syncStatus !== 'error') toast('Có thay đổi chưa đồng bộ. Hãy kiểm tra kết nối.')
    if (next === 'expired') toast('Phiên đã hết hạn. Hãy đăng nhập lại để đồng bộ.')
    syncStatus = next
    paintAccount()
  })
  if (transfer) profileSync.save(profile)
  paintAccount()
  navigate(screen)
}

function paintAuth() {
  if (authMode === 'activate') {
    authDialog.innerHTML = `<form id="auth-form"><div class="modal-heading"><div><h2 id="auth-title">Kích hoạt tài khoản</h2>
      <p>Đặt mật khẩu để bắt đầu dùng tài khoản Hán Ca của cậu.</p></div>${iconButton('Đóng', 'x', 'close')}</div>
      <label class="field">Mật khẩu mới<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="256" required></label>
      <p class="hint">Mật khẩu cần ít nhất 8 ký tự.</p><p class="form-error" id="auth-error" role="alert" hidden></p>
      <div class="modal-actions"><button class="primary" type="submit">Kích hoạt</button></div></form>`
    return
  }
  const signedIn = account && syncStatus !== 'expired'
  const registering = authMode === 'register'
  const guest = readState()
  const hasGuestData = !account && Boolean(guest.lessons?.length || guest.bookmarks?.length || Object.values(guest.progress ?? {}).some(item => item.done?.length))
  authDialog.innerHTML = signedIn
    ? `<div class="modal-heading"><div><h2 id="auth-title">Tài khoản</h2><p>${esc(account.username)}</p></div>${iconButton('Đóng', 'x', 'close')}</div>
      <p class="hint">Bài học, tiến độ và sổ từ được lưu vào tài khoản. Tệp âm thanh lưu trên thiết bị đã nhập tệp.</p>
      <p class="form-error" id="auth-error" role="alert" hidden></p>
      <div class="modal-actions">${button('Đăng xuất', 'log-out', 'logout', 'secondary')}</div>`
    : `<form id="auth-form">
      <div class="modal-heading"><div><h2 id="auth-title">${registering ? 'Tạo tài khoản' : 'Đăng nhập'}</h2><p>Lưu từ, tiến độ và thẻ ôn để mở lại trên thiết bị khác.</p></div>${iconButton('Đóng', 'x', 'close')}</div>
      <label class="field">Tên đăng nhập<input name="username" autocomplete="username" maxlength="32" minlength="3" required ${account ? `value="${esc(account.username)}" readonly` : ''}></label>
      <label class="field">Mật khẩu<input name="password" type="password" autocomplete="${registering ? 'new-password' : 'current-password'}" ${registering ? 'minlength="8"' : ''} maxlength="256" required></label>
      ${registering ? '<p class="hint">Tên gồm 3–32 ký tự, dùng chữ a–z, số, dấu chấm, gạch ngang hoặc gạch dưới. Mật khẩu tối thiểu 8 ký tự.</p>' : ''}
      ${hasGuestData ? '<label class="consent"><input name="transfer" type="checkbox"> Chép bài, tiến độ và từ đã lưu từ trình duyệt này vào tài khoản.</label>' : ''}
      <p class="form-error" id="auth-error" role="alert" hidden></p>
      <div class="modal-actions">${account ? '' : button(registering ? 'Đã có tài khoản' : 'Tạo tài khoản', '', 'auth-mode', 'secondary')}<button class="primary" type="submit">${registering ? 'Đăng ký' : 'Đăng nhập'}</button></div>
    </form>`
}

function authError(message) {
  const error = document.querySelector('#auth-error')
  if (!error) return
  error.hidden = false
  error.textContent = message
}

function openAuth(callback) {
  afterAuth = callback
  authMode = 'login'
  paintAuth()
  if (!authDialog.open) authDialog.showModal()
}

function requireAccount(callback) {
  if (account && syncStatus !== 'expired') callback()
  else openAuth(callback)
}

authDialog.addEventListener('submit', async event => {
  event.preventDefault()
  const form = event.target
  const personal = new FormData(form)
  const submit = form.querySelector('[type="submit"]')
  const mode = authMode
  submit.disabled = true
  for (const button of form.querySelectorAll('[data-action="auth-mode"], [data-action="close"]')) button.disabled = true
  try {
    const payload = mode === 'activate' ? { token: activationToken, password: personal.get('password') }
      : { username: personal.get('username'), password: personal.get('password') }
    const user = await accountRequest(mode, 'POST', payload)
    const callback = afterAuth
    activateAccount(user, personal.has('transfer'))
    authDialog.close()
    afterAuth = undefined
    callback?.()
    if (mode === 'activate') { activationToken = undefined; navigate(user.admin ? 'admin' : 'study') }
    toast(mode === 'activate' ? 'Đã kích hoạt tài khoản.' : mode === 'register' ? 'Đã tạo tài khoản.' : 'Đã đăng nhập.')
  } catch (error) {
    if (mode === 'activate') {
      authError({
        400: 'Mật khẩu cần ít nhất 8 ký tự và tối đa 256 byte.',
        403: 'Trang không gửi được yêu cầu kích hoạt. Cậu hãy mở lại liên kết trên hanca.thichtuhoc.com rồi thử lại.',
        404: 'Liên kết đã dùng hoặc hết hạn. Nếu vừa đặt mật khẩu, hãy thử đăng nhập bằng mật khẩu đó.',
        429: 'Có quá nhiều lần thử. Cậu đợi một lúc rồi thử lại nhé.',
      }[error.status] ?? 'Chưa xác nhận được kết quả kích hoạt. Cậu hãy thử đăng nhập bằng mật khẩu vừa đặt. Nếu chưa được, mở lại liên kết kích hoạt.')
      return
    }
    authError({
      400: 'Tên đăng nhập hoặc mật khẩu chưa đúng định dạng.',
      401: 'Tên đăng nhập hoặc mật khẩu không đúng.',
      409: 'Tên đăng nhập đã được sử dụng.',
      429: 'Có quá nhiều lần thử. Hãy đợi một lúc rồi thử lại.',
    }[error.status] ?? 'Chưa kết nối được với máy chủ. Hãy thử lại.')
  } finally {
    submit.disabled = false
    for (const button of form.querySelectorAll('[data-action="auth-mode"], [data-action="close"]')) button.disabled = false
  }
})

authDialog.addEventListener('cancel', event => {
  if (authDialog.querySelector('[type="submit"]:disabled')) event.preventDefault()
})

async function logout(element) {
  element.disabled = true
  try {
    if (!await profileSync.flush()) return authError('Còn dữ liệu chưa đồng bộ. Hãy kết nối lại rồi thử đăng xuất.')
    await accountRequest('logout', 'POST', undefined, account.username)
    profileSync.close()
    profileSync = undefined
    account = undefined
    publications = new Map()
    applyState(readState())
    authDialog.close()
    paintAccount()
    navigate('study')
    toast('Đã đăng xuất.')
  } catch { authError('Chưa đăng xuất được. Hãy thử lại.') }
  finally { element.disabled = false }
}

window.addEventListener('online', () => profileSync?.flush())
window.addEventListener('beforeunload', event => {
  if (profileSync?.dirty()) { event.preventDefault(); event.returnValue = '' }
})

function navigate(view) {
  if ((view === 'saved' || view === 'review-hub') && (!account || syncStatus === 'expired')) {
    openAuth(() => navigate(view))
    return
  }
  if (audioURL) {
    const audio = document.querySelector('#lesson-audio')
    audio?.pause()
    URL.revokeObjectURL(audioURL)
    audioURL = undefined
  }
  if (screen === 'dictionary') {
    clearTimeout(catalogTimer)
    catalogRequest?.abort()
  }
  screen = view
  if (view === 'admin' && location.hash !== '#quan-tri') history.replaceState(null, '', '#quan-tri')
  if (view !== 'admin' && location.hash === '#quan-tri') history.replaceState(null, '', location.pathname + location.search)
  app.classList.remove('nav-open')
  document.querySelector('.mobile-menu').setAttribute('aria-expanded', 'false')
  document.querySelector('#crumb').textContent = { study: 'Phòng học', library: 'Thư viện bài hát', dictionary: 'Từ điển', saved: 'Từ đã lưu', 'review-hub': 'Ôn tập', admin: 'Quản trị' }[view]
  for (const tab of app.querySelectorAll('.nav-item[data-action]')) {
    if (tab.dataset.action === view) tab.setAttribute('aria-current', 'page')
    else tab.removeAttribute('aria-current')
  }
  if (view === 'study') renderStudy()
  if (view === 'library') renderLibrary()
  if (view === 'dictionary') renderCatalog()
  if (view === 'saved') renderSaved()
  if (view === 'review-hub') renderReviewHub()
  if (view === 'admin') renderAdmin(main, { account: syncStatus === 'expired' ? undefined : account, button, esc })
}

function renderStudy() {
  const demo = lesson.id === sample.id
  main.innerHTML = `
    <section class="hero">
      <div class="hero-art"></div>
      <div class="hero-content">
        <div class="hero-kicker">${icon('music-2')}${demo ? 'BÀI HỌC MẪU' : lesson.public ? 'BÀI HỌC CÔNG KHAI' : 'BÀI HÁT CỦA CẬU'}</div>
        <h1>${esc(lesson.title)}</h1>
        ${demo ? `<div class="hero-han" lang="zh">${sample.han}</div>` : ''}
        <div class="hero-meta"><span>${icon('headphones')} Tiếng Quan Thoại</span><i></i><span>${lesson.lines.length} câu hát</span></div>
      </div>
    </section>
    ${!account && !demo && !lesson.public ? guestLessonNote(lesson) : ''}
    ${account && !demo && !lesson.public ? `<div class="lesson-sharing">${button('Quyền xem bài', '', 'lesson-visibility', 'secondary', `data-id="${esc(lesson.id)}"`)}</div>` : ''}
    ${lesson.video ? `<section class="video-card" aria-label="Video YouTube"><div id="video-target"></div><div class="video-toolbar">${button('Mở video tại đây', 'play', 'video', 'secondary')}<a href="https://www.youtube.com/watch?v=${esc(lesson.video)}" target="_blank" rel="noopener noreferrer">Xem trên YouTube ${icon('arrow-up-right')}</a></div></section>` : ''}
    ${lesson.audio ? '<section class="video-card audio-card" aria-label="Tệp âm thanh"><audio id="lesson-audio" controls preload="metadata"></audio><p class="hint" id="audio-status" role="status">Đang mở tệp âm thanh…</p></section>' : ''}
    <div class="study-grid lesson-grid">
      <section class="card sentence-card" id="sentence-card" aria-label="Học từng câu"></section>
      <aside class="card word-card" id="word-card" aria-label="Giải nghĩa từ"></aside>
      <section class="card sentence-meaning-card" id="sentence-meaning-card" aria-labelledby="sentence-meaning-title"></section>
      <section class="card grammar-card" id="grammar-card"></section>
      <section class="card playlist-card" id="playlist-card"></section>
    </div>`
  renderLine()
  if (lesson.audio) attachAudio(lesson)
}

function renderLine() {
  const line = lesson.lines[index]
  currentTokens = tokensFor(line)
  if (!currentTokens[wordIndex]?.selectable) wordIndex = currentTokens.findIndex(word => word.selectable)
  const done = status().done.includes(index)
  const total = lesson.lines.length
  document.querySelector('#sentence-card').innerHTML = `
    <div class="card-top"><div class="label-with-icon">${icon('audio-lines')}<span>CÂU HÁT</span></div>
      <div class="step-counter"><strong>${String(index + 1).padStart(2, '0')}</strong><span> / ${String(total).padStart(2, '0')}</span></div>
    </div>
    <div class="line-progress" aria-label="Vị trí câu hiện tại"><div style="width:${(index + 1) / total * 100}%"></div></div>
    <div class="sentence-body">
      <div class="sentence-label"><span>${Number.isFinite(line.start) ? timeLabel(line.start) : 'HÁN TỰ & PINYIN'}</span>
        ${button('Pinyin', showPinyin ? 'eye' : 'eye-off', 'toggle-pinyin', 'text-button pinyin-toggle', `aria-pressed="${showPinyin}"`)}
      </div>
      <div class="tokens">${currentTokens.map((word, i) => {
        if (!word.selectable) return /^\s+$/u.test(word.text) ? ' ' : `<span class="punctuation">${esc(word.text)}</span>`
        return `<button class="token" type="button" data-action="word" data-index="${i}" aria-pressed="${i === wordIndex}">${han(word.text)}${showPinyin ? `<small>${esc(word.pinyin)}</small>` : ''}</button>`
      }).join('')}</div>
      <div class="listen-actions">${button('Nghe phát âm', 'volume-2', 'speak-line', 'secondary listen')}
        ${button('Luyện nói', 'mic', 'practice-line', 'secondary listen')}
        ${(lesson.video || lesson.audio) && Number.isFinite(line.start) ? button('Nghe đoạn hát', 'play', 'media-line', 'secondary listen') : ''}</div>
    </div>
    <div class="sentence-actions">
      ${button('Câu trước', 'arrow-left', 'prev', 'secondary', index === 0 ? 'disabled' : '')}
      ${button(done ? 'Đã học' : 'Đánh dấu đã học', 'check', 'done', 'text-button done-button', `aria-pressed="${done}"`)}
      ${button('Câu tiếp', 'arrow-right', 'next', 'primary next', index === total - 1 ? 'disabled' : '')}
    </div>`
  renderSentenceMeaning()
  renderGrammar()
  renderPlaylist()
  renderWord()
}

function meaningFor(line) {
  if (line.sentenceMeaning) return line.sentenceMeaning.text
  return line.translation || line.analysis?.translation
}

function renderSentenceMeaning() {
  const line = lesson.lines[index]
  const meaning = meaningFor(line)
  const source = line.sentenceMeaning ? sentenceSources[line.sentenceMeaning.source] :
    line.translation ? 'Chú giải của Hán Ca' : 'OpenAI · bản dịch từ phần phân tích'
  const pending = translationPending.has(line)
  const error = translationErrors.get(line)
  document.querySelector('#sentence-meaning-card').innerHTML = `
    <div class="section-title"><span class="section-icon mint">${icon('languages')}</span><div><h2 id="sentence-meaning-title">Giải nghĩa câu</h2></div>
      ${meaning ? iconButton(showTranslation ? 'Ẩn bản dịch' : 'Hiện bản dịch', showTranslation ? 'eye-off' : 'eye', 'toggle-translation', 'icon-button mini') : ''}</div>
    <div class="sentence-meaning-body" role="status">
      ${meaning && showTranslation ? `<p class="sentence-meaning-text">${esc(meaning)}</p><p class="muted">${esc(source || '')}</p>` : ''}
      ${meaning && !showTranslation ? '<p class="muted">Đã ẩn bản dịch.</p>' : ''}
      ${pending ? '<p class="muted">Đang dịch câu này…</p>' : ''}
      ${error ? `<p class="muted">${esc(error)}</p>` : ''}
    </div>
    ${!line.sentenceMeaning && !line.translation && !pending ? `<div class="analysis-action">${button(error ? 'Thử dịch lại' : 'Dịch câu này', 'languages', 'translate-sentence', 'secondary')}<small>Gửi câu đang học tới MyMemory để dịch.</small></div>` : ''}`
}

async function requestSentenceMeaning() {
  const line = lesson.lines[index]
  if (translationPending.has(line)) return
  const isCurrent = () => screen === 'study' && lesson.lines[index] === line
  translationPending.add(line)
  translationErrors.delete(line)
  renderSentenceMeaning()
  try {
    const response = await fetch('/api/sentence-translation', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: line.text }),
      signal: AbortSignal.timeout(23_000),
    })
    if (!response.ok) {
      translationErrors.set(line, response.status === 429 ? 'Đang có nhiều lượt dịch. Cậu đợi một chút rồi thử lại nhé.' :
        response.status === 400 ? 'Câu này cần có Hán tự và dài tối đa 240 ký tự.' : 'Chưa dịch được câu này. Cậu có thể thử lại.')
      return
    }
    line.sentenceMeaning = await response.json()
    if (isCurrent()) showTranslation = true
    persist()
  } catch {
    translationErrors.set(line, 'Chưa dịch được câu này. Cậu có thể thử lại.')
  } finally {
    translationPending.delete(line)
    if (isCurrent()) renderSentenceMeaning()
  }
}

function renderGrammar() {
  const line = lesson.lines[index]
  const analysis = line.analysis
  const items = analysis?.grammar ?? grammarFor(line)
  document.querySelector('#grammar-card').innerHTML = `
    <div class="section-title"><span class="section-icon peach">${icon('align-left')}</span><div><h2>Cấu trúc câu</h2><p>${analysis ? 'Giải thích theo ngữ cảnh' : line.grammar ? 'Tìm hiểu cách câu hát được tạo thành' : 'Mẫu ngữ pháp nhận diện tự động'}</p></div></div>
    <div class="grammar-list">${items.length ? items.map(item => `<article><h3>${esc(item.pattern)}</h3><p>${esc(item.detail)}</p></article>`).join('') : '<p class="muted">Chưa nhận diện được mẫu ngữ pháp rõ ràng trong câu này.</p>'}</div>
    ${!line.grammar && !analysis && config.ai ? `<div class="analysis-action">${button(analysisPending.has(line) ? 'Đang phân tích…' : 'Dịch và phân tích chi tiết', 'sparkles', 'analyze', 'secondary', analysisPending.has(line) ? 'disabled' : '')}<small>Gửi câu đang học tới OpenAI.</small></div>` : ''}`
}

function renderPlaylist() {
  const { done } = status()
  document.querySelector('#playlist-card').innerHTML = `
    <div class="playlist-heading">
      <div class="section-title"><span class="section-icon mint">${icon('list')}</span><div><h2>Danh sách câu hát</h2><p>${done.length} / ${lesson.lines.length} câu đã học</p></div></div>
      ${done.length ? button('Ôn câu đã học', 'rotate-ccw', 'review-current', 'secondary') : ''}
    </div>
    <ol class="playlist">${lesson.lines.map((line, i) => `<li>
      <button type="button" data-action="jump" data-index="${i}" ${i === index ? 'aria-current="step"' : ''}>
        <span class="playlist-number">${done.includes(i) ? icon('check') : String(i + 1).padStart(2, '0')}</span>${han(line.text)}
        <span class="playlist-time">${timeLabel(line.start)}</span>${icon('chevron-right')}
      </button></li>`).join('')}</ol>`
}

function renderWord() {
  const token = currentTokens[wordIndex]
  const line = lesson.lines[index]
  const item = line.analysis?.words?.find(word => word.word === token?.text)
  activeWord = token && {
    text: token.text, pinyin: token.pinyin,
    local: item?.meanings?.length ? [item.type, item.meanings] : token.local,
    contextualType: Boolean(item?.type || line.words),
    type: item?.type,
  }
  paintWord()
}

function paintWord() {
  strokeVersion++
  strokeWriters = []
  const box = document.querySelector('#word-card')
  if (!activeWord) { box.innerHTML = '<p class="muted">Chọn một từ để tra cứu.</p>'; return }
  const word = { ...activeWord, local: activeWord.local ?? localGlossFor(activeWord.text) }
  const bookmarked = account && bookmarks.some(item => wordKey(item) === wordKey(word))
  const chars = [...word.text].filter(hasHan)
  box.innerHTML = `
    <div class="word-heading"><div class="label-with-icon">${icon('book-open')}<span>GIẢI NGHĨA TỪ</span></div>${iconButton(bookmarked ? 'Bỏ lưu từ' : 'Lưu từ', 'bookmark', 'bookmark', 'icon-button bookmark-button', `aria-pressed="${Boolean(bookmarked)}"`)}</div>
    ${screen === 'dictionary' ? button('Về kết quả', 'arrow-left', 'catalog-back', 'text-button catalog-back') : ''}
    <div class="word-feature">
      <div class="featured-han" lang="zh">${esc(word.text)}</div>
      <div class="word-pronunciation"><span>${esc(word.pinyin)}</span>${iconButton('Nghe phát âm từ', 'volume-2', 'speak-word', 'icon-button sound-button')}${iconButton('Luyện phát âm từ', 'mic', 'practice-word', 'icon-button sound-button')}</div>
      <div class="word-hsk" id="word-hsk" aria-label="Cấp từ vựng HSK">${wordHskLabels(word.text)}</div>
      <div class="word-type" id="word-type">${wordTypeLabel(word)}</div>
    </div>
    <div class="word-tabs" aria-label="Nội dung từ vựng">
      ${button('Nghĩa của từ', 'book-open', 'meaning', 'word-tab', `aria-pressed="${panelTab === 'meaning'}"`)}
      ${button('Cách viết', 'pen-line', 'writing', 'word-tab', `aria-pressed="${panelTab === 'writing'}"`)}
    </div>
    <div class="word-details">${panelTab === 'meaning' ? `
      ${word.local ? `<h3 class="dictionary-language">Nghĩa tiếng Việt</h3><p class="dictionary-source">Chú giải của Hán Ca</p>
        <ul class="definitions">${word.local[1].map(note => `<li>${esc(note)}</li>`).join('')}</ul>` : ''}
      <div id="dictionary"></div>`
      : `<div class="stroke-grid">${chars.map((character, i) => `<div class="stroke-item"><div class="stroke-square" id="stroke-${i}" aria-label="Thứ tự nét chữ ${esc(character)}"></div>${han(character)}</div>`).join('')}</div>
      <div class="stroke-actions">${button('Thứ tự nét', 'play', 'animate', 'secondary', 'disabled')}${button('Tập viết', 'pen-line', 'quiz', 'secondary', 'disabled')}</div>`}</div>
    <div class="word-footer">${icon('sparkles')}${screen === 'study' ? 'Chạm vào một từ trong câu để khám phá.' : 'Ôn nghĩa, nghe phát âm rồi thử viết lại.'}</div>`
  if (panelTab === 'meaning') loadDictionary(word)
  else loadStrokes(chars)
}

function wordHskLabels(word) {
  if (!lookupHsk) return `<small>${hskLoadFailed ? 'Chưa tải được danh sách HSK' : 'Đang tra cấp HSK…'}</small>`
  const levels = lookupHsk(word)
  if (!levels) return '<small>Chưa có trong hai danh sách HSK</small>'
  const { current, previous } = levels
  return `${current ? `<span class="hsk-badge" title="HSK 3.0 · Đề cương 2025">HSK 3.0 · Cấp ${hskBand(current)}</span>` : ''}
    ${previous ? `<span class="hsk-badge hsk-previous" title="HSK 2.0 · Danh sách sáu cấp">HSK 2.0 · Cấp ${hskBand(previous)}</span>` : ''}`
}

function wordTypeLabel(word) {
  const type = word.type || (word.local ?? localGlossFor(word.text))?.[0] || lookupHsk?.(word.text)?.types.join(' / ')
  const label = word.contextualType ? 'Từ loại trong câu' : 'Từ loại thường gặp'
  return `<span>${label}</span><span class="word-tag">${esc(type || (lookupHsk || hskLoadFailed ? 'Chưa có dữ liệu' : 'Đang tra…'))}</span>`
}

const hskReady = import('./hsk.js').then(hsk => {
  lookupHsk = hsk.lookupHsk
  hskBand = hsk.hskBand
}).catch(() => { hskLoadFailed = true }).then(() => {
  const label = document.querySelector('#word-hsk')
  if (label && activeWord) label.innerHTML = wordHskLabels(activeWord.text)
  const type = document.querySelector('#word-type')
  if (type && activeWord) type.innerHTML = wordTypeLabel(activeWord)
  const filter = document.querySelector('#saved-hsk')
  if (filter) {
    filter.disabled = !lookupHsk
    updateSavedList()
  }
})

async function getDictionary(spelling) {
  if (!lookup.has(spelling)) {
    const response = await fetch(`/api/dictionary/lookup?word=${encodeURIComponent(spelling)}`)
    if (!response.ok) throw Error()
    lookup.set(spelling, await response.json())
  }
  return lookup.get(spelling)
}

function vietnameseSource(source, headword) {
  return source === 'wiktionary'
    ? `<a href="https://vi.wiktionary.org/wiki/${encodeURIComponent(headword)}" target="_blank" rel="noopener noreferrer">Wiktionary tiếng Việt</a> · trực tiếp Trung → Việt`
    : '<a href="https://github.com/ph0ngp/CVDICT" target="_blank" rel="noopener noreferrer">CVDICT</a> · dịch qua tiếng Anh trung gian'
}

function vietnameseDefinitions(vietnamese) {
  if (!vietnamese) return ''
  const { source, entries } = vietnamese
  return `<section class="dictionary-vietnamese">
    <h3 class="dictionary-language">Nghĩa tiếng Việt</h3>
    <ul class="dictionary-entries vietnamese-entries">${entries.map(entry => `<li>
      ${entry.reading && entries.length > 1 ? `<small>${esc(entry.reading)}</small>` : ''}
      ${entry.meanings.map(meaning => `<p>${esc(meaning)}</p>`).join('')}
      <small class="dictionary-source">${vietnameseSource(source, entry.word)}</small>
    </li>`).join('')}</ul>
  </section>`
}

async function loadDictionary(word) {
  const version = ++lookupVersion
  const box = document.querySelector('#dictionary')
  try {
    const { entries, vietnamese, parts } = await getDictionary(word.text)
    if (version !== lookupVersion || !box.isConnected) return
    const hasVietnamese = Boolean(word.local || vietnamese)
    const translated = word.local ? '' : vietnameseDefinitions(vietnamese)
    const english = entries.length ? `<details class="dictionary-extra" ${hasVietnamese ? '' : 'open'}><summary>CC-CEDICT · nghĩa tiếng Anh</summary>
      <ul class="dictionary-entries">${entries.map(entry => `<li><div><strong>${han(entry.simplified)}${entry.traditional !== entry.simplified ? ` / ${han(entry.traditional)}` : ''}</strong> <small>${esc(entry.reading)}</small></div><span>${esc(entry.meanings.join(' · '))}</span></li>`).join('')}</ul></details>` : ''
    const missing = !hasVietnamese && !parts.length
      ? `<p class="muted">${entries.length ? 'Chưa có nghĩa tiếng Việt cho từ này.' : 'Chưa tìm thấy giải nghĩa trong từ điển của Hán Ca.'}</p>` : ''
    box.innerHTML = translated + english + dictionaryPartsHtml(parts, hasVietnamese) + missing
  } catch {
    if (box.isConnected && !word.local) box.innerHTML = '<p class="muted">Không thể tải từ điển. Chọn lại từ để thử lại.</p>'
  }
}

function dictionaryPartsHtml(parts, hasVietnamese) {
  if (!parts.length) return ''
  return `<section class="dictionary-parts">
    <h3>Gợi ý tra từng phần</h3>
    ${hasVietnamese ? '' : '<p>Chưa có nghĩa cho cả cụm. Các nghĩa dưới đây thuộc từng phần.</p>'}
    <ul>${parts.map(part => {
      const local = localGlossFor(part.word)
      const vietnamese = part.vietnamese
      const entries = vietnamese?.entries ?? part.entries
      const meanings = local?.[1] ?? [...new Set(entries.flatMap(entry => entry.meanings))].slice(0, 4)
      const source = local ? esc(local[0]) : vietnamese ? vietnameseSource(vietnamese.source, entries[0].word) : 'CC-CEDICT · tiếng Anh'
      const reading = tokensFor({ text: part.word }).map(token => token.pinyin).join(' ')
      return `<li>
        <div>${han(part.word)} <small>${esc(reading)}</small></div>
        <p>${esc(meanings.join(' · '))}</p>
        <small>${source}</small>
      </li>`
    }).join('')}</ul></section>`
}

async function loadStrokes(chars) {
  const version = strokeVersion
  const entries = await Promise.all(chars.map(async (character, i) => {
    const box = document.querySelector(`#stroke-${i}`)
    try {
      const response = await fetch(`/api/strokes/${encodeURIComponent(character)}`)
      if (!response.ok) throw Error()
      const data = await response.json()
      if (version !== strokeVersion || !box?.isConnected) return null
      return HanziWriter.create(box, character, { width: 68, height: 68, padding: 7, strokeColor: '#245b4b', outlineColor: '#c0d5c8', drawingColor: '#245b4b', delayBetweenStrokes: 150, charDataLoader: (_char, done) => done(data) })
    } catch {
      if (box?.isConnected) box.innerHTML = `<span title="Chưa có dữ liệu nét">${han(character)}</span>`
      return null
    }
  }))
  if (version !== strokeVersion) return
  strokeWriters = entries.filter(Boolean)
  document.querySelectorAll('.stroke-actions button').forEach(button => { button.disabled = !strokeWriters.length })
  if (!strokeWriters.length) toast('Chưa có dữ liệu nét cho những chữ này.')
}

function guestLessonNote(item) {
  return `<div class="card guest-lesson-note"><div><strong>Cậu có thể học tiếp bài này trên trình duyệt này.</strong>
    <p>Muốn mở bài trên thiết bị khác? Đăng nhập để lưu vào tài khoản.</p></div>
    ${button('Đăng nhập để lưu', 'user-round', 'save-guest-lesson', 'secondary', `data-id="${esc(item.id)}"`)}</div>`
}

function personalLibrary() {
  return lessons.length ? `<div class="library-grid">${lessons.map(item => {
    const count = progress[item.id]?.done?.length ?? 0
    const visibility = publications.get(item.id)
    const label = !account ? 'Trên trình duyệt này' : visibility?.hidden ? 'Riêng tư · Đã gỡ khỏi thư viện chung' : visibility ? 'Công khai' : 'Riêng tư'
    return `<article class="card library-item personal-lesson"><span class="section-icon mint">${icon('music-2')}</span>
      <div><h3>${esc(item.title)}</h3><p>${esc(label)} · ${count} / ${item.lines.length} câu đã học</p></div>
      ${iconButton('Mở bài học', 'arrow-up-right', 'open-personal-lesson', 'icon-button', `data-id="${esc(item.id)}"`)}
      <div class="library-tools">
        ${account ? button('Quyền xem', '', 'lesson-visibility', 'secondary', `data-id="${esc(item.id)}"`) : button('Đăng nhập để lưu', '', 'save-guest-lesson', 'secondary', `data-id="${esc(item.id)}"`)}
        ${button('Sửa', '', 'edit-lesson', 'text-button', `data-id="${esc(item.id)}"`)}
        ${button('Xóa', '', 'delete-lesson', 'text-button library-delete', `data-id="${esc(item.id)}"`)}
      </div></article>`
  }).join('')}</div>` : '<p class="muted empty">Bài cậu nhập sẽ xuất hiện ở đây.</p>'
}

function renderLibrary() {
  main.innerHTML = `<div class="page-intro"><h1>Thư viện bài hát</h1></div>
    <section class="library-section"><h2>Bài của cậu</h2><div id="personal-library">${personalLibrary()}</div></section>
    <section class="library-section"><h2>Thư viện chung</h2>
      <div class="library-grid"><article class="card library-item"><span class="section-icon mint">${icon('music-2')}</span>
        <div><h3>${esc(sample.title)}</h3><p>Bài mẫu · ${sample.lines.length} câu</p></div>
        ${iconButton('Mở bài mẫu', 'arrow-up-right', 'open-sample', 'icon-button')}</article></div>
      <div id="public-library" aria-live="polite"></div></section>`
  loadLibrary()
}

async function refreshPublications() {
  const current = account
  if (!current) return
  const rows = await accountRequest('library/mine')
  if (current === account) publications = new Map(rows.map(row => [row.lessonId, row]))
}

async function loadLibrary() {
  const request = ++libraryRequest
  const box = main.querySelector('#public-library')
  const personal = main.querySelector('#personal-library')
  box.textContent = 'Đang tải thư viện chung…'
  refreshPublications().then(() => {
    if (personal.isConnected && request === libraryRequest) personal.innerHTML = personalLibrary()
  }).catch(() => {})
  try {
    const { items, hasNext } = await accountRequest(`library?page=${libraryPage}`)
    if (!box.isConnected || request !== libraryRequest) return
    if (!items.length && libraryPage > 1) { libraryPage--; return loadLibrary() }
    box.innerHTML = items.length ? `<div class="library-grid">${items.map(item => `<article class="card library-item"><span class="section-icon mint">${icon('music-2')}</span>
      <div><h3>${esc(item.title)}</h3><p>${item.lineCount} câu</p></div>
      ${iconButton('Mở bài công khai', 'arrow-up-right', 'open-public-lesson', 'icon-button', `data-id="${esc(item.id)}"`)}</article>`).join('')}</div>
      ${libraryPage > 1 || hasNext ? `<div class="catalog-pagination">${button('Trang trước', 'arrow-left', 'public-page', 'secondary', `data-step="-1" ${libraryPage === 1 ? 'disabled' : ''}`)}<span>Trang ${libraryPage}</span>${button('Trang sau', 'arrow-right', 'public-page', 'secondary', `data-step="1" ${hasNext ? '' : 'disabled'}`)}</div>` : ''}`
      : '<p class="muted empty">Chưa có bài do cộng đồng đăng.</p>'
  } catch {
    if (box.isConnected && request === libraryRequest) box.innerHTML = button('Thử tải lại', 'rotate-ccw', 'retry-library', 'secondary')
  }
}

async function openPublicLesson(id) {
  const page = screen
  try {
    const item = await accountRequest(`library/${encodeURIComponent(id)}`)
    if (screen === page) selectLesson(item)
  } catch { toast('Bài này hiện không còn trong thư viện chung.'); if (screen === 'library') loadLibrary() }
}

function saveGuestLesson(id) {
  const item = lessons.find(song => song.id === id)
  if (!item) return
  const guestProgress = progress[id]
  requireAccount(() => {
    if (!lessons.some(song => song.id === id)) {
      lessons.push(item)
      if (guestProgress) progress[id] = guestProgress
    }
    selectLesson(lessons.find(song => song.id === id))
    openLessonDialog('visibility', id)
  })
}

function showLessonDialog(title, body, label) {
  lessonDialog.innerHTML = `<form><div class="modal-heading"><h2 id="lesson-dialog-title">${esc(title)}</h2>${iconButton('Đóng', 'x', 'close')}</div>
    ${body}<p class="form-error" role="alert" hidden></p><div class="modal-actions">
    ${button('Hủy', '', 'close', 'secondary')}<button class="primary" type="submit">${esc(label)}</button></div></form>`
  if (!lessonDialog.open) lessonDialog.showModal()
}

function openLessonDialog(mode, id) {
  const item = lessons.find(song => song.id === id)
  if (!item) return
  lessonOperation = { mode, id, audio: item?.audio }
  if (mode === 'edit') {
    const timed = item.lines.every(line => Number.isFinite(line.start) && line.end > line.start)
    const lyrics = timed ? segmentsToVtt(item.lines.map(line => ({ ...line, text: line.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') }))) : item.lines.map(line => line.text).join('\n')
    lessonOperation.lyrics = lyrics
    lessonOperation.timed = timed
    showLessonDialog('Sửa bài hát', `<label class="field">Tên bài<input name="title" required maxlength="300" value="${esc(item.title)}"></label>
      <label class="field">Lời tiếng Trung<textarea name="lyrics" required rows="8">${esc(lyrics)}</textarea></label>
      <p class="hint">${timed ? 'Giữ các dòng mốc thời gian nếu muốn phát theo câu. ' : ''}Tiến độ và bản dịch của các câu bị thay đổi sẽ được đặt lại. Nếu bài đang công khai, bản công khai cũng được cập nhật.</p>`, 'Lưu thay đổi')
  } else if (mode === 'delete') {
    showLessonDialog('Xóa bài hát', `<p class="hint">Xóa <strong>${esc(item.title)}</strong> cùng tiến độ và các bản dịch của bài. Nếu đã đăng, bài cũng sẽ được gỡ khỏi thư viện chung.</p>`, 'Xóa bài')
  } else {
    const current = publications.get(id)
    showLessonDialog('Quyền xem bài', `<p class="hint">${esc(item.title)}</p>
      <fieldset class="visibility-options"><legend>Ai có thể xem?</legend>
        <label><input type="radio" name="visibility" value="private" ${!current || current.hidden ? 'checked' : ''}><span><strong>Riêng tư</strong><small>Chỉ cậu xem được trong tài khoản của mình.</small></span></label>
        <label><input type="radio" name="visibility" value="public" ${current && !current.hidden ? 'checked' : ''} ${current?.hidden ? 'disabled' : ''}><span><strong>Công khai</strong><small>Tên, lời và link YouTube nếu có sẽ xuất hiện trong thư viện chung.</small></span></label>
      </fieldset>
      ${current?.hidden === 1 ? '<p class="hint">Quản trị viên đã gỡ bài này. Nếu cậu chọn rút bài, admin sẽ không thể khôi phục bản công khai.</p>' : ''}
      ${current?.hidden === 2 ? '<p class="hint">Cậu đã rút bản công khai khỏi thư viện chung.</p>' : ''}
      <label class="consent" data-publish-confirm hidden><input type="checkbox" name="authorized"> Mình có quyền chia sẻ nội dung bài này.</label>`, 'Lưu riêng tư')
    lessonOperation.publication = current
    updateVisibilityForm()
  }
}

function updateVisibilityForm() {
  const form = lessonDialog.querySelector('form')
  const isPublic = form.elements.visibility.value === 'public'
  const confirm = isPublic && !lessonOperation.publication
  form.querySelector('[data-publish-confirm]').hidden = !confirm
  form.elements.authorized.required = confirm
  form.querySelector('[type="submit"]').textContent = confirm ? 'Đăng công khai' : isPublic ? 'Giữ công khai' : lessonOperation.publication?.hidden === 1 ? 'Rút bản công khai' : 'Lưu riêng tư'
}

async function showVisibility(id) {
  try {
    await refreshPublications()
    if (screen === 'library' || (screen === 'study' && lesson.id === id)) openLessonDialog('visibility', id)
  } catch { toast('Chưa kiểm tra được quyền xem. Cậu thử lại nhé.') }
}

function editLesson(item, title, submittedLyrics, operation) {
  if (!title) return 'Cậu hãy nhập tên bài.'
  if (submittedLyrics !== operation.lyrics) {
    const lines = operation.timed ? parseLyrics(submittedLyrics, true)
      : submittedLyrics.split(/\r?\n/).map(text => ({ text: text.trim() })).filter(line => line.text)
    if (!lines.length || lines.length > 400 || lines.some(line => !hasHan(line.text) || line.text.length > 240)) {
      return 'Mỗi bài cần 1–400 câu có Hán tự, tối đa 240 ký tự mỗi câu.'
    }
    const unchanged = new Set()
    item.lines = lines.map((line, i) => {
      const previous = item.lines[i]
      if (previous?.text === line.text && (!operation.timed || (line.start === previous.start && line.end === previous.end))) {
        unchanged.add(i)
        return previous
      }
      return !operation.timed && previous && lines.length === item.lines.length ? { ...line, start: previous.start, end: previous.end } : line
    })
    const prior = progress[item.id]
    if (prior) {
      prior.done = prior.done.filter(i => unchanged.has(i))
      prior.index = Math.min(prior.index, item.lines.length - 1)
    }
    for (let i = 0; i < 400; i++) if (!unchanged.has(i)) delete reviewQueue[`sentence:${item.id}:${i}`]
    if (lesson === item) index = Math.min(index, item.lines.length - 1)
  }
  item.title = title
}

lessonDialog.addEventListener('change', event => {
  if (event.target.name === 'visibility') updateVisibilityForm()
})
lessonDialog.addEventListener('cancel', event => {
  if (lessonDialog.querySelector('[type="submit"]:disabled')) event.preventDefault()
})
lessonDialog.addEventListener('submit', async event => {
  event.preventDefault()
  const form = event.target
  const submit = form.querySelector('[type="submit"]')
  const controls = [...form.querySelectorAll('button')]
  const errorBox = form.querySelector('[role="alert"]')
  const data = new FormData(form)
  const { mode, id, publication } = lessonOperation
  const item = lessons.find(song => song.id === id)
  const fail = message => { errorBox.textContent = message; errorBox.hidden = false }
  errorBox.hidden = true
  const originalStates = controls.map(control => control.disabled)
  controls.forEach(control => { control.disabled = true })
  try {
    if (mode === 'visibility') {
      if (!account || !await profileSync.flush()) return fail('Bài chưa đồng bộ. Cậu thử lại sau khi kết nối được.')
      if (data.get('visibility') === 'public' && !publication) {
        const row = await accountRequest(`library/publish/${encodeURIComponent(id)}`, 'POST', { authorized: data.has('authorized') }, account.username)
        publications.set(id, row)
      } else if (data.get('visibility') === 'private' && publication && publication.hidden !== 2) {
        await accountRequest(`library/${publication.id}`, 'DELETE', undefined, account.username)
        if (publication.hidden) publications.set(id, { ...publication, hidden: 2 })
        else publications.delete(id)
      }
    } else if (mode === 'edit') {
      const message = editLesson(item, data.get('title').trim(), data.get('lyrics'), lessonOperation)
      if (message) return fail(message)
      if (!persist() || (profileSync && !await profileSync.flush())) return fail('Thay đổi chưa lưu được. Cậu thử lại nhé.')
    } else if (mode === 'delete') {
      if (item) {
        lessons = lessons.filter(song => song.id !== id)
        delete progress[id]
        for (let i = 0; i < item.lines.length; i++) delete reviewQueue[`sentence:${id}:${i}`]
        if (lesson === item) { lesson = sample; index = status().index }
      }
      if (!persist() || (profileSync && !await profileSync.flush())) return fail('Chưa lưu được thay đổi. Cậu thử lại nhé.')
      const guestCopy = account && readState().lessons?.some(song => song.id === id && song.audio)
      if (lessonOperation.audio && !guestCopy) await removeAudio(id).catch(() => {})
    }
    lessonDialog.close()
    if (screen === 'library') renderLibrary()
    toast(mode === 'delete' ? 'Đã xóa bài.' : 'Đã lưu bài.')
  } catch (error) {
    fail(error.status === 409 ? 'Bài đã được quản trị viên gỡ khỏi thư viện chung.' : 'Chưa lưu được thay đổi. Cậu thử lại nhé.')
  } finally { controls.forEach((control, i) => { control.disabled = originalStates[i] }); submit.disabled = false }
})

const catalogOrders = [
  ['relevance', 'Phù hợp nhất'], ['hsk-asc', 'HSK thấp → cao'], ['hsk-desc', 'HSK cao → thấp'],
  ['pinyin-asc', 'Pinyin A → Z'], ['pinyin-desc', 'Pinyin Z → A'],
  ['length-asc', 'Hán tự: ngắn → dài'], ['length-desc', 'Hán tự: dài → ngắn'],
]
const catalogCount = new Intl.NumberFormat('vi-VN')

function renderCatalog() {
  main.innerHTML = `<div class="page-intro"><h1>Từ điển</h1><p>Tra Hán tự, pinyin hoặc nghĩa. Lọc theo cấp HSK để tìm từ phù hợp với trình độ của cậu.</p></div>
    <div class="study-grid catalog-grid">
      <section class="card catalog-card" aria-label="Tra từ điển">
        <form id="catalog-form" role="search">
          <div class="saved-toolbar">
            <label class="search-field">${icon('search')}<input id="catalog-query" type="search" maxlength="80" value="${esc(catalog.q)}" placeholder="Hán tự, pinyin, nghĩa Việt hoặc Anh" aria-label="Tìm từ trong từ điển"></label>
            <button class="primary" type="submit">Tìm</button>
          </div>
          <div class="catalog-filters">
            <label>Chuẩn HSK<select id="catalog-edition"><option value="3" ${catalog.edition === '3' ? 'selected' : ''}>HSK 3.0</option><option value="2" ${catalog.edition === '2' ? 'selected' : ''}>HSK 2.0</option></select></label>
            <label>Cấp độ<select id="catalog-level"></select></label>
            <label>Sắp xếp<select id="catalog-sort">${catalogOrders.map(([value, label]) => `<option value="${value}" ${catalog.sort === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
          </div>
        </form>
        <p id="catalog-status" class="muted catalog-status" role="status"></p>
        <div id="catalog-results"></div>
      </section>
      <aside class="card word-card" id="word-card" aria-label="Giải nghĩa từ" tabindex="-1"></aside>
    </div>`
  paintCatalogLevels()
  activeWord = catalog.selected
  panelTab = 'meaning'
  paintWord()
  loadCatalog()
}

function paintCatalogLevels() {
  const levels = ['1', '2', '3', '4', '5', '6', ...(catalog.edition === '3' ? ['7'] : [])]
  if (catalog.level === '7' && catalog.edition === '2') catalog.level = 'all'
  const select = main.querySelector('#catalog-level')
  select.innerHTML = `<option value="all">Tất cả các cấp</option>${levels.map(level => `<option value="${level}">Cấp ${level === '7' ? '7–9' : level}</option>`).join('')}<option value="0">Chưa có trong HSK</option>`
  select.value = catalog.level
}

function queueCatalogSearch(delay = 0) {
  clearTimeout(catalogTimer)
  catalogRequest?.abort()
  catalog.q = main.querySelector('#catalog-query').value
  catalog.page = 1
  catalogTimer = setTimeout(loadCatalog, delay)
}

async function loadCatalog(focusResults = false) {
  catalogRequest?.abort()
  const request = new AbortController()
  catalogRequest = request
  const { q, edition, level, sort, page } = catalog
  const status = main.querySelector('#catalog-status')
  const box = main.querySelector('#catalog-results')
  status.textContent = 'Đang tải kết quả…'
  box.setAttribute('aria-busy', 'true')
  try {
    const params = new URLSearchParams({ q, edition, level, sort, page })
    const response = await fetch(`/api/dictionary/search?${params}`, { signal: request.signal })
    if (!response.ok) throw Error()
    const data = await response.json()
    if (request.signal.aborted) return
    catalog.page = data.page
    catalog.items = data.items
    status.textContent = `${catalogCount.format(data.total)} mục từ`
    box.innerHTML = data.items.length ? `<ul class="catalog-list">${data.items.map((item, i) => `<li>
      <button class="catalog-result" type="button" data-action="catalog-word" data-index="${i}" aria-pressed="${activeWord?.text === item.text}">
        <span class="catalog-spelling">${han(item.text)}${item.traditional ? `<small lang="zh">${esc(item.traditional)}</small>` : ''}</span>
        <span class="catalog-reading">${esc(item.pinyin)}</span>
        <span class="catalog-gloss">${item.gloss ? `${item.vietnamese ? '' : '<small>EN</small> '}${esc(item.gloss)}` : ''}</span>
        ${item.level ? `<span class="hsk-badge">HSK ${item.level === 7 ? '7–9' : item.level}</span>` : ''}
      </button></li>`).join('')}</ul>
      ${data.pages > 1 ? `<nav class="catalog-pagination" aria-label="Trang kết quả">
        ${button('Trang trước', 'arrow-left', 'catalog-page', 'secondary', `data-page="${data.page - 1}" ${data.page === 1 ? 'disabled' : ''}`)}
        <span>Trang ${catalogCount.format(data.page)} / ${catalogCount.format(data.pages)}</span>
        ${button('Trang sau', 'arrow-right', 'catalog-page', 'secondary', `data-page="${data.page + 1}" ${data.page === data.pages ? 'disabled' : ''}`)}
      </nav>` : ''}` : '<p class="muted empty">Không tìm thấy từ phù hợp. Cậu thử từ khóa hoặc cấp HSK khác nhé.</p>'
    if (focusResults) {
      const target = box.querySelector('.catalog-result') ?? main.querySelector('#catalog-query')
      target.focus({ preventScroll: true })
      target.scrollIntoView({ block: 'nearest' })
    }
  } catch {
    if (request.signal.aborted) return
    status.textContent = 'Chưa tải được từ điển.'
    catalog.items = []
    box.innerHTML = button('Thử lại', 'rotate-ccw', 'catalog-retry', 'secondary')
  } finally {
    if (!request.signal.aborted) box.removeAttribute('aria-busy')
  }
}

function renderSaved() {
  main.innerHTML = `<div class="page-intro"><h1>Từ đã lưu</h1><p>Nghe lại, xem nghĩa và luyện viết những từ cậu muốn nhớ.</p></div>
    <div class="study-grid"><section class="card saved-card"><div class="saved-toolbar">
      <label class="search-field">${icon('search')}<input id="saved-search" type="search" placeholder="Tìm Hán tự, pinyin hoặc nghĩa" aria-label="Tìm từ đã lưu"></label>
      ${button('Ôn từ', 'book-open', 'review', 'secondary', bookmarks.length ? '' : 'disabled')}
      ${button('CSV', 'download', 'export', 'secondary', bookmarks.length ? 'title="Xuất từ đã lưu"' : 'disabled')}
    </div>
    <label class="saved-hsk-filter">HSK 3.0
      <select id="saved-hsk" aria-label="Lọc theo cấp HSK 3.0" ${lookupHsk ? '' : 'disabled'}>
        <option value="">Tất cả các cấp</option>
        ${[1, 2, 3, 4, 5, 6, 7].map(level => `<option value="${level}">Cấp ${level === 7 ? '7–9' : level}</option>`).join('')}
        <option value="0">Chưa có trong danh sách</option>
      </select>
    </label>
    <div id="saved-list"></div></section><aside class="card word-card" id="word-card" aria-label="Giải nghĩa từ"></aside></div>`
  activeWord = bookmarks[0]
  panelTab = 'meaning'
  updateSavedList()
  paintWord()
}

function updateSavedList() {
  const fold = text => text.toLowerCase().normalize('NFD').replace(/\p{Mark}/gu, '').replaceAll('đ', 'd')
  const query = fold(document.querySelector('#saved-search').value).trim()
  const filter = document.querySelector('#saved-hsk').value
  const matches = bookmarks.map((word, i) => ({
    word, i, levels: lookupHsk?.(word.text), local: word.local ?? localGlossFor(word.text),
  })).filter(({ word, levels, local }) =>
    (!filter || (levels?.current ?? 0) === Number(filter)) &&
    fold([word.text, word.pinyin, ...(local?.[1] ?? []), ...(word.english ?? [])].join(' ')).includes(query))
  document.querySelector('#saved-list').innerHTML = matches.length ? `<ul class="saved-list">${matches.map(({ word, i, levels, local }) => {
    const grade = levels?.current ? `HSK 3.0 · Cấp ${hskBand(levels.current)}` : levels?.previous ? `HSK 2.0 · Cấp ${hskBand(levels.previous)}` : ''
    const type = local?.[0] || levels?.types.join(' / ')
    return `<li><button type="button" data-action="saved-word" data-index="${i}" aria-pressed="${activeWord === word}">
      <span>${han(word.text)}<small>${esc(word.pinyin)}</small></span>
      <span class="saved-gloss">${esc(local?.[1]?.[0])}${grade ? `<small>${grade}</small>` : ''}${type ? `<small>${esc(type)}</small>` : ''}</span>
      ${icon('chevron-right')}</button></li>`
  }).join('')}</ul>`
    : `<p class="muted empty">${bookmarks.length ? 'Không tìm thấy từ phù hợp.' : 'Bấm biểu tượng đánh dấu khi tra một từ để lưu vào đây.'}</p>`
}

function changeLine(next, returnFocus) {
  if (next < 0 || next >= lesson.lines.length || next === index) return
  index = next
  status().index = index
  wordIndex = 0
  panelTab = 'meaning'
  persist()
  renderLine()
  if (returnFocus) {
    const selector = returnFocus === 'jump' ? `[data-action="jump"][data-index="${index}"]` : `[data-action="${returnFocus}"]:not([disabled])`
    main.querySelector(selector)?.focus({ preventScroll: true })
  }
}

function selectLesson(item) {
  lesson = item
  index = Math.min(status().index, item.lines.length - 1)
  wordIndex = 0
  panelTab = 'meaning'
  const saved = persist()
  navigate('study')
  window.scrollTo(0, 0)
  return saved
}

function speak(text) {
  const synth = window.speechSynthesis
  if (!synth) return toast('Trình duyệt này chưa hỗ trợ đọc thành tiếng.')
  const voices = synth.getVoices()
  const voice = voices.find(item => /^(zh[-_](CN|Hans)|cmn)(?:$|[-_])/i.test(item.lang)) ?? voices.find(item => /^zh(?:[-_](?!HK|yue)|$)/i.test(item.lang))
  if (voices.length && !voice) return toast('Hãy cài giọng Quan Thoại trong trình duyệt hoặc hệ điều hành.')
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = voice?.lang ?? 'zh-CN'
  if (voice) utterance.voice = voice
  utterance.rate = 0.83
  utterance.onerror = event => { if (!['canceled', 'interrupted'].includes(event.error)) toast('Không phát được. Hãy kiểm tra giọng Quan Thoại trên thiết bị.') }
  synth.cancel()
  synth.speak(utterance)
}

function openPronunciation(text, word) {
  if (config.localSpeech === null) return toast('Chưa xác định được dịch vụ nhận dạng. Hãy thử tải lại trang.')
  practiceTarget = text
  const useLocal = config.localSpeech
  const supported = useLocal ? canRecord : SpeechRecognition
  pronunciationDialog.innerHTML = `
    <div class="modal-heading"><div><h2 id="pronunciation-title">Luyện phát âm ${word ? 'từ' : 'câu'}</h2><p>Nghe mẫu rồi đọc thành tiếng.</p></div>${iconButton('Đóng', 'x', 'close')}</div>
    <div class="review-face review-sentence"><strong lang="zh">${esc(text)}</strong>
    ${button('Nghe mẫu', 'volume-2', 'practice-sample', 'secondary')}</div>
    <p class="hint">${useLocal ? 'Âm thanh được nhận dạng bằng Whisper Tiny trên VPS Hán Ca. Điểm dựa trên từ và âm tiết được nhận dạng.' : 'Điểm dựa trên âm tiết của lời trình duyệt nhận dạng. Trình duyệt có thể gửi âm thanh tới dịch vụ nhận dạng.'}</p>
    <p class="hint" id="pronunciation-status" role="status">${supported ? '' : 'Trình duyệt này chưa hỗ trợ nhận dạng giọng nói.'}</p>
    <div id="pronunciation-result" aria-live="polite"></div>
    <div class="modal-actions">${button('Bắt đầu nói', 'mic', 'practice-listen', 'primary', supported ? '' : 'disabled')}</div>`
  pronunciationDialog.showModal()
}

function listenForPronunciation() {
  const control = pronunciationDialog.querySelector('[data-action="practice-listen"]')
  if (speakingAttempt) {
    control.disabled = true
    speakingAttempt.stop()
    return
  }
  window.speechSynthesis?.cancel()
  const target = practiceTarget
  const status = document.querySelector('#pronunciation-status')
  const result = document.querySelector('#pronunciation-result')
  const sampleButton = pronunciationDialog.querySelector('[data-action="practice-sample"]')
  control.querySelector('span').textContent = 'Dừng và chấm'
  sampleButton.disabled = true
  status.textContent = 'Đang mở micro…'
  result.replaceChildren()
  const finish = attempt => {
    if (speakingAttempt !== attempt) return
    speakingAttempt = undefined
    control.disabled = false
    sampleButton.disabled = false
    control.querySelector('span').textContent = 'Thử lại'
    if (status.textContent.includes('Đang')) status.textContent = 'Chưa nhận được lời tiếng Trung. Hãy thử lại.'
  }
  const showScore = heard => {
    const match = pronunciationMatch(target, heard)
    if (!match) { status.textContent = 'Chưa nhận được lời tiếng Trung. Hãy thử lại.'; return }
    status.textContent = ''
    result.innerHTML = `<div class="pronunciation-result">
      <strong>${match.score}% khớp âm tiết</strong>
      <p>Máy nhận dạng nghe được ${han(heard)}</p>
      <p>Pinyin mẫu · ${esc(match.expected)}</p>
      <p>Pinyin nhận dạng · ${esc(match.actual)}</p>
      ${match.score === 100 && !match.exactText ? '<p>Âm tiết khớp, chữ được nhận dạng khác với mẫu.</p>' : ''}
    </div>`
  }
  if (config.localSpeech && canRecord) {
    const attempt = recordLocally('practice', 15_000, {
      onRecord: () => { status.textContent = 'Đang thu âm…' },
      onProcess: () => { control.disabled = true; status.textContent = 'Whisper Tiny đang xử lý…' },
      onResult: data => showScore(data.text.slice(0, 1200)),
      onError: message => { status.textContent = message },
      onDone: () => finish(attempt),
    })
    speakingAttempt = attempt
    return
  }
  const instance = new SpeechRecognition()
  speakingAttempt = instance
  instance.lang = 'zh-CN'
  instance.continuous = false
  instance.interimResults = false
  instance.onstart = () => { status.textContent = 'Đang nghe…' }
  instance.onresult = event => showScore(event.results[event.resultIndex]?.[0]?.transcript?.slice(0, 1200) ?? '')
  instance.onerror = event => {
    status.textContent = {
      'not-allowed': 'Hãy cấp quyền dùng micro rồi thử lại.',
      'audio-capture': 'Trình duyệt chưa tìm thấy micro hoạt động.',
      network: 'Chưa kết nối được dịch vụ nhận dạng của trình duyệt.',
    }[event.error] ?? 'Chưa nhận được lời tiếng Trung. Hãy thử lại.'
    finish(instance)
  }
  instance.onend = () => finish(instance)
  try { instance.start() }
  catch { status.textContent = 'Không thể khởi động micro.'; finish(instance) }
}

pronunciationDialog.addEventListener('close', () => {
  const instance = speakingAttempt
  if (!instance) return
  try { instance.abort() } finally { instance.onend?.() }
})

function playVideo(line) {
  if (!lesson.video) return
  const start = Number.isFinite(line?.start) ? Math.floor(line.start) : null
  const end = Number.isFinite(line?.end) ? Math.ceil(line.end) : null
  const params = new URLSearchParams({ playsinline: '1', rel: '0' })
  if (start !== null) params.set('start', start)
  if (end !== null) params.set('end', end)
  if (start !== null) params.set('autoplay', '1')
  const target = document.querySelector('#video-target')
  target.innerHTML = `<iframe title="Video bài hát trên YouTube" src="https://www.youtube-nocookie.com/embed/${esc(lesson.video)}?${params}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`
  if (line) target.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

async function attachAudio(item) {
  const audio = document.querySelector('#lesson-audio')
  const message = document.querySelector('#audio-status')
  try {
    const file = await loadAudio(item.id)
    if (!audio.isConnected) return
    if (!file) throw Error()
    audioURL = URL.createObjectURL(file)
    audio.src = audioURL
    clipEnd = null
    message.hidden = true
    audio.addEventListener('error', () => {
      message.hidden = false
      message.textContent = 'Trình duyệt không phát được định dạng âm thanh này.'
    })
    audio.addEventListener('timeupdate', () => {
      if (clipEnd !== null && audio.currentTime >= clipEnd) { audio.pause(); clipEnd = null }
    })
  } catch {
    if (audio.isConnected) message.textContent = 'Không tìm thấy tệp âm thanh đã lưu trong trình duyệt.'
  }
}

function playMediaLine() {
  const line = lesson.lines[index]
  if (lesson.video) return playVideo(line)
  const audio = document.querySelector('#lesson-audio')
  if (!audioURL || !audio || !audio.readyState) return toast('Tệp âm thanh chưa sẵn sàng.')
  if (line.start >= audio.duration) return toast('Mốc phụ đề nằm ngoài độ dài tệp âm thanh.')
  audio.currentTime = line.start
  clipEnd = line.end
  audio.play().catch(() => toast('Không phát được đoạn này.'))
}

function setImportTab(tab) {
  if (importTab === 'search' && tab !== 'search') {
    if (lyricsSearchController) {
      lyricsSearchController.abort()
      document.querySelector('#lyrics-search-status').textContent = 'Đã dừng tìm. Bấm Tìm để thử lại.'
    }
    lyricsSelectController?.abort()
  }
  importTab = tab
  document.querySelector('#lyrics-search-fields').hidden = tab !== 'search'
  document.querySelector('#youtube-fields').hidden = tab !== 'youtube'
  document.querySelector('#audio-fields').hidden = tab !== 'audio'
  document.querySelector('#audio-transcription').hidden = !config.localSpeech && !config.ai
  document.querySelector('#audio-cloud-consent').hidden = config.localSpeech
  document.querySelector('[data-action="transcribe"] span').textContent = config.localSpeech ? 'Nhận dạng tệp với Whisper Tiny' : 'Nhận dạng tệp với OpenAI'
  document.querySelector('#audio-hint').textContent = config.localSpeech
    ? 'Tối đa 24 MB và 6 phút. Whisper Tiny xử lý tệp trên VPS Hán Ca và tạo phụ đề có mốc. Cậu có thể sửa phần lời trước khi học.'
    : config.ai
    ? 'Tối đa 24 MB. Cậu có thể nhập phụ đề có mốc thời gian, dán lời hoặc dùng OpenAI để nhận dạng lời. Hãy nghe lại và sửa bản nhận dạng trước khi học.'
    : 'Tối đa 24 MB. Ghép tệp với lời đã có hoặc phụ đề SRT/VTT. Nhận dạng tự động cần cấu hình OpenAI.'
  document.querySelector('#youtube-permission').hidden = !config.youtube
  document.querySelector('#youtube-hint').textContent = config.youtube
    ? 'Tự động nhập phụ đề tiếng Trung nếu tài khoản Google có quyền chỉnh sửa phụ đề của video.'
    : 'Link dùng để phát video. Bản này chưa bật lấy phụ đề tự động.'
  for (const option of importForm.querySelectorAll('.mode')) option.setAttribute('aria-pressed', String(option.dataset.action === `mode-${tab}`))
  field('url').required = tab === 'youtube'
  field('audio').required = tab === 'audio'
  updateYouTubeLink()
  if (!transcription) importError('')
}

function updateYouTubeLink() {
  const video = parseYouTube(field('url').value)
  const link = document.querySelector('#youtube-transcript-link')
  link.hidden = !video
  if (video) link.href = `https://www.youtube.com/watch?v=${video}`
  else link.removeAttribute('href')
}
function importError(message) {
  const box = document.querySelector('#import-error')
  box.hidden = !message
  box.textContent = message
}
function openImport() {
  importError('')
  setImportTab(importTab)
  updateImportSpeech()
  if (!importDialog.open) importDialog.showModal()
}

function updateImportSpeech() {
  const useLocal = config.localSpeech
  const supported = useLocal ? canRecord : SpeechRecognition
  field('dictationLocale').hidden = useLocal !== false
  document.querySelector('#local-speech-choice').hidden = useLocal !== false || typeof SpeechRecognition?.available !== 'function' || typeof SpeechRecognition?.install !== 'function'
  document.querySelector('[data-action="microphone"]').disabled = useLocal === null || !supported
  let message = 'Chưa kết nối được dịch vụ nhận dạng. Cậu vẫn có thể dán lời.'
  if (useLocal === true) message = canRecord
    ? 'Thu tối đa khoảng 40 giây. Âm thanh được gửi tới VPS Hán Ca để Whisper Tiny nhận dạng.'
    : 'Trình duyệt này chưa hỗ trợ thu âm. Cậu có thể dùng tệp âm thanh để nhận dạng.'
  else if (useLocal === false) message = SpeechRecognition
    ? 'Trình duyệt có thể gửi giọng nói tới dịch vụ nhận dạng của nó.'
    : 'Trình duyệt này chưa hỗ trợ nhận dạng bằng micro. Cậu vẫn có thể dán lời hoặc nhập tệp.'
  document.querySelector('#microphone-status').textContent = message
}
async function addLesson(lines, video, title, file) {
  if (!lines.length) { importError('Chưa tìm thấy câu nào có Hán tự. Hãy kiểm tra lại lời hoặc định dạng phụ đề.'); return false }
  if (lines.length > 400 || lines.some(line => line.text.length > 240)) {
    importError('Mỗi bài tối đa 400 câu, mỗi câu tối đa 240 ký tự. Hãy chia phần lời dài thành nhiều bài.')
    return false
  }
  const item = { id: crypto.randomUUID?.() ?? String(Date.now()), title: title.trim() || (video ? 'Bài hát từ YouTube' : file?.name.replace(/\.[^.]+$/, '') || 'Bài hát mới'), lines, ...(video ? { video } : {}) }
  if (file) {
    const submit = importForm.querySelector('button[type="submit"]')
    submit.disabled = true
    try { await saveAudio(item.id, file); item.audio = true }
    catch { importError('Không lưu được tệp âm thanh trong trình duyệt. Hãy kiểm tra dung lượng lưu trữ.'); return false }
    finally { submit.disabled = false }
  }
  lessons.push(item)
  const saved = selectLesson(item)
  importDialog.close()
  importForm.reset()
  document.querySelector('#file-label').textContent = 'Chọn tệp TXT, SRT, VTT hoặc LRC'
  const resultsBox = document.querySelector('#lyrics-results')
  resultsBox.replaceChildren()
  resultsBox.hidden = true
  document.querySelector('#lyrics-search-status').textContent = 'Nhập tên bài (tiếng Trung, tiếng Việt hoặc ca sĩ). Nếu chưa thấy, Hán Ca sẽ tự dịch sang tiếng Trung. Dữ liệu từ LRCLIB.'
  if (saved) toast('Đã thêm bài hát vào thư viện.')
  return true
}

importForm.addEventListener('submit', event => {
  event.preventDefault()
  if (microphone || transcription) return importError('Hãy đợi nhận dạng xong hoặc dừng micro trước khi tạo bài.')
  const video = importTab === 'youtube' ? parseYouTube(field('url').value) : null
  if (importTab === 'youtube' && !video) return importError('Link YouTube chưa hợp lệ.')
  const lyrics = field('lyrics').value
  if (video && !lyrics.trim()) {
    importError('Đã nhận link YouTube. Hãy dán bản chép lời tiếng Trung hoặc chọn tệp lời để tạo bài học.')
    return
  }
  const lines = parseLyrics(lyrics)
  if (video && !lines.length) {
    importError('Phần lời vừa nhập chưa có câu tiếng Trung đọc được. Hãy chọn phụ đề tiếng Trung hoặc kiểm tra lại tệp.')
    return
  }
  const audio = importTab === 'audio' ? field('audio').files[0] : null
  if (audio && (!audioFormat(audio) || !audio.size || audio.size > audioLimit)) return importError('Hãy chọn tệp âm thanh đúng định dạng, tối đa 24 MB.')
  addLesson(lines, video, field('title').value, audio)
})

field('url').addEventListener('input', () => { updateYouTubeLink(); importError('') })
field('lyrics').addEventListener('input', () => importError(''))
field('lyricsQuery').addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); searchLyrics() }
})

async function searchLyrics() {
  const input = field('lyricsQuery')
  const query = input.value.trim()
  const status = document.querySelector('#lyrics-search-status')
  const resultsBox = document.querySelector('#lyrics-results')
  const searchButton = importForm.querySelector('[data-action="lyrics-search"]')
  if (!query) {
    status.textContent = 'Hãy nhập tên bài hát hoặc ca sĩ (nên dùng tiếng Trung).'
    input.focus()
    return
  }
  lyricsSearchController?.abort()
  lyricsSelectController?.abort()
  const controller = new AbortController()
  lyricsSearchController = controller
  searchButton.disabled = true
  importError('')
  status.textContent = 'Đang tìm lời trên LRCLIB…'
  resultsBox.replaceChildren()
  resultsBox.hidden = true
  try {
    const response = await fetch(`/api/lyrics/search?q=${encodeURIComponent(query)}`, { signal: controller.signal })
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}))
      throw new Error({
        400: 'Từ khóa chưa hợp lệ (tối đa 120 ký tự).',
        429: detail.error === 'upstream-quota'
          ? 'LRCLIB đang giới hạn lượt truy vấn. Hãy đợi một chút rồi thử lại.'
          : 'Cậu tìm hơi nhanh. Hãy đợi một chút rồi thử lại.',
        504: 'LRCLIB phản hồi chậm. Hãy thử lại sau ít giây.',
        503: 'Dịch vụ dịch từ khóa đang tạm gián đoạn. Cậu có thể thử lại hoặc nhập tên tiếng Trung.',
      }[response.status] ?? 'Chưa kết nối được với LRCLIB. Cậu vẫn có thể dán lời hoặc nhập tệp.')
    }
    const { results = [], translatedQuery } = await response.json()
    if (controller.signal.aborted) return
    if (!results.length) {
      status.textContent = translatedQuery
        ? `Chưa tìm thấy với "${query}" (đã thử dịch sang "${translatedQuery}"). Hãy thử nhập trực tiếp tên tiếng Trung hoặc tên ca sĩ.`
        : hasHan(query)
        ? 'Chưa tìm thấy lời tiếng Trung phù hợp trên LRCLIB. Thử bớt từ khóa hoặc thêm tên ca sĩ.'
        : 'Chưa tìm thấy. Hãy thử nhập tên bài bằng tiếng Trung hoặc tên ca sĩ (ví dụ: 十年人间).'
      return
    }
    const scriptNames = { traditional: 'Phồn thể', simplified: 'Giản thể', mixed: 'Phồn/Giản' }
    resultsBox.innerHTML = results.map(item => {
      const meta = [item.artistName, Number.isFinite(item.duration) ? timeLabel(item.duration) : '', `${item.lineCount} câu`].filter(Boolean).join(' · ')
      const scriptLabel = scriptNames[item.script] ?? ''
      return `<li>
        <div class="lyrics-result-meta">
          <strong>${esc(item.trackName || 'Không rõ tên bài')}</strong>
          <small>${esc(meta)}</small>
          <div class="lyrics-badges">
            <span class="lyrics-badge ${item.hasSynced ? 'synced' : ''}">${item.hasSynced ? 'Có mốc LRC' : 'Lời thường'}</span>
            ${scriptLabel ? `<span class="lyrics-badge">${scriptLabel}</span>` : ''}
          </div>
        </div>
        ${button('Chọn bản này', 'download', 'pick-lyrics', 'secondary', `data-id="${esc(item.id)}"`)}
      </li>`
    }).join('')
    resultsBox.hidden = false
    status.textContent = translatedQuery
      ? `Đã tự dịch "${query}" → "${translatedQuery}" và tìm thấy ${results.length} bản từ LRCLIB. Hãy kiểm tra ngôn ngữ của lời trước khi học.`
      : `Tìm thấy ${results.length} bản từ LRCLIB. Hãy kiểm tra ngôn ngữ của lời trước khi học.`
  } catch (error) {
    if (!controller.signal.aborted) status.textContent = error.message || 'Chưa tìm được lời bài hát. Hãy thử lại.'
  } finally {
    if (lyricsSearchController === controller) {
      lyricsSearchController = undefined
      searchButton.disabled = false
    }
  }
}

async function pickLyrics(id, control) {
  if (!id) return
  if (microphone || transcription) return importError('Hãy đợi nhận dạng xong hoặc dừng micro trước khi nạp lời.')
  lyricsSelectController?.abort()
  const controller = new AbortController()
  lyricsSelectController = controller
  const label = control.querySelector('span')
  const prevText = label.textContent
  const draft = { lyrics: field('lyrics').value, title: field('title').value }
  for (const btn of importForm.querySelectorAll('[data-action="pick-lyrics"]')) btn.disabled = true
  label.textContent = 'Đang tải…'
  importError('')
  try {
    const response = await fetch(`/api/lyrics/${encodeURIComponent(id)}`, { signal: controller.signal })
    if (!response.ok) {
      throw new Error({
        404: 'Không còn tìm thấy bản lời này trên LRCLIB.',
        422: 'Bản này chưa có lời tiếng Trung hợp lệ.',
        429: 'Cậu tải hơi nhanh. Hãy đợi một chút rồi thử lại.',
        504: 'LRCLIB phản hồi chậm. Hãy thử lại sau ít giây.',
      }[response.status] ?? 'Chưa tải được lời bài hát. Hãy thử chọn bản khác.')
    }
    const data = await response.json()
    if (controller.signal.aborted || !importDialog.open || importTab !== 'search') return
    if (field('lyrics').value !== draft.lyrics || field('title').value !== draft.title || microphone || transcription) {
      importError('Đã giữ bản nháp vừa chỉnh sửa. Bấm “Chọn bản này” lần nữa nếu cậu muốn thay nội dung.')
      return
    }
    const text = field('simplifyLyrics').checked ? toSimplified(data.lyrics) : data.lyrics
    field('lyrics').value = text
    if (data.trackName) field('title').value = data.trackName.slice(0, 90)
    field('lyrics').focus()
    toast(data.format === 'lrc'
      ? 'Đã nạp lời có mốc LRC. Cậu có thể gắn thêm nhạc/YouTube rồi bắt đầu học.'
      : 'Đã nạp lời bài hát. Cậu có thể kiểm tra lại trước khi bắt đầu học.')
  } catch (error) {
    if (!controller.signal.aborted) importError(error.message || 'Chưa tải được lời bài hát.')
  } finally {
    if (lyricsSelectController === controller) {
      lyricsSelectController = undefined
      label.textContent = prevText
      for (const btn of importForm.querySelectorAll('[data-action="pick-lyrics"]')) btn.disabled = false
    }
  }
}

async function transcribe() {
  if (transcription || (!config.localSpeech && !config.ai)) return
  if (microphone) return importError('Hãy dừng micro trước khi nhận dạng tệp.')
  const file = field('audio').files[0]
  const format = audioFormat(file)
  if (!format || !file.size || file.size > audioLimit) return importError('Hãy chọn tệp âm thanh đúng định dạng, tối đa 24 MB.')
  if (!config.localSpeech && !field('audioPermission').checked) return importError('Hãy xác nhận gửi tệp để nhận dạng lời.')
  const button = importForm.querySelector('[data-action="transcribe"]')
  const label = button.querySelector('span')
  const controller = new AbortController()
  transcription = controller
  button.disabled = true
  label.textContent = 'Đang nhận dạng lời…'
  importError('')
  try {
    let text
    if (config.localSpeech) {
      const result = await transcribeLocally(file, 'file', controller.signal)
      text = segmentsToVtt(result.segments) ?? result.text
    } else {
      const response = await fetch(`/api/transcribe?format=${format}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file, signal: controller.signal })
      if (!response.ok) throw Error()
      const result = await response.json()
      text = result.text
    }
    if (!importDialog.open || importTab !== 'audio' || field('audio').files[0] !== file) return
    field('lyrics').value = text
    field('lyrics').focus()
    toast('Đã nhận dạng. Cậu có thể sửa phần lời trước khi học.')
  } catch (error) {
    if (!controller.signal.aborted) importError(config.localSpeech && error.message ? error.message : 'Chưa nhận dạng được lời tiếng Trung. Cậu có thể thử tệp khác hoặc nhập lời thủ công.')
  } finally {
    transcription = undefined
    button.disabled = false
    label.textContent = config.localSpeech ? 'Nhận dạng tệp với Whisper Tiny' : 'Nhận dạng tệp với OpenAI'
  }
}

async function dictate() {
  if (transcription) return importError('Hãy đợi nhận dạng tệp xong trước khi bật micro.')
  const control = document.querySelector('[data-action="microphone"]')
  const message = document.querySelector('#microphone-status')
  const locale = field('dictationLocale')
  const localSpeech = field('localSpeech')
  if (microphone) {
    control.disabled = true
    message.textContent = 'Đang hoàn tất bản nhận dạng…'
    microphone.stop()
    return
  }
  if (config.localSpeech && canRecord) {
    control.querySelector('span').textContent = 'Dừng micro'
    control.setAttribute('aria-pressed', 'true')
    locale.disabled = true
    message.textContent = 'Đang mở micro…'
    const attempt = recordLocally('dictation', 40_000, {
      onRecord: () => { message.textContent = 'Đang thu âm tiếng Quan Thoại…' },
      onProcess: () => { control.disabled = true; message.textContent = 'Whisper Tiny đang nhận dạng…' },
      onResult: ({ text }) => {
        if (!importDialog.open) return
        const lyrics = field('lyrics')
        const content = [lyrics.value.trimEnd(), text].filter(Boolean).join('\n')
        if (content.length > 100_000) return importError('Phần lời đã đạt giới hạn. Hãy chia thành nhiều bài.')
        lyrics.value = content
        message.textContent = 'Đã thêm phần lời nhận dạng. Cậu có thể sửa trước khi học.'
        importError('')
      },
      onError: error => { message.textContent = error },
      onDone: () => {
        if (microphone !== attempt) return
        microphone = undefined
        control.querySelector('span').textContent = 'Nhận dạng bằng micro'
        control.setAttribute('aria-pressed', 'false')
        control.disabled = false
        locale.disabled = false
      },
    })
    microphone = attempt
    return
  }
  if (!SpeechRecognition) return
  const instance = new SpeechRecognition()
  microphone = instance
  instance.lang = locale.value
  instance.continuous = true
  instance.interimResults = false
  const local = localSpeech.checked
  if (local) instance.processLocally = true
  const accepted = new Set()
  let received = false
  let issue = ''
  control.querySelector('span').textContent = 'Dừng micro'
  control.setAttribute('aria-pressed', 'true')
  locale.disabled = true
  localSpeech.disabled = true
  message.textContent = 'Đang mở micro…'
  const finish = () => {
    if (microphone !== instance) return
    microphone = undefined
    control.querySelector('span').textContent = 'Nhận dạng bằng micro'
    control.setAttribute('aria-pressed', 'false')
    control.disabled = false
    locale.disabled = false
    localSpeech.disabled = false
    message.textContent = issue || (received ? 'Đã thêm phần lời nhận dạng. Hãy nghe lại và sửa nếu cần.' : 'Chưa nhận được lời. Cậu có thể thử lại hoặc dán lời.')
  }
  instance.onstart = () => { message.textContent = 'Đang nghe tiếng Quan Thoại…' }
  instance.onresult = event => {
    if (microphone !== instance || !importDialog.open) return
    const next = []
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i]
      if (!result.isFinal || accepted.has(i)) continue
      accepted.add(i)
      const text = result[0]?.transcript.trim()
      if (text) next.push(text)
    }
    if (!next.length) return
    const lyrics = field('lyrics')
    const content = [lyrics.value.trimEnd(), ...next].filter(Boolean).join('\n')
    if (content.length > 100_000) {
      issue = 'Phần lời đã đạt giới hạn. Hãy chia nội dung thành nhiều bài.'
      instance.stop()
      return
    }
    lyrics.value = content
    received = true
    importError('')
  }
  instance.onerror = event => {
    issue = {
      'not-allowed': 'Cần cho phép trình duyệt sử dụng micro để nhận dạng.',
      'audio-capture': 'Trình duyệt chưa tìm thấy micro hoạt động.',
      network: 'Dịch vụ nhận dạng của trình duyệt chưa kết nối được.',
      'no-speech': 'Chưa nghe rõ tiếng nói. Cậu có thể thử lại.',
    }[event.error] ?? (event.error === 'aborted' ? '' : 'Trình duyệt chưa nhận dạng được. Cậu có thể dán lời hoặc dùng tệp.')
    finish()
  }
  instance.onend = finish
  try {
    if (local) {
      control.disabled = true
      const options = { langs: [instance.lang], processLocally: true }
      message.textContent = 'Đang kiểm tra gói nhận dạng tiếng Quan Thoại…'
      const availability = await SpeechRecognition.available(options)
      if (microphone !== instance || !importDialog.open) { finish(); return }
      if (availability === 'unavailable') {
        issue = 'Thiết bị chưa hỗ trợ nhận dạng Quan Thoại ngoại tuyến. Bỏ chọn xử lý trên thiết bị để thử chế độ trực tuyến.'
        finish()
        return
      }
      if (availability !== 'available') {
        message.textContent = 'Đang cài gói nhận dạng trên thiết bị…'
        if (!await SpeechRecognition.install(options)) {
          issue = 'Chưa cài được gói tiếng Quan Thoại. Hãy thử lại hoặc chọn chế độ trực tuyến.'
          finish()
          return
        }
      }
      if (microphone !== instance || !importDialog.open) { finish(); return }
      control.disabled = false
    }
    instance.start()
  }
  catch { issue = 'Không thể khởi động micro trên trình duyệt này.'; finish() }
}

importDialog.addEventListener('close', () => {
  transcription?.abort()
  lyricsSearchController?.abort()
  lyricsSelectController?.abort()
  if (microphone) {
    const instance = microphone
    try { instance.abort() } finally { instance.onend?.() }
  }
})
field('audio').addEventListener('change', () => {
  transcription?.abort()
  importError('')
})

field('file').addEventListener('change', async () => {
  const input = field('file')
  const file = input.files[0]
  if (!file) return
  if (file.size > 400_000) return importError('File quá lớn. Hãy chia lời thành nhiều phần nhỏ hơn.')
  try {
    const content = await file.text()
    if (input.files[0] !== file) return
    if (content.length > 100_000) return importError('File có quá nhiều ký tự. Hãy chia lời thành nhiều phần nhỏ hơn.')
    field('lyrics').value = content
    document.querySelector('#file-label').textContent = file.name
    if (!field('title').value.trim()) field('title').value = file.name.replace(/\.[^.]+$/, '').slice(0, 90)
    importError('')
  } catch { importError('Không đọc được file. Hãy chọn lại file văn bản UTF-8.') }
})

function connect() {
  const video = parseYouTube(field('url').value)
  if (!video) return importError('Link YouTube chưa hợp lệ.')
  if (!field('permission').checked) return importError('Hãy xác nhận quyền nhập lời hoặc phụ đề.')
  try { sessionStorage.setItem('han-ca-draft', JSON.stringify({ title: field('title').value, url: field('url').value, lyrics: field('lyrics').value })) } catch { /* the authorized import can proceed */ }
  location.assign(`/api/youtube/connect?video=${video}&authorized=yes`)
}

async function oauthResult() {
  const result = new URLSearchParams(location.search).get('youtube')
  if (!result) return
  history.replaceState(null, '', root)
  try {
    const draft = JSON.parse(sessionStorage.getItem('han-ca-draft') || '{}')
    for (const name of ['title', 'url', 'lyrics']) field(name).value = draft[name] ?? ''
    sessionStorage.removeItem('han-ca-draft')
  } catch { /* browser storage is optional */ }
  setImportTab('youtube')
  openImport()
  if (result === 'ready') {
    try {
      const response = await fetch('/api/youtube/result', { method: 'POST' })
      if (!response.ok) throw Error()
      const { video, captions } = await response.json()
      field('url').value = `https://www.youtube.com/watch?v=${video}`
      if (captions.length <= 100_000) field('lyrics').value = captions
      await addLesson(parseLyrics(captions, true), video, field('title').value)
      return
    } catch { importError('Phiên nhập đã hết hạn. Hãy kết nối lại với YouTube.'); return }
  }
  importError({
    'no-track': 'Video chưa có phụ đề tiếng Trung khả dụng. Cậu có thể dán lời hoặc chọn file.',
    'too-large': 'Bản phụ đề quá lớn. Hãy nhập các phần cần học bằng file.',
    cancelled: 'Kết nối Google đã bị hủy.',
    invalid: 'Phiên kết nối không hợp lệ hoặc đã hết hạn. Hãy thử lại.',
  }[result] ?? 'YouTube chưa cung cấp được phụ đề. Hãy kiểm tra quyền chỉnh sửa hoặc nhập file.')
}

async function analyze() {
  const line = lesson.lines[index]
  if (analysisPending.has(line)) return
  const words = [...new Set(currentTokens.filter(word => word.selectable && word.text.length <= 40).map(word => word.text))].slice(0, 75)
  analysisPending.add(line)
  renderGrammar()
  try {
    const response = await fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: line.text, words }) })
    if (!response.ok) throw Error()
    line.analysis = await response.json()
    persist()
  } catch { toast('Chưa phân tích được câu này. Cậu có thể thử lại.') }
  finally {
    analysisPending.delete(line)
    if (screen === 'study' && lesson.lines[index] === line) renderLine()
  }
}

function toggleBookmark(word = activeWord, addOnly = false) {
  if (!word) return
  const savedIndex = bookmarks.findIndex(item => wordKey(item) === wordKey(word))
  if (addOnly && savedIndex >= 0) return
  if (savedIndex < 0) {
    const english = lookup.get(word.text)?.entries[0]?.meanings
    const local = word.type && word.local ? [word.type, word.local[1]] : word.local
    bookmarks.unshift({ text: word.text, pinyin: word.pinyin, local, ...(english?.length ? { english } : {}) })
    toast('Đã lưu từ vào sổ.')
  }
  else {
    bookmarks.splice(savedIndex, 1)
    delete reviewQueue[`word:${wordKey(word)}`]
    toast('Đã bỏ lưu từ.')
  }
  persist()
  if (screen === 'saved') {
    activeWord = bookmarks[Math.min(savedIndex, bookmarks.length - 1)]
    document.querySelector('[data-action="export"]').disabled = !bookmarks.length
    document.querySelector('[data-action="review"]').disabled = !bookmarks.length
    updateSavedList()
  }
  paintWord()
  main.querySelector('[data-action="bookmark"]')?.focus({ preventScroll: true })
}
async function downloadWords() {
  const words = [...bookmarks]
  await hskReady
  const csvCell = value => {
    const text = String(value ?? '')
    return '"' + (/^\s*[=+\-@\t\r]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
  }
  const columns = ['Hán tự', 'Pinyin', 'Từ loại', 'Nghĩa tiếng Việt', 'Nghĩa tiếng Anh (CC-CEDICT)', 'Cấp HSK 3.0', 'Cấp HSK 2.0']
  const csv = [columns, ...words.map(word => {
    const levels = lookupHsk?.(word.text)
    const local = word.local ?? localGlossFor(word.text)
    return [word.text, word.pinyin, local?.[0] || levels?.types.join(' / '), local?.[1]?.join('; '), word.english?.join('; '), hskBand(levels?.current), hskBand(levels?.previous)]
  })]
    .map(row => row.map(csvCell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: 'han-ca-tu-vung.csv' })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const reviewDialog = document.querySelector('#review-dialog')

function vocabularyCards() {
  return bookmarks.map(word => ({ ...word, key: `word:${wordKey(word)}` }))
}

function sentenceCards(item) {
  return [...new Set(progress[item.id]?.done ?? [])].filter(index => item.lines[index]).map(index => ({
    ...item.lines[index],
    key: `sentence:${item.id}:${index}`,
    source: item.title,
  }))
}

function pendingReviewCards() {
  return [...vocabularyCards(), ...[sample, ...lessons].flatMap(sentenceCards)].filter(card => reviewQueue[card.key])
}

function renderReviewHub() {
  const pending = pendingReviewCards().length
  main.innerHTML = `<div class="page-intro"><h1>Ôn tập</h1><p>Đọc thành tiếng, tự nhớ nghĩa rồi lật thẻ để kiểm tra.</p></div>
    <div class="review-hub-grid">
      <section class="card review-hub-card">
        <div class="section-title"><span class="section-icon mint">${icon('bookmark')}</span><div><h2>Từ đã lưu</h2><p>${bookmarks.length ? `${bookmarks.length} từ để ôn` : 'Lưu từ trong lúc học để tạo thẻ ôn.'}</p></div></div>
        ${bookmarks.length ? button('Ôn từ', 'play', 'review', 'primary') : button('Mở phòng học', 'arrow-right', 'study', 'secondary')}
      </section>
      <section class="card review-hub-card">
        <div class="section-title"><span class="section-icon peach">${icon('rotate-ccw')}</span><div><h2>Cần ôn lại</h2><p>${pending ? `${pending} mục từ các lượt ôn trước` : 'Các thẻ cậu đánh dấu cần ôn lại sẽ hiện ở đây.'}</p></div></div>
        ${button('Ôn lại', 'play', 'review-pending', 'primary', pending ? '' : 'disabled')}
      </section>
    </div>
    <section class="card review-hub-lessons">
      <div class="section-title"><span class="section-icon mint">${icon('list')}</span><div><h2>Câu đã học</h2><p>Chọn một bài để ôn những câu đã đánh dấu học.</p></div></div>
      <ul class="review-lesson-list">${[sample, ...lessons].map((item, i) => {
        const count = sentenceCards(item).length
        return `<li><div><strong>${esc(item.title)}</strong><small>${count} / ${item.lines.length} câu đã học</small></div>
          ${count ? button('Ôn câu', 'play', 'review-lesson', 'secondary', `data-index="${i}"`) : button('Mở bài', 'arrow-up-right', 'open-lesson', 'secondary', `data-index="${i}"`)}</li>`
      }).join('')}</ul>
    </section>`
}

function startReview(deck, title, unit, opener) {
  if (!deck.length) return
  const cards = [...deck]
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const card = cards[i]
    cards[i] = cards[j]
    cards[j] = card
  }
  review = { cards, title, unit, opener, index: 0, remembered: 0, retry: [], revealed: false }
  renderReview()
  if (!reviewDialog.open) reviewDialog.showModal()
  reviewDialog.querySelector('[data-action="review-reveal"]').focus()
}

function renderReview() {
  const { cards, title, unit, index, remembered, retry, revealed } = review
  const card = cards[index]
  reviewDialog.innerHTML = `<div class="modal-heading"><div><h2 id="review-title">${title}</h2><p>${card ? `Thẻ ${index + 1} / ${cards.length}` : 'Đã hoàn thành lượt ôn'}</p></div>${iconButton('Đóng', 'x', 'close')}</div>
    ${card ? `<div class="review-face ${card.source ? 'review-sentence' : ''}">
      ${card.source ? `<small>${esc(card.source)}</small>` : ''}
      <strong lang="zh">${esc(card.text)}</strong>
      ${revealed ? reviewAnswer(card) : '<p class="hint">Đọc thành tiếng và tự nhớ nghĩa trước khi lật thẻ.</p>'}</div>
      <div class="modal-actions">${revealed
        ? button('Cần ôn lại', 'rotate-ccw', 'review-again', 'secondary') + button('Đã nhớ', 'check', 'review-remembered', 'primary')
        : button('Lật thẻ', 'eye', 'review-reveal', 'primary')}</div>`
      : `<p class="review-result">Đã nhớ <strong>${remembered}</strong> ${unit} · Cần ôn lại <strong>${retry.length}</strong> ${unit}</p>
        <div class="modal-actions">${retry.length ? button('Ôn lại thẻ chưa nhớ', 'rotate-ccw', 'review-retry', 'primary') : ''}${button('Xong', 'check', 'close', retry.length ? 'secondary' : 'primary')}</div>`}`
  if (card && revealed && !card.source && !(card.local ?? localGlossFor(card.text))) renderReviewVietnamese(card)
}

function reviewAnswer(card) {
  const reading = card.source ? tokensFor(card).map(word => word.pinyin || word.text).join(' ') : card.pinyin
  const meaning = card.source
    ? meaningFor(card)
    : (card.local ?? localGlossFor(card.text))?.[1]?.join(' · ') || card.english?.join(' · ')
  const grammar = card.source ? card.analysis?.grammar ?? grammarFor(card) : []
  return `<div class="word-pronunciation">${esc(reading)}${iconButton('Nghe phát âm', 'volume-2', 'review-speak', 'icon-button sound-button')}</div>
    <div class="review-meaning">${esc(meaning || (card.source ? 'Câu này chưa có bản dịch tiếng Việt.' : 'Mở sổ từ để tra nghĩa của từ này.'))}</div>
    ${card.source && card.sentenceMeaning ? `<p class="muted">${esc(sentenceSources[card.sentenceMeaning.source] || '')}</p>` : ''}
    ${grammar.length ? `<ul class="review-patterns">${grammar.map(item => `<li><strong>${esc(item.pattern)}</strong><p>${esc(item.detail)}</p></li>`).join('')}</ul>` : ''}`
}

async function renderReviewVietnamese(card) {
  const box = reviewDialog.querySelector('.review-meaning')
  try {
    const { vietnamese } = await getDictionary(card.text)
    if (!box?.isConnected || !reviewDialog.open || !vietnamese) return
    const entry = vietnamese.entries[0]
    const meanings = [...new Set(vietnamese.entries.flatMap(item => item.meanings))].slice(0, 5)
    box.innerHTML = `${esc(meanings.join(' · '))}<p class="dictionary-source">${vietnameseSource(vietnamese.source, entry.word)}</p>`
  } catch { /* the review card keeps its stored meaning */ }
}

function rateReview(remembered) {
  const card = review.cards[review.index]
  if (remembered) {
    review.remembered++
    delete reviewQueue[card.key]
  } else {
    review.retry.push(card)
    reviewQueue[card.key] = true
  }
  persist()
  review.index++
  review.revealed = false
  renderReview()
  reviewDialog.querySelector('[data-action="review-reveal"], .modal-actions button')?.focus()
}

reviewDialog.addEventListener('close', () => {
  if (screen !== 'review-hub') return
  const { action, index } = review.opener.dataset
  renderReviewHub()
  const target = [...main.querySelectorAll('[data-action]')].find(item => item.dataset.action === action && item.dataset.index === index)
  if (target && !target.disabled) target.focus()
  else {
    const heading = main.querySelector('h1')
    heading.tabIndex = -1
    heading.focus()
  }
})

const actions = {
  study: () => navigate('study'), library: () => navigate('library'), saved: () => navigate('saved'),
  admin: () => navigate('admin'),
  dictionary: () => navigate('dictionary'),
  'catalog-word': element => {
    const word = catalog.items[Number(element.dataset.index)]
    if (!word) return
    activeWord = catalog.selected = word
    panelTab = 'meaning'
    main.querySelectorAll('.catalog-result').forEach(row => row.setAttribute('aria-pressed', String(row === element)))
    paintWord()
    const detail = main.querySelector('#word-card')
    detail.focus({ preventScroll: true })
    detail.scrollIntoView({ block: 'nearest' })
  },
  'catalog-back': () => {
    const target = main.querySelector('.catalog-result[aria-pressed="true"]') ?? main.querySelector('#catalog-query')
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'nearest' })
  },
  'catalog-page': element => {
    clearTimeout(catalogTimer)
    catalog.page = Number(element.dataset.page)
    loadCatalog(true)
  },
  'catalog-retry': () => loadCatalog(true),
  'review-hub': () => navigate('review-hub'),
  account: () => openAuth(),
  'auth-mode': () => { authMode = authMode === 'login' ? 'register' : 'login'; paintAuth(); authDialog.querySelector('[name="username"]').focus() },
  logout,
  menu: () => document.querySelector('.mobile-menu').setAttribute('aria-expanded', String(app.classList.toggle('nav-open'))),
  help: () => document.querySelector('#help-dialog').showModal(),
  import: openImport, close: element => element.closest('dialog').close(),
  'mode-manual': () => setImportTab('manual'), 'mode-search': () => setImportTab('search'), 'mode-youtube': () => setImportTab('youtube'), 'mode-audio': () => setImportTab('audio'), 'youtube-connect': connect, transcribe,
  'lyrics-search': searchLyrics, 'pick-lyrics': element => pickLyrics(element.dataset.id, element),
  microphone: dictate,
  prev: () => changeLine(index - 1, 'prev'), next: () => changeLine(index + 1, 'next'),
  jump: element => changeLine(Number(element.dataset.index), 'jump'),
  'open-sample': () => selectLesson(sample),
  'open-lesson': element => selectLesson([sample, ...lessons][Number(element.dataset.index)]),
  'open-personal-lesson': element => {
    const item = lessons.find(song => song.id === element.dataset.id)
    if (item) selectLesson(item)
  },
  'open-public-lesson': element => openPublicLesson(element.dataset.id),
  'save-guest-lesson': element => saveGuestLesson(element.dataset.id),
  'lesson-visibility': element => requireAccount(() => showVisibility(element.dataset.id)),
  'edit-lesson': element => openLessonDialog('edit', element.dataset.id),
  'delete-lesson': element => openLessonDialog('delete', element.dataset.id),
  'public-page': element => { libraryPage += Number(element.dataset.step); loadLibrary() },
  'retry-library': loadLibrary,
  word: element => {
    wordIndex = Number(element.dataset.index)
    document.querySelectorAll('.token').forEach(button => button.setAttribute('aria-pressed', String(button === element)))
    renderWord()
  },
  'saved-word': element => {
    activeWord = bookmarks[Number(element.dataset.index)]
    updateSavedList()
    main.querySelector(`[data-action="saved-word"][data-index="${element.dataset.index}"]`)?.focus()
    paintWord()
  },
  'toggle-pinyin': () => { showPinyin = !showPinyin; persist(); renderLine(); main.querySelector('[data-action="toggle-pinyin"]')?.focus() },
  'toggle-translation': () => { showTranslation = !showTranslation; persist(); renderSentenceMeaning(); main.querySelector('[data-action="toggle-translation"]')?.focus() },
  'translate-sentence': requestSentenceMeaning,
  done: () => {
    const done = status().done
    const mark = done.indexOf(index)
    if (mark >= 0) {
      done.splice(mark, 1)
      delete reviewQueue[`sentence:${lesson.id}:${index}`]
    } else done.push(index)
    persist()
    renderLine()
    main.querySelector('[data-action="done"]')?.focus()
    if (done.length === lesson.lines.length) toast('Cậu đã học hết các câu trong bài này.')
  },
  'speak-line': () => speak(lesson.lines[index].text), 'speak-word': () => speak(activeWord.text),
  'practice-line': () => openPronunciation(lesson.lines[index].text, false),
  'practice-word': () => openPronunciation(activeWord.text, true),
  'practice-sample': () => speak(practiceTarget), 'practice-listen': listenForPronunciation,
  video: () => playVideo(), 'media-line': playMediaLine,
  meaning: () => { panelTab = 'meaning'; paintWord(); main.querySelector('[data-action="meaning"]')?.focus() },
  writing: () => { panelTab = 'writing'; paintWord(); main.querySelector('[data-action="writing"]')?.focus() },
  animate: () => strokeWriters.forEach(writer => { writer.cancelQuiz(); writer.animateCharacter() }),
  quiz: () => {
    let completed = 0
    strokeWriters.forEach(writer => writer.quiz({ onComplete: () => { if (++completed === strokeWriters.length) toast('Đã viết xong các chữ.') } }))
  },
  bookmark: () => {
    const word = activeWord
    if (account && syncStatus !== 'expired') toggleBookmark(word)
    else openAuth(() => toggleBookmark(word, true))
  },
  export: downloadWords, analyze,
  review: element => startReview(vocabularyCards(), 'Ôn từ vựng', 'từ', element),
  'review-current': element => requireAccount(() => {
    if (element.isConnected) startReview(sentenceCards(lesson), 'Ôn câu đã học', 'câu', element)
    else navigate('review-hub')
  }),
  'review-lesson': element => startReview(sentenceCards([sample, ...lessons][Number(element.dataset.index)]), 'Ôn câu đã học', 'câu', element),
  'review-pending': element => startReview(pendingReviewCards(), 'Ôn lại mục chưa nhớ', 'mục', element),
  'review-reveal': () => { review.revealed = true; renderReview(); reviewDialog.querySelector('[data-action="review-again"]').focus() },
  'review-speak': () => speak(review.cards[review.index].text),
  'review-again': () => rateReview(false), 'review-remembered': () => rateReview(true),
  'review-retry': () => {
    review = { ...review, cards: review.retry, index: 0, remembered: 0, retry: [], revealed: false }
    renderReview()
    reviewDialog.querySelector('[data-action="review-reveal"]').focus()
  },
}

app.addEventListener('click', event => {
  const target = event.target.closest('[data-action]')
  if (!target || target.disabled || !actions[target.dataset.action]) return
  event.preventDefault()
  actions[target.dataset.action](target)
})
app.addEventListener('submit', event => {
  if (event.target.id !== 'catalog-form') return
  event.preventDefault()
  queueCatalogSearch()
})
app.addEventListener('input', event => {
  if (event.target.id === 'saved-search') updateSavedList()
  if (event.target.id === 'catalog-query' && !event.isComposing) queueCatalogSearch(300)
})
app.addEventListener('compositionend', event => {
  if (event.target.id === 'catalog-query') queueCatalogSearch(300)
})
app.addEventListener('change', event => {
  const { id, value } = event.target
  if (id === 'saved-hsk') updateSavedList()
  if (id === 'catalog-edition') {
    catalog.edition = value
    paintCatalogLevels()
    queueCatalogSearch()
  }
  if (id === 'catalog-level') { catalog.level = value; queueCatalogSearch() }
  if (id === 'catalog-sort') { catalog.sort = value; queueCatalogSearch() }
})
document.addEventListener('keydown', event => {
  if (screen !== 'study' || document.querySelector('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable) return
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    changeLine(index + (event.key === 'ArrowLeft' ? -1 : 1))
  }
})
window.speechSynthesis?.getVoices()
const activation = /^#kich-hoat=([a-f0-9]{64})$/.exec(location.hash)
if (activation) history.replaceState(null, '', location.pathname + location.search)
navigate(location.hash === '#quan-tri' ? 'admin' : 'study')
try {
  const session = await accountRequest('session')
  if (!account && !authDialog.open) activateAccount(session)
} catch { /* guests can use the classroom */ }
if (activation) {
  activationToken = activation[1]
  authMode = 'activate'
  paintAuth()
  authDialog.showModal()
}
try {
  const response = await fetch('/api/config')
  if (response.ok) config = await response.json()
} catch { /* the local learning tools remain available */ }
if (screen === 'study') renderGrammar()
setImportTab(importTab)
if (!microphone) updateImportSpeech()
await oauthResult()
