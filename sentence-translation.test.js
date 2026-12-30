import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sentenceTranslator } from './sentence-translation.js'

const sentence = '明天我们在图书馆见。'

function mockApi(results) {
  const calls = []
  const fetchImpl = async url => {
    const params = new URL(url).searchParams
    const pair = params.get('langpair')
    calls.push([pair, params.get('q')])
    return Response.json(results[pair] ?? { responseStatus: 503 })
  }
  return { calls, fetchImpl }
}

const apiResult = translatedText => ({ responseStatus: 200, responseData: { translatedText } })

test('uses a direct API result without trying either fallback', async () => {
  const { calls, fetchImpl } = mockApi({ 'zh-CN|vi': apiResult('Mai mình gặp ở thư viện nhé.') })
  const translate = sentenceTranslator({ fetchImpl, local: async () => assert.fail('Unexpected model call') })
  assert.deepEqual(await translate(sentence), { text: 'Mai mình gặp ở thư viện nhé.', source: 'direct-api' })
  assert.deepEqual(calls, [['zh-CN|vi', sentence]])
})

test('uses both API steps in order when the direct result echoes the Chinese text', async () => {
  const english = 'We will meet at the library tomorrow.'
  const { calls, fetchImpl } = mockApi({
    'zh-CN|vi': apiResult(sentence), 'zh-CN|en': apiResult(english), 'en|vi': apiResult('Ngày mai gặp ở thư viện.'),
  })
  const translate = sentenceTranslator({ fetchImpl, local: async () => assert.fail('Unexpected model call') })
  assert.deepEqual(await translate(sentence), { text: 'Ngày mai gặp ở thư viện.', source: 'english-pivot' })
  assert.deepEqual(calls, [['zh-CN|vi', sentence], ['zh-CN|en', sentence], ['en|vi', english]])
})

test('uses the local model only when the complete API path fails', async () => {
  const english = 'See you tomorrow.'
  const { calls, fetchImpl } = mockApi({ 'zh-CN|en': apiResult(english), 'en|vi': apiResult(english) })
  const translate = sentenceTranslator({ fetchImpl, local: async text => {
    assert.equal(text, sentence)
    return 'Mai gặp nhé.'
  } })
  assert.deepEqual(await translate(sentence), { text: 'Mai gặp nhé.', source: 'local-model' })
  assert.equal(calls.length, 3)
  assert.equal(await sentenceTranslator({ fetchImpl })(sentence), null)
})
