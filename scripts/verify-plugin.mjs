// End-to-end check: register the plugin tools against a mock Local REST API.
import assert from 'node:assert/strict'
import { startMockVault } from './mock-obsidian.mjs'
import { createAdapter } from '../lib/adapter.mjs'

const mock = await startMockVault()
const registered = new Map()
const ctx = {
  config: { apiKey: 'test-key', baseUrl: mock.url, verifySsl: false, readOnly: false },
  extensions: { tools: { register: (spec) => { registered.set(spec.name, spec); return { dispose() {} } } } },
  lifecycle: { add() {} },
  logger: { info: () => {}, error: (m) => console.error(m) },
}

const adapter = createAdapter(ctx)
await adapter.init()
try {
  assert.ok(registered.has('obsidian_get_note'), 'obsidian_get_note was not registered')
  assert.ok(registered.size >= 10, `only ${registered.size} tools registered`)
  const call = (name, args) => registered.get(name).execute(args, { signal: new AbortController().signal })
  const text = (result) => (result?.content ?? []).filter((p) => p.type === 'text').map((p) => p.text).join('\n')

  const listing = await call('obsidian_list_notes', { depth: 2 })
  assert.match(text(listing), /Welcome\.md/, 'list_notes did not see the mock vault')

  const read = await call('obsidian_get_note', { format: 'content', target: { type: 'path', path: 'Welcome.md' } })
  assert.match(text(read), /Hello world/, 'get_note did not read the mock note')

  const write = await call('obsidian_write_note', {
    target: { type: 'path', path: 'Agent/Note.md' },
    content: '# Agent note\n\nwritten by the Ekko adapter test\n',
  })
  assert.equal(write?.isError ?? false, false, `write_note failed: ${text(write)}`)
  assert.match(mock.files.get('Agent/Note.md') ?? '', /Ekko adapter test/, 'write_note did not reach the vault API')

  const tags = await call('obsidian_list_tags', {})
  assert.match(text(tags), /demo/, 'list_tags did not read mock tags')

  const authed = mock.requests.filter((r) => r.authorization === 'Bearer test-key').length
  assert.ok(authed >= 4, 'the API key was not forwarded to the REST API')

  console.log(JSON.stringify({
    ok: true,
    registeredTools: [...registered.keys()],
    mockRequests: mock.requests.map((r) => `${r.method} ${r.path}`),
    noteWritten: mock.files.get('Agent/Note.md').trim(),
  }, null, 2))
} catch (error) {
  console.error('VERIFY-PLUGIN FAILED:', error.message)
  process.exitCode = 1
} finally {
  adapter.dispose()
  await mock.close()
}
