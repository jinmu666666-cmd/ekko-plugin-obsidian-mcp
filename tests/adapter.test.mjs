import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, readFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { apply } from '../server.mjs'
import { allowed, toStudio } from '../lib/adapter.mjs'

const identity = { userId: 1, profile: 'default' }
const run = id => ({ identity: id, signal: new AbortController().signal })
function host(config) {
  const tools = new Map(), disposers = []
  return {
    tools,
    config,
    identity, // Deliberately valid activation identity; missing caller must still fail.
    logger: { error() {}, info() {} },
    lifecycle: { add(fn) { disposers.push(fn); return fn } },
    extensions: { tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) } } },
    async close() { for (const d of disposers.reverse()) await d() },
  }
}
test('deny-by-default including missing identity, other user/Profile and spoofed input', async () => {
  const ctx = host({ allowedUserId: 1, allowedProfile: 'default', vaults: [] })
  await apply(ctx)
  assert.equal(ctx.tools.size, 12)
  for (const id of [undefined, {}, { userId: '1', profile: 'default' }, { userId: 2, profile: 'default' }, { userId: 1, profile: '11111' }]) {
    const result = await ctx.tools.get('obsidian_list_vaults').execute({ identity }, run(id))
    assert.equal(result.error, 'ACCESS_DENIED')
    assert.equal(result.ok, false)
  }
  assert.equal(allowed({}, identity), false)
  assert.equal(allowed({ allowedUserId: 1, allowedProfile: 'default' }, identity), true)
  await ctx.close()
})
test('ToolResult preserves failure and structured output; malformed output rejected', () => {
  const result = toStudio({ content: [{ type: 'text', text: 'bad' }], structuredContent: { code: 'REVISION_CONFLICT' }, isError: true })
  assert.equal(result.ok, false)
  assert.equal(result.data.structuredContent.code, 'REVISION_CONFLICT')
  assert.throws(() => toStudio({ wrong: true }))
})
test('all twelve real upstream tools and safety boundaries in isolated vault', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'ekko-obsidian-test-'))
  await mkdir(path.join(temp, '.obsidian'))
  const ctx = host({ allowedUserId: 1, allowedProfile: 'default', vaults: [{ id: 'test', path: temp }] })
  try {
    await apply(ctx)
    const call = async (name, input = {}, success = true) => {
      const result = await ctx.tools.get('obsidian_' + name).execute(input, run(identity))
      assert.equal(result.ok, success, name + ': ' + result.content)
      return result.data?.structuredContent?.data ?? result.data?.structuredContent ?? result
    }
    await call('list_vaults')
    await call('create_directory', { vault: 'test', path: 'folder' })
    await call('create_note', { vault: 'test', path: 'folder/a.md', content: '# Fixture\nunique-fixture' })
    const read = await call('read_note', { vault: 'test', path: 'folder/a.md' })
    await call('edit_note', { vault: 'test', path: 'folder/a.md', operation: 'append', content: '\nmore', if_match: read.etag })
    await call('edit_note', { vault: 'test', path: 'folder/a.md', operation: 'append', content: '\nshould-not-appear', if_match: read.etag }, false)
    assert.doesNotMatch(await readFile(path.join(temp, 'folder/a.md'), 'utf8'), /should-not-appear/)
    await call('search_vault', { vault: 'test', query: 'unique-fixture' })
    await call('add_tags', { vault: 'test', paths: ['folder/a.md'], tags: ['old'] })
    await call('remove_tags', { vault: 'test', paths: ['folder/a.md'], tags: ['old'] })
    await call('manage_tags', { vault: 'test', paths: ['folder/a.md'], operation: 'add', tags: ['before'] })
    await call('rename_tag', { vault: 'test', old_tag: 'before', new_tag: 'after' })
    await call('move_note', { vault: 'test', source: 'folder/a.md', destination: 'folder/b.md' })
    await call('delete_note', { vault: 'test', path: 'folder/b.md' })
    await call('read_note', { vault: 'test', path: '../outside.md' }, false)
    await call('read_note', { vault: 'test', path: '.obsidian/config.json' }, false)
    await call('read_note', { vault: 'unknown', path: 'a.md' }, false)
    const invalid = await ctx.tools.get('obsidian_create_note').execute({ vault: 'test', path: 'c.md', content: 5 }, run(identity))
    assert.equal(invalid.ok, false)
    const aborted = new AbortController(); aborted.abort()
    await assert.rejects(ctx.tools.get('obsidian_list_vaults').execute({}, { identity, signal: aborted.signal }), { name: 'AbortError' })
  } finally {
    await ctx.close()
    await new Promise(resolve => setTimeout(resolve, 200))
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})
