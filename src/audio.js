export const audioLimit = 24_000_000
export const audioFormat = file => file?.name?.match(/\.(mp3|m4a|wav|flac|ogg|webm|mp4)$/i)?.[1].toLowerCase()

async function audioStore(mode, action) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open('han-ca-files', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('audio')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Audio database is busy.'))
  })
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('audio', mode)
      const request = action(transaction.objectStore('audio'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally { database.close() }
}

export const saveAudio = (id, file) => audioStore('readwrite', store => store.put(file, id))
export const loadAudio = id => audioStore('readonly', store => store.get(id))
export const removeAudio = id => audioStore('readwrite', store => store.delete(id))
