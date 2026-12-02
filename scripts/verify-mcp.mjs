// Smoke-test the stdio launcher the same way Codex launches it.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { McpStdioClient } from '../lib/mcp-client.mjs'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const client = new McpStdioClient({
  bin: process.execPath,
  args: [path.join(root, 'bin', 'stdio.mjs')],
  cwd: root,
  env: { ...process.env, MCP_TRANSPORT_TYPE: 'stdio' },
  label: 'stdio-launcher',
})

try {
  const init = await client.start()
  const tools = await client.listTools()
  console.log(JSON.stringify({ ok: true, server: init?.serverInfo, toolCount: tools.length, tools: tools.map((t) => t.name) }, null, 2))
  if (process.argv[2] === '--call') {
    const name = process.argv[3]
    const args = JSON.parse(process.argv[4] || '{}')
    const result = await client.callTool(name, args)
    console.log('CALL RESULT:', JSON.stringify(result, null, 2))
  }
} catch (error) {
  console.error('VERIFY FAILED:', error.message)
  process.exitCode = 1
} finally {
  client.dispose()
  setTimeout(() => process.exit(process.exitCode ?? 0), 300)
}
