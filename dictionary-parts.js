export function dictionaryParts(text, dictionary) {
  if (typeof text !== 'string' || !/^\p{Script=Han}+$/u.test(text) || dictionary.has(text)) return []
  const characters = [...text]
  if (characters.length < 2 || characters.length > 40) return []

  const best = Array(characters.length + 1)
  best[characters.length] = []
  for (let start = characters.length - 1; start >= 0; start--) {
    for (let end = characters.length; end > start; end--) {
      if (!best[end]) continue
      const part = characters.slice(start, end).join('')
      if (dictionary.has(part) && (!best[start] || best[end].length + 1 < best[start].length)) {
        best[start] = [part, ...best[end]]
      }
    }
  }

  return (best[0] ?? []).map(word => ({ word, entries: dictionary.get(word).slice(0, 3) }))
}
