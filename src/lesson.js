import { pinyin } from 'pinyin-pro'
import { Converter } from 'opencc-js/t2cn'

export const sample = {
  id: 'moon-river',
  title: 'Ánh trăng bên sông',
  han: '月光在河边',
  lines: [
    { text: '月光轻轻落在河面上', translation: 'Ánh trăng nhẹ nhàng rơi trên mặt sông.', words: [['月光', 'danh từ', ['ánh trăng', 'ánh sáng phát ra từ mặt trăng']], ['轻轻', 'trạng từ', ['nhẹ nhàng', 'khẽ, êm']], ['落', 'động từ', ['rơi, đáp xuống', 'hạ xuống']], ['在', 'giới từ', ['ở, tại', 'đang (khi đứng trước động từ)']], ['河面', 'danh từ', ['mặt sông']], ['上', 'từ chỉ phương vị', ['trên, phía trên', 'lên (khi làm động từ)']]], grammar: [{ pattern: 'Chủ ngữ + trạng từ + động từ + 在 + nơi chốn', detail: '轻轻 đứng trước 落 để chỉ cách ánh trăng rơi. 在河面上 theo sau động từ để xác định nơi ánh trăng đáp xuống.' }, { pattern: 'Danh từ + 上', detail: '河面上 nghĩa là “trên mặt sông”. 上 đứng sau địa điểm để diễn tả vị trí.' }] },
    { text: '晚风吹过安静的小路', translation: 'Gió đêm thổi qua con đường nhỏ yên tĩnh.', grammar: [{ pattern: 'Tính từ + 的 + danh từ', detail: '安静的小路 là “con đường nhỏ yên tĩnh”. 的 nối phần miêu tả 安静 với 小路.' }, { pattern: 'Động từ + 过', detail: '吹过 diễn tả làn gió thổi qua một nơi. Ở đây 过 chỉ hướng chuyển động.' }] },
    { text: '我把心事写进一封信', translation: 'Mình viết những tâm sự vào một lá thư.', grammar: [{ pattern: 'Chủ ngữ + 把 + tân ngữ + động từ + bổ ngữ', detail: '把 đưa 心事 lên trước động từ 写. Bổ ngữ 进 cho thấy những tâm sự được viết vào trong lá thư.' }] },
    { text: '让它跟着流水去远方', translation: 'Để lá thư theo dòng nước trôi về phương xa.', grammar: [{ pattern: '让 + người/vật + hành động', detail: '让它跟着流水 diễn tả việc để cho lá thư đi theo dòng nước.' }] },
    { text: '如果你也看见这轮月亮', translation: 'Nếu cậu cũng nhìn thấy vầng trăng này,', grammar: [{ pattern: '如果 + điều kiện', detail: '如果 mở đầu vế điều kiện, được nối với ý ở câu tiếp theo. 轮 là lượng từ dùng cho vầng trăng.' }] },
    { text: '就把思念留在微风里', translation: 'Thì hãy gửi nỗi nhớ lại trong làn gió nhẹ.', grammar: [{ pattern: '如果…，就…', detail: '就 mở đầu vế kết quả tương ứng với điều kiện ở câu trước. 留在微风里 nghĩa là để lại trong làn gió nhẹ.' }] },
  ],
}

const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })
const simplify = Converter({ from: 't', to: 'cn' })
export const toSimplified = text => simplify(text)
export const hasHan = text => /\p{Script=Han}/u.test(text)

const localWords = {
  设下: ['cụm động từ', ['đặt ra, bày ra hoặc giăng sẵn, như trong 设下陷阱 (giăng bẫy)', '设 là đặt hoặc bày ra. 下 ở đây đứng sau động từ, nhấn mạnh việc đã đặt hoặc thiết lập.']],
  设: ['động từ', ['đặt, dựng, thiết lập', 'bày ra, sắp đặt']],
  下: ['động từ / từ chỉ phương vị', ['xuống, đi xuống', 'dưới, phía dưới', 'có thể đứng sau động từ làm bổ ngữ']],
  许下: ['cụm động từ', ['hứa, đưa ra lời hứa', 'thường dùng trong 许下承诺 (đưa ra lời cam kết)']],
  写下: ['cụm động từ', ['viết xuống, ghi lại']],
  记下: ['cụm động từ', ['ghi lại, ghi nhớ']],
  埋下: ['cụm động từ', ['chôn xuống', 'gieo mầm hoặc tạo sẵn nguyên nhân cho việc về sau']],
  爱: ['động từ / danh từ', ['yêu, thương', 'tình yêu']], 喜欢: ['động từ', ['thích, yêu thích']], 想: ['động từ', ['muốn', 'nghĩ, nhớ']], 想念: ['động từ', ['nhớ nhung']], 说: ['động từ', ['nói', 'kể']], 告诉: ['động từ', ['nói cho biết, báo cho']], 听: ['động từ', ['nghe', 'nghe theo']], 看: ['động từ', ['nhìn, xem', 'đọc (sách)']], 等: ['động từ / trợ từ', ['đợi, chờ', 'vân vân, cùng loại']], 走: ['động từ', ['đi, bước', 'rời đi']], 回来: ['động từ', ['quay lại, trở về']], 回忆: ['động từ / danh từ', ['hồi tưởng', 'hồi ức']], 忘记: ['động từ', ['quên']], 知道: ['động từ', ['biết']], 记得: ['động từ', ['nhớ']], 梦: ['danh từ / động từ', ['giấc mơ', 'mơ']], 梦想: ['danh từ / động từ', ['ước mơ', 'mơ ước']], 眼泪: ['danh từ', ['nước mắt']], 心: ['danh từ', ['tim', 'lòng, tâm trí']], 朋友: ['danh từ', ['bạn bè']], 你好: ['lời chào', ['xin chào']], 谢谢: ['lời cảm ơn', ['cảm ơn']], 对不起: ['lời xin lỗi', ['xin lỗi']], 我们: ['đại từ', ['chúng tôi, chúng mình']], 他们: ['đại từ', ['họ']], 他: ['đại từ', ['anh ấy, cậu ấy']], 她: ['đại từ', ['cô ấy, chị ấy']], 自己: ['đại từ', ['bản thân, chính mình']],
  不: ['phó từ phủ định', ['không']], 没: ['phó từ / động từ', ['chưa, không', 'không có']], 没有: ['động từ / phó từ', ['không có', 'chưa, không (trước động từ)']], 有: ['động từ', ['có, sở hữu', 'tồn tại']], 是: ['động từ', ['là, đúng']], 都: ['trạng từ', ['đều, tất cả', 'đã (nhấn mạnh trong một số câu)']], 还: ['trạng từ / động từ', ['còn, vẫn, cũng', 'trả lại (huán)']], 再: ['trạng từ', ['lại (việc chưa xảy ra)', 'rồi mới']], 又: ['trạng từ', ['lại (việc đã xảy ra)', 'vừa… vừa…']], 只: ['trạng từ / lượng từ', ['chỉ (zhǐ)', 'con, chiếc (zhī)']], 很: ['trạng từ', ['rất']], 最: ['trạng từ', ['nhất']], 会: ['động từ / danh từ', ['biết làm, có thể', 'sẽ, có khả năng', 'cuộc họp']], 要: ['động từ', ['muốn, cần', 'sắp, sẽ']], 可以: ['động từ năng nguyện', ['có thể, được phép']], 一起: ['trạng từ', ['cùng nhau']], 永远: ['trạng từ', ['mãi mãi']], 终于: ['trạng từ', ['cuối cùng thì']], 已经: ['trạng từ', ['đã, rồi']], 现在: ['danh từ chỉ thời gian', ['bây giờ, hiện tại']], 这里: ['đại từ chỉ nơi chốn', ['ở đây, chỗ này']], 那里: ['đại từ chỉ nơi chốn', ['ở đó, chỗ kia']],
  今天: ['danh từ chỉ thời gian', ['hôm nay']], 明天: ['danh từ chỉ thời gian', ['ngày mai']], 昨天: ['danh từ chỉ thời gian', ['hôm qua']], 时候: ['danh từ', ['lúc, thời điểm']], 时间: ['danh từ', ['thời gian']], 世界: ['danh từ', ['thế giới']], 故事: ['danh từ', ['câu chuyện']], 温柔: ['tính từ', ['dịu dàng, ấm áp']], 快乐: ['tính từ', ['vui vẻ, hạnh phúc']], 孤单: ['tính từ', ['cô đơn']], 夜: ['danh từ', ['đêm']], 星星: ['danh từ', ['ngôi sao']], 天空: ['danh từ', ['bầu trời']], 雨: ['danh từ', ['mưa']], 风: ['danh từ', ['gió']], 海: ['danh từ', ['biển']], 花: ['danh từ / động từ', ['hoa', 'tiêu, dùng (tiền hoặc thời gian)']], 路: ['danh từ', ['đường, lối đi']], 家: ['danh từ / lượng từ', ['nhà, gia đình', 'lượng từ cho cửa hàng, doanh nghiệp']], 歌: ['danh từ', ['bài hát']], 唱: ['động từ', ['hát']], 音乐: ['danh từ', ['âm nhạc']],
  晚风: ['danh từ', ['gió chiều, gió đêm']], 吹过: ['động từ', ['thổi qua']], 吹: ['động từ', ['thổi']], 过: ['động từ / trợ từ', ['đi qua', 'đã từng trải qua']], 安静: ['tính từ', ['yên tĩnh', 'im lặng']], 的: ['trợ từ', ['nối định ngữ với danh từ', 'chỉ sở hữu']], 小路: ['danh từ', ['đường nhỏ', 'lối đi']], 我: ['đại từ', ['tôi, mình']], 你: ['đại từ', ['bạn, cậu']], 把: ['giới từ / lượng từ', ['đưa đối tượng lên trước động từ', 'lượng từ cho vật có tay cầm']], 心事: ['danh từ', ['tâm sự, chuyện trong lòng']], 写进: ['động từ', ['viết vào']], 写: ['động từ', ['viết']], 进: ['động từ / bổ ngữ', ['tiến vào, đi vào']], 一: ['số từ', ['một']], 一封: ['cụm số lượng', ['một (lá thư)']], 封: ['lượng từ', ['phong, lá (dùng cho thư)']], 信: ['danh từ / động từ', ['thư', 'tin tưởng']], 让: ['động từ', ['để cho, khiến', 'nhường']], 它: ['đại từ', ['nó (dùng cho vật hoặc động vật)']], 跟着: ['động từ', ['đi theo']], 流水: ['danh từ', ['nước chảy, dòng nước']], 去: ['động từ', ['đi, đến']], 远方: ['danh từ', ['phương xa']], 如果: ['liên từ', ['nếu, giả sử']], 也: ['trạng từ', ['cũng']], 看见: ['động từ', ['nhìn thấy']], 这: ['đại từ', ['này, đây']], 轮: ['lượng từ / danh từ', ['vầng (dùng cho trăng)', 'bánh xe']], 月亮: ['danh từ', ['mặt trăng']], 就: ['trạng từ', ['thì, liền, ngay']], 思念: ['động từ / danh từ', ['nhớ nhung', 'nỗi nhớ']], 留: ['động từ', ['để lại', 'ở lại']], 留在: ['động từ', ['ở lại tại, để lại ở']], 微风: ['danh từ', ['gió nhẹ, làn gió']], 里: ['từ chỉ phương vị', ['trong, bên trong']],
}
for (const [word, type, notes] of sample.lines[0].words) localWords[word] = [type, notes]

export const localGlossWords = Object.keys(localWords)

export function localGlossFor(word) {
  const simplified = Object.hasOwn(localWords, word) ? word : simplify(word)
  return Object.hasOwn(localWords, simplified) ? localWords[simplified] : undefined
}

export function tokensFor(line) {
  const readings = new Map()
  const simplified = simplify(line.text)
  const spelling = simplified.length === line.text.length ? simplified : line.text
  let offset = 0
  for (const item of pinyin(spelling, { type: 'all' })) {
    readings.set(offset, item)
    offset += item.origin.length
  }
  const parts = line.words
    ? [...line.words.reduce(({ offset, parts }, [segment]) => ({
      offset: offset + segment.length, parts: [...parts, { segment, index: offset, isWordLike: true }],
    }), { offset: 0, parts: [] }).parts]
    : [...segmenter.segment(line.text)]
  return parts.map(({ segment, index, isWordLike }) => {
    let reading = ''
    let pos = index
    for (const character of segment) {
      const item = readings.get(pos)
      if (item?.isZh) reading += (reading ? ' ' : '') + item.pinyin
      pos += character.length
    }
    return { text: segment, pinyin: reading, selectable: isWordLike && hasHan(segment), local: localGlossFor(segment) }
  })
}

const patterns = [
  [/如果.+[就会便]/u, '如果…，就…', '如果 mở đầu điều kiện. 就 (hoặc 便) dẫn vào hệ quả.'],
  [/虽然|雖然/u, '虽然…，但是…', '虽然 nêu một tình huống tương phản với ý chính. Trong lời hát, vế sau có thể lược 但是 hoặc nằm ở câu tiếp theo.'],
  [/因为|因為/u, '因为…，所以…', '因为 giới thiệu nguyên nhân. 所以 có thể giới thiệu kết quả và đôi khi được lược bỏ.'],
  [/(?:我|你|他|她|它|们|們|请|請|别|別|就|再|先|想|要|会|會|能|可以)把(?=\p{Script=Han})/u, 'Chủ ngữ + 把 + đối tượng + động từ', 'Nếu 把 dùng như giới từ, đối tượng đứng ngay sau 把, trước hành động tác động lên nó.'],
  [/被(?=\p{Script=Han})/u, 'Có thể là cấu trúc bị động với 被', 'Khi 被 làm dấu hiệu bị động, chủ ngữ chịu tác động của hành động đứng sau 被.'],
  [/\p{Script=Han}的\p{Script=Han}/u, 'Thành phần bổ nghĩa + 的 + danh từ', 'Một cách dùng thường gặp của 的 là nối phần mô tả hoặc chỉ sở hữu với danh từ theo sau.'],
  [/在\p{Script=Han}+[上里裡下中]/u, '在 + nơi chốn + từ chỉ vị trí', '在 có thể giới thiệu địa điểm. 上、里、下、中 đặt sau danh từ để xác định vị trí cụ thể.'],
  [/[吗嗎][？?]?$/u, 'Câu hỏi có/không với 吗', 'Thêm 吗 vào cuối một câu trần thuật để hỏi người nghe xác nhận.'],
  [/[了][。！？.!?]?$/u, 'Trợ từ cuối câu 了', 'Ở cuối câu, 了 thường báo hiệu một tình huống mới hoặc một sự thay đổi.'],
]

export function grammarFor(line) {
  return line.grammar ?? patterns.filter(([pattern]) => pattern.test(line.text)).map(([, pattern, detail]) => ({ pattern, detail }))
}

export function parseYouTube(input) {
  try {
    const url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : 'https://' + input.trim())
    const host = url.hostname.replace(/^(www\.|m\.)/, '')
    const path = url.pathname.split('/').filter(Boolean)
    const id = host === 'youtu.be' ? path[0] : host === 'youtube.com' ? (path[0] === 'watch' ? url.searchParams.get('v') : ['shorts', 'embed', 'live'].includes(path[0]) ? path[1] : null) : null
    return /^[\w-]{11}$/.test(id ?? '') ? id : null
  } catch { return null }
}

const stamp = '(?:\\d{1,3}:)?\\d{2}:\\d{2}[.,]\\d{3}'
const timing = new RegExp(`^(${stamp})\\s+-->\\s+(${stamp})(?:\\s|$)`)
const seconds = stamp => stamp.replace(',', '.').split(':').reduce((total, part) => total * 60 + Number(part), 0)

const transcriptTime = /^(\d{1,3}:[0-5]\d(?::[0-5]\d)?)(?=\s|\p{Script=Han}|$)/u
const lrcTime = /\[(\d{1,3}:[0-5]\d(?:[.,]\d{1,3})?)\]/g

function parseTimestampedLyrics(text) {
  const cues = new Map()
  let active = []
  for (const row of text.split('\n')) {
    const line = row.trim()
    const lrc = line.match(/^(?:\[\d{1,3}:[0-5]\d(?:[.,]\d{1,3})?\])+/)
    const transcript = line.match(transcriptTime)
    let content = line
    if (lrc || transcript) {
      const marks = lrc ? [...lrc[0].matchAll(lrcTime)].map(match => match[1]) : [transcript[1]]
      active = marks.map(seconds)
      for (const time of active) if (!cues.has(time)) cues.set(time, new Set())
      content = line.slice((lrc || transcript)[0].length).trim()
    } else if (/^\[[a-z]+:/i.test(line)) {
      continue
    }
    if (hasHan(content)) for (const time of active) cues.get(time).add(content)
  }
  if (!cues.size) return null
  const ordered = [...cues].sort(([a], [b]) => a - b)
  return ordered.flatMap(([start, parts], i) => parts.size
    ? [{ text: [...parts].join(' '), start, end: ordered[i + 1]?.[0] ?? start + 5 }]
    : [])
}

export function parseLyrics(input, captionsOnly = false) {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim()
  const blocks = text.split(/\n[\t ]*\n/)
  const captions = blocks.flatMap(block => {
    const rows = block.split('\n')
    if (/^(?:NOTE(?:\s|$)|STYLE$|REGION$)/.test(rows[0])) return []
    const i = rows.findIndex(row => timing.test(row.trim()))
    if (i < 0) return []
    const [, start, end] = rows[i].trim().match(timing)
    const part = rows.slice(i + 1).join('').replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|apos|nbsp|lrm|rlm);/g, entity =>
      ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ', '&lrm;': '', '&rlm;': '' })[entity]).trim()
    return hasHan(part) && seconds(end) > seconds(start) ? [{ text: part, start: seconds(start), end: seconds(end) }] : []
  })
  if (captionsOnly || /^(WEBVTT\b)/.test(text) || text.split('\n').some(row => timing.test(row.trim()))) return captions.sort((a, b) => a.start - b.start)
  return parseTimestampedLyrics(text) ?? text.split('\n')
    .filter(row => !/^\s*\[(?:ar|ti|al|by|offset|length|re|ve|au):/i.test(row))
    .flatMap(row => row.split(/(?<=[。！？!?；])\s*/u))
    .map(text => text.trim()).filter(hasHan).map(text => ({ text }))
}

export function timeLabel(seconds) {
  if (!Number.isFinite(seconds)) return ''
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}
