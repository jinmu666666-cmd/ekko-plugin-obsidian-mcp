// Minimal stand-in for the Obsidian Local REST API, used only by tests.
import { createServer } from 'node:http'

export async function startMockVault({ apiKey = 'test-key' } = {}) {
  const files = new Map([
    ['Welcome.md', '# Welcome\n\nHello world.\n'],
    ['Projects/Plan.md', '# Plan\n\n- ship it\n'],
  ])
  const requests = []
  const now = Date.now()

  const noteJson = (path) => {
    const content = files.get(path) ?? ''
    return {
      path,
      content,
      frontmatter: {},
      tags: ['demo'],
      stat: { ctime: now, mtime: now, size: Buffer.byteLength(content) },
    }
  }

  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    const pathname = decodeURIComponent(url.pathname)
    requests.push({ method: req.method, path: pathname, authorization: req.headers.authorization ?? '' })

    const send = (status, body, type = 'application/json') => {
      const payload = typeof body === 'string' ? body : JSON.stringify(body)
      res.writeHead(status, { 'content-type': type, 'content-length': Buffer.byteLength(payload) })
      res.end(payload)
    }

    if (req.headers.authorization !== `Bearer ${apiKey}`) {
      return send(401, { errorCode: 40101, message: 'Unauthorized' })
    }

    if (pathname === '/' && req.method === 'GET') {
      return send(200, {
        status: 'ok',
        service: 'Obsidian Local REST API',
        authenticated: true,
        versions: { obsidian: '1.9.14', self: '5.0.3' },
        manifest: { id: 'obsidian-local-rest-api', name: 'Local REST API', version: '5.0.3' },
      })
    }

    if (pathname === '/tags/' && req.method === 'GET') {
      return send(200, { tags: [{ name: 'demo', count: 2 }] })
    }

    if (pathname.startsWith('/search/simple/') && req.method === 'POST') {
      const query = url.searchParams.get('query') ?? ''
      const hits = [...files.entries()]
        .filter(([, content]) => content.toLowerCase().includes(query.toLowerCase()))
        .map(([filename, content]) => ({
          filename,
          matches: [{ context: content, match: { start: 0, end: Math.min(query.length, content.length) } }],
        }))
      return send(200, hits)
    }

    if (pathname.startsWith('/vault/')) {
      const target = pathname.slice('/vault/'.length)
      const isDir = target === '' || target.endsWith('/')
      if (req.method === 'GET' || req.method === 'HEAD') {
        if (isDir) {
          const prefix = target
          return send(200, { files: [...files.keys()].filter((name) => name.startsWith(prefix)) })
        }
        if (!files.has(target)) return send(404, { errorCode: 40401, message: 'Not found' })
        const accept = String(req.headers.accept || '')
        if (accept.includes('note+json') || accept.includes('application/vnd.olrapi.note+json')) {
          return send(200, noteJson(target))
        }
        return send(200, files.get(target), 'text/markdown')
      }
      let body = ''
      req.on('data', (chunk) => { body += chunk.toString() })
      req.on('end', () => {
        if (req.method === 'PUT') {
          files.set(target, body)
          return send(204, '')
        }
        if (req.method === 'POST') {
          files.set(target, (files.get(target) ?? '') + body)
          return send(204, '')
        }
        if (req.method === 'PATCH') {
          files.set(target, (files.get(target) ?? '') + body)
          return send(204, '')
        }
        if (req.method === 'DELETE') {
          files.delete(target)
          return send(204, '')
        }
        send(405, { errorCode: 40500, message: 'Method not allowed' })
      })
      return
    }

    send(404, { errorCode: 40400, message: `No mock route for ${req.method} ${pathname}` })
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    url: `http://127.0.0.1:${port}`,
    files,
    requests,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

