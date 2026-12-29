export const canRecord = Boolean(window.MediaRecorder && navigator.mediaDevices?.getUserMedia)

export async function transcribeLocally(audio, mode, signal) {
  const response = await fetch(`/api/speech/${mode}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-Han-Ca': '1' },
    body: audio,
    signal,
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}))
    const message = {
      busy: 'Máy chủ đang nhận dạng một đoạn khác. Cậu thử lại sau ít giây nhé.',
      quota: 'Cậu đã thử nhiều lần trong một phút. Hãy đợi một chút.',
      duration: 'Đoạn âm thanh dài quá giới hạn. Hãy cắt thành đoạn ngắn hơn.',
      audio: 'Không đọc được âm thanh. Hãy thử nói lại hoặc chọn tệp khác.',
      'no-speech': 'Chưa nhận dạng được lời tiếng Trung. Hãy thử đọc rõ hơn hoặc dùng đoạn ít nhạc nền hơn.',
      timeout: 'Đoạn này xử lý lâu quá. Hãy thử một đoạn ngắn hơn.',
    }[detail.error]
    throw new Error(message ?? 'Nhận dạng trên VPS chưa thành công. Hãy thử lại.')
  }
  return response.json()
}

function captionTime(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000))
  const fields = [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
  return fields.map(field => String(field).padStart(2, '0')).join(':') + '.' + String(ms % 1000).padStart(3, '0')
}

export function segmentsToVtt(segments) {
  const cues = segments.filter(segment => Number.isFinite(segment.start) && Number.isFinite(segment.end) && segment.end > segment.start)
  if (!cues.length) return null
  return 'WEBVTT\n\n' + cues.map(segment => `${captionTime(segment.start)} --> ${captionTime(segment.end)}\n${segment.text}`).join('\n\n')
}

export function recordLocally(mode, maxMs, { onRecord, onProcess, onResult, onError, onDone }) {
  const controller = new AbortController()
  let stream
  let recorder
  let timer
  const stopTracks = () => stream?.getTracks().forEach(track => track.stop())
  const stop = () => {
    clearTimeout(timer)
    if (recorder?.state === 'recording') recorder.stop()
    else if (!recorder) controller.abort()
  }

  void (async () => {
    await Promise.resolve()
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (controller.signal.aborted) return
      recorder = new MediaRecorder(stream)
      const audio = await new Promise((resolve, reject) => {
        const chunks = []
        recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }))
        recorder.onerror = () => reject(new Error('Trình duyệt không ghi được âm thanh từ micro.'))
        recorder.start()
        timer = setTimeout(stop, maxMs)
        onRecord()
      })
      stopTracks()
      if (controller.signal.aborted) return
      onProcess()
      const result = await transcribeLocally(audio, mode, controller.signal)
      if (!controller.signal.aborted) onResult(result)
    } catch (error) {
      if (!controller.signal.aborted) {
        onError(error.name === 'NotAllowedError' ? 'Cần cho phép trình duyệt sử dụng micro.'
          : error.name === 'NotFoundError' ? 'Trình duyệt chưa tìm thấy micro.'
            : error.message || 'Không ghi hoặc nhận dạng được âm thanh.')
      }
    } finally {
      clearTimeout(timer)
      stopTracks()
      onDone()
    }
  })()

  return {
    stop,
    abort() { controller.abort(); stop(); stopTracks() },
  }
}
