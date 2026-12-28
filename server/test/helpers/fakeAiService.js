import { createServer } from 'node:http'

// Topic words give fake embeddings a meaningful direction without calling a real model.
const TOPICS = ['cyber', 'network', 'broadband', 'health', 'school', 'kitchen', 'research', 'road']

export function fakeEmbedding(text) {
  const lower = text.toLowerCase()
  return [1, ...TOPICS.map((topic) => lower.split(topic).length - 1)]
}

/**
 * Starts a stand-in for the Python AI service. Each route handler receives the parsed body and
 * returns the "data" payload; set `fail` to answer the next call with an error instead.
 */
export async function startFakeAiService(handlers = {}) {
  const service = { calls: [], fail: null, handlers }

  const server = createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', async () => {
      const body = raw ? JSON.parse(raw) : null
      service.calls.push({ method: req.method, path: req.url, headers: req.headers, body })
      res.setHeader('Content-Type', 'application/json')

      if (service.fail) {
        const { status, code } = service.fail
        service.fail = null
        res.statusCode = status
        return res.end(JSON.stringify({ error: { code, message: 'Simulated failure' } }))
      }
      const route = Object.keys(service.handlers).find((suffix) => req.url.endsWith(suffix))
      if (!route) {
        res.statusCode = 404
        return res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }))
      }
      res.end(JSON.stringify({ data: await service.handlers[route](body) }))
    })
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  service.url = `http://127.0.0.1:${server.address().port}`
  service.close = () => new Promise((resolve) => server.close(resolve))
  service.callsTo = (suffix) => service.calls.filter((call) => call.path.endsWith(suffix))
  return service
}

export const embeddingsHandler = (body) => ({
  vectors: body.texts.map(fakeEmbedding),
  model: 'fake-embedding',
  dimensions: TOPICS.length + 1,
  usage: [{ model: 'fake-embedding', inputTokens: 0, outputTokens: 0, calls: 1 }],
})
