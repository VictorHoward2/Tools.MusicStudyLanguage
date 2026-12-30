import { accountRequest } from './account.js'

const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
const statuses = ['Công khai', 'Đã gỡ', 'Chủ bài đã rút']

export function renderAdmin(main, { account, button, esc }) {
  main.innerHTML = `<div class="page-intro"><h1>Quản trị</h1></div>`
  if (!account?.admin) {
    main.insertAdjacentHTML('beforeend', `<p class="muted empty">${account ? 'Tài khoản này chưa có quyền quản trị.' : 'Đăng nhập bằng tài khoản quản trị để tiếp tục.'}</p>
      ${account ? '' : button('Đăng nhập', 'user-round', 'account', 'primary')}`)
    return
  }
  main.insertAdjacentHTML('beforeend', `<section class="card admin-card" aria-label="Quản lý thư viện chung">
    <nav class="admin-tabs" aria-label="Công cụ quản trị">
      <button class="secondary" type="button" data-admin-view="publications" aria-pressed="true">Bài công khai</button>
      <button class="secondary" type="button" data-admin-view="history" aria-pressed="false">Lịch sử thao tác</button>
    </nav>
    <form class="admin-search" role="search"><label>Tìm bài<input name="q" type="search" maxlength="100" placeholder="Tên bài, tên người đăng hoặc mã bài"></label>
      <label>Trạng thái<select name="status"><option value="all">Tất cả</option><option value="public">Công khai</option><option value="hidden">Đã gỡ</option><option value="withdrawn">Chủ bài đã rút</option></select></label>
      <button class="primary" type="submit">Tìm</button></form>
    <p class="muted admin-status" role="status"></p><div class="admin-results"></div>
    <dialog class="admin-dialog" aria-labelledby="admin-dialog-title"><form method="dialog">
      <div class="modal-heading"><h2 id="admin-dialog-title"></h2><button class="secondary" type="button" data-admin-cancel>Đóng</button></div>
      <p class="hint admin-confirm-text"></p>
      <label class="field">Lý do (không bắt buộc)<textarea name="reason" rows="3" maxlength="300"></textarea></label>
      <p class="form-error" role="alert" hidden></p><div class="modal-actions"><button class="primary" type="submit"></button></div>
    </form></dialog></section>`)
  const panel = main.querySelector('.admin-card')
  const search = panel.querySelector('.admin-search')
  const status = panel.querySelector('.admin-status')
  const results = panel.querySelector('.admin-results')
  const modal = panel.querySelector('.admin-dialog')
  let view = 'publications'
  let page = 1
  let request = 0
  let selected
  let rows = []

  function publicationRow(row, index) {
    const label = row.hidden ? 'Khôi phục' : 'Gỡ bài'
    const available = !row.hidden || row.restorable
    return `<li><div><h3>${esc(row.title || 'Bài đã gỡ trước đây')}</h3>
      <p>${esc(row.owner)} · ${row.lineCount} câu · ${date.format(row.publishedAt)}</p></div>
      <span class="admin-badge" data-state="${row.hidden}">${statuses[row.hidden]}</span>
      ${available ? `<button class="secondary" type="button" data-admin-row="${index}">${label}</button>` : ''}</li>`
  }

  function historyRow(row) {
    const label = row.action === 'hide' ? 'Đã gỡ' : 'Đã khôi phục'
    return `<li><div><h3>${esc(row.title || row.publicationId)}</h3>
      <p>${esc(row.admin)} · <time datetime="${new Date(row.happenedAt).toISOString()}">${date.format(row.happenedAt)}</time></p>
      ${row.reason ? `<p class="admin-reason">${esc(row.reason)}</p>` : ''}</div>
      <span class="admin-badge" data-state="${row.action === 'hide' ? 1 : 0}">${label}</span></li>`
  }

  async function load(message = '') {
    const current = ++request
    status.textContent = message || 'Đang tải…'
    results.setAttribute('aria-busy', 'true')
    results.replaceChildren()
    const params = new URLSearchParams({ page })
    if (view === 'publications') for (const [key, value] of new FormData(search)) params.set(key, value)
    try {
      const data = await accountRequest(`admin/${view}?${params}`)
      if (current !== request || !panel.isConnected) return
      if (!data.items.length && page > 1) { page--; return load(message) }
      rows = data.items
      status.textContent = message
      results.innerHTML = rows.length ? `<ul class="admin-list">${rows.map(view === 'publications' ? publicationRow : historyRow).join('')}</ul>`
        : `<p class="muted empty">${view === 'publications' ? 'Không có bài phù hợp.' : 'Chưa có thao tác quản trị nào.'}</p>`
      if (page > 1 || data.hasNext) results.insertAdjacentHTML('beforeend', `<nav class="catalog-pagination" aria-label="Trang kết quả">
        <button class="secondary" type="button" data-admin-page="-1" ${page === 1 ? 'disabled' : ''}>Trang trước</button><span>Trang ${page}</span>
        <button class="secondary" type="button" data-admin-page="1" ${data.hasNext ? '' : 'disabled'}>Trang sau</button></nav>`)
    } catch (error) {
      if (current !== request || !panel.isConnected) return
      status.textContent = error.status === 401 || error.status === 403 ? 'Phiên đăng nhập hiện không có quyền quản trị.' : 'Chưa tải được dữ liệu quản trị.'
      if (error.status !== 401 && error.status !== 403) results.innerHTML = '<button class="secondary" type="button" data-admin-retry>Thử lại</button>'
    } finally {
      if (current === request) results.removeAttribute('aria-busy')
    }
  }

  search.addEventListener('submit', event => { event.preventDefault(); page = 1; load() })
  search.elements.status.addEventListener('change', () => { page = 1; load() })
  panel.addEventListener('click', event => {
    const target = event.target.closest('button')
    if (!target) return
    if (target.hasAttribute('data-admin-view')) {
      view = target.dataset.adminView
      page = 1
      search.hidden = view === 'history'
      panel.querySelectorAll('[data-admin-view]').forEach(tab => tab.setAttribute('aria-pressed', String(tab === target)))
      load()
    } else if (target.hasAttribute('data-admin-page')) {
      page += Number(target.dataset.adminPage)
      load()
    } else if (target.hasAttribute('data-admin-retry')) load()
    else if (target.hasAttribute('data-admin-cancel')) modal.close()
    else if (target.hasAttribute('data-admin-row')) {
      selected = rows[Number(target.dataset.adminRow)]
      const label = selected.hidden ? 'Khôi phục bài công khai' : 'Gỡ khỏi thư viện chung'
      modal.querySelector('h2').textContent = label
      modal.querySelector('.admin-confirm-text').textContent = selected.hidden
        ? `Mọi người sẽ xem được bản đã công khai của “${selected.title}”.`
        : `“${selected.title}” sẽ ẩn khỏi thư viện chung. Chủ bài vẫn xem được bản riêng.`
      modal.querySelector('[type="submit"]').textContent = label
      modal.querySelector('[role="alert"]').hidden = true
      modal.querySelector('textarea').value = ''
      modal.showModal()
    }
  })
  modal.addEventListener('cancel', event => {
    if (modal.querySelector('[type="submit"]').disabled) event.preventDefault()
  })
  modal.addEventListener('submit', async event => {
    event.preventDefault()
    const action = selected.hidden ? 'restore' : 'hide'
    const submit = modal.querySelector('[type="submit"]')
    const close = modal.querySelector('[data-admin-cancel]')
    const errorBox = modal.querySelector('[role="alert"]')
    const reason = modal.querySelector('textarea').value
    submit.disabled = close.disabled = true
    errorBox.hidden = true
    try {
      await accountRequest(`admin/publications/${encodeURIComponent(selected.id)}/${action}`, 'POST', { reason }, account.username)
      modal.close()
      await load(action === 'hide' ? 'Đã gỡ bài khỏi thư viện chung.' : 'Đã khôi phục bài công khai.')
      panel.querySelector('[data-admin-view="publications"]').focus({ preventScroll: true })
    } catch (error) {
      errorBox.hidden = false
      errorBox.textContent = error.status === 409 ? 'Trạng thái bài đã đổi. Đóng hộp thoại và tải lại danh sách.' : 'Chưa lưu được thao tác. Cậu thử lại nhé.'
      if (error.status === 409) load()
    } finally { submit.disabled = close.disabled = false }
  })
  load()
}
