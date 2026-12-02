import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { McpStdioClient } from '../lib/mcp-client.mjs'
const root = fileURLToPath(new URL('../', import.meta.url))
const temp = await mkdtemp(path.join(os.tmpdir(), 'ekko-obsidian-build-'))
let client
const compatible = (schema, label) => {
  if (typeof schema.type !== 'string') throw new Error(`Unsupported union schema: ${label}`)
  const result = { type: schema.type, description: schema.description || label }
  for (const k of ['enum', 'minimum', 'maximum', 'minLength', 'maxLength', 'maxItems']) if (schema[k] !== undefined) result[k] = schema[k]
  if (schema.type === 'object') {
    result.properties = Object.fromEntries(Object.entries(schema.properties || {}).map(([k, v]) => [k, compatible(v, k)]))
    result.required = schema.required || []
    result.additionalProperties = schema.additionalProperties !== false
  }
  if (schema.type === 'array') result.items = compatible(schema.items, label + ' item')
  return result
}
try {
  await mkdir(path.join(temp, '.obsidian'))
  client = new McpStdioClient({ bin: process.execPath, args: [createRequire(import.meta.url).resolve('obsidian-mcp'), 'serve', '--vault', `test=${temp}`], env: process.env })
  await client.start()
  const tools = await client.listTools()
  if (tools.length !== 12) throw new Error('Expected all 12 upstream tools')
  const models = {
    result: { type: 'object', description: 'Studio ToolResult preserving upstream MCP content and structuredContent.', properties: {
      ok: { type: 'boolean', description: 'False for upstream errors and access denial.' },
      content: { type: 'string', description: 'Joined upstream text or local safe diagnostic.' },
      data: { type: 'object', description: 'Original upstream MCP result; validated by upstream strict output schemas.', properties: {}, required: [], additionalProperties: true },
      error: { type: 'string', description: 'Failure reason; omitted on success.' },
    }, required: ['ok', 'content'], additionalProperties: false },
  }
  const definitions = {}
  for (const tool of tools) {
    models[tool.name] = compatible(tool.inputSchema, tool.description)
    definitions[tool.name] = { description: tool.description, input: tool.name, output: 'result' }
  }
  await mkdir(path.join(root, 'contracts'), { recursive: true })
  await writeFile(path.join(root, 'contracts/upstream-tools.json'), JSON.stringify(tools, null, 2) + '\n')
  await writeFile(path.join(root, 'contracts/plugin.json'), JSON.stringify({ schemaVersion: 1, description: 'Identity-gated Obsidian MCP bridge based on StevenStavrakis/obsidian-mcp 2.0.1.', models, tools: definitions, rpc: {}, commands: {}, actions: {}, events: {}, storage: {}, checkpoints: {} }, null, 2) + '\n')
  for (const file of ['server.mjs', 'lib/adapter.mjs', 'lib/mcp-client.mjs', 'lib/node-runtime.mjs']) execFileSync(process.execPath, ['--check', path.join(root, file)])
  console.log('BUILD PASS: 12 upstream tools, Studio contracts generated, JavaScript syntax checked; Node ' + process.version)
} finally {
  client?.dispose()
  // Only this newly created temporary fixture is removed, never a configured vault.
  await new Promise(resolve => setTimeout(resolve, 200))
  await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
