const width = 80
const height = 66
const preference = 'han-ca-cat-hidden'

function drawCat(ctx, pose, phase = 0, facing = 1) {
  ctx.clearRect(0, 0, width, height)
  const running = pose === 'run'
  const playing = pose === 'play'
  const resting = pose === 'rest'
  const leap = playing ? 16 * Math.sin(Math.PI * phase) : 0
  const stride = running ? Math.sin(phase) * 5 : 0
  const bob = running ? Math.abs(Math.cos(phase)) * 3 : 0

  function oval(x, y, rx, ry, color) {
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }

  oval(40, 57, 25 - leap / 3, 3, 'rgba(32, 53, 45, .16)')
  ctx.save()
  ctx.translate(facing < 0 ? width : 0, -leap - bob)
  ctx.scale(facing, 1)

  ctx.strokeStyle = '#293331'
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(29, 47)
  if (resting) ctx.bezierCurveTo(9, 54, 9, 34, 19, 36)
  else ctx.bezierCurveTo(14, 43, 9, 24 + stride, 16, 23 + stride)
  ctx.stroke()

  oval(38, resting ? 48 : 42, 19, resting ? 10 : 12, '#293331')
  oval(35, resting ? 46 : 38, 13, 6, '#35423e')
  oval(27 + stride, 52, 6, 4, '#222c2a')
  oval(38 - stride, 53, 7, 4, '#293331')
  oval(53 + stride, 53, 7, 4, '#222c2a')
  oval(57 - stride / 2, 54, 7, 4, '#293331')

  ctx.save()
  ctx.translate(0, resting ? 6 : 0)
  ctx.fillStyle = '#222c2a'
  ctx.beginPath()
  ctx.moveTo(37, 30)
  ctx.lineTo(35, 15)
  ctx.quadraticCurveTo(35, 12, 38, 14)
  ctx.lineTo(48, 21)
  ctx.quadraticCurveTo(53, 19, 58, 21)
  ctx.lineTo(65, 14)
  ctx.quadraticCurveTo(68, 11, 68, 16)
  ctx.lineTo(68, 29)
  ctx.ellipse(53, 33, 17, 13, 0, -0.26, Math.PI * 1.09)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#af786e'
  ctx.beginPath()
  ctx.moveTo(39, 18)
  ctx.lineTo(40, 25)
  ctx.lineTo(45, 22)
  ctx.closePath()
  ctx.moveTo(65, 18)
  ctx.lineTo(60, 23)
  ctx.lineTo(65, 25)
  ctx.closePath()
  ctx.fill()

  for (const x of [47, 61]) {
    if (resting) {
      ctx.strokeStyle = '#e6bf72'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(x - 2.5, 33)
      ctx.quadraticCurveTo(x, 36, x + 2.5, 33)
      ctx.stroke()
    } else {
      oval(x, 32, 3.5, 3.8, '#f7c65e')
      oval(x + .7, 32, 1.15, 2.7, '#27312d')
      oval(x - .7, 30.5, .8, .8, '#fff2ca')
    }
  }
  oval(54, 37, 1.8, 1.2, '#d39687')
  ctx.restore()
  ctx.restore()
}

export function mountCat(app) {
  const widget = document.createElement('div')
  widget.className = 'site-cat'
  widget.innerHTML = `<button class="site-cat-pet" id="han-ca-cat-pet" type="button" aria-label="Chơi với mèo">
      <canvas width="${width}" height="${height}" aria-hidden="true"></canvas></button>
    <button class="site-cat-toggle" type="button" aria-controls="han-ca-cat-pet">Ẩn mèo</button>`
  const pet = widget.querySelector('.site-cat-pet')
  const toggle = widget.querySelector('.site-cat-toggle')
  const canvas = widget.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  ctx.scale(scale, scale)
  app.append(widget)

  const mouse = matchMedia('(hover: hover) and (pointer: fine)')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let hidden = false
  try { hidden = localStorage.getItem(preference) === '1' } catch { /* the control also works without storage */ }
  let frame = 0
  let winkTimer
  let target
  let position
  let facing = 1
  let lastTime = 0
  const canFollow = () => mouse.matches && !reduced.matches

  function park() {
    cancelAnimationFrame(frame)
    clearTimeout(winkTimer)
    frame = 0
    lastTime = 0
    target = position = undefined
    pet.classList.remove('is-following')
    pet.style.transform = ''
    drawCat(ctx, 'rest')
  }

  function paintControls() {
    const following = canFollow()
    widget.dataset.mode = following ? 'mouse' : 'corner'
    pet.hidden = hidden
    pet.tabIndex = following ? -1 : 0
    pet.setAttribute('aria-hidden', String(following))
    toggle.textContent = hidden ? 'Hiện mèo' : 'Ẩn mèo'
    park()
  }

  function chase(time) {
    frame = 0
    const elapsed = lastTime ? Math.min(40, time - lastTime) : 16
    lastTime = time
    const dx = target.x - position.x
    const dy = target.y - position.y
    const running = Math.hypot(dx, dy) > 3
    const ease = running ? 1 - Math.exp(-elapsed / 80) : 1
    position.x += dx * ease
    position.y += dy * ease
    if (Math.abs(dx) > 2) facing = dx < 0 ? -1 : 1
    pet.style.transform = `translate3d(${position.x}px, ${position.y}px, 0)`
    drawCat(ctx, running ? 'run' : 'rest', time / 48, facing)
    if (running) frame = requestAnimationFrame(chase)
    else lastTime = 0
  }

  window.addEventListener('pointermove', event => {
    if (hidden || !canFollow() || event.pointerType !== 'mouse' || event.target.closest?.('.site-cat, dialog')) return
    if (!position) {
      const bounds = pet.getBoundingClientRect()
      position = { x: bounds.x, y: bounds.y }
      pet.classList.add('is-following')
    }
    target = {
      x: Math.max(0, Math.min(innerWidth - pet.offsetWidth, event.clientX - 56)),
      y: Math.max(0, Math.min(innerHeight - pet.offsetHeight, event.clientY + 9)),
    }
    if (!frame) frame = requestAnimationFrame(chase)
  }, { passive: true })

  pet.addEventListener('click', () => {
    if (hidden || canFollow() || frame) return
    if (reduced.matches) {
      clearTimeout(winkTimer)
      drawCat(ctx, 'play')
      winkTimer = setTimeout(park, 230)
      return
    }
    const start = performance.now()
    function play(time) {
      const phase = Math.min(1, (time - start) / 760)
      drawCat(ctx, phase === 1 ? 'rest' : 'play', phase)
      frame = phase < 1 ? requestAnimationFrame(play) : 0
    }
    frame = requestAnimationFrame(play)
  })

  toggle.addEventListener('click', () => {
    hidden = !hidden
    try { localStorage.setItem(preference, hidden ? '1' : '0') } catch { /* keep the choice for this page */ }
    paintControls()
  })
  mouse.addEventListener('change', paintControls)
  reduced.addEventListener('change', paintControls)
  window.addEventListener('resize', park)
  document.addEventListener('visibilitychange', () => { if (document.hidden) park() })
  document.addEventListener('pointerout', event => { if (canFollow() && !event.relatedTarget) park() })
  paintControls()
}
