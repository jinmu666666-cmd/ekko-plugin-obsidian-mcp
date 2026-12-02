// Transparent stdio launcher for Codex and other MCP clients: runs the upstream
// server under a Node 24+ binary and forwards JSON-RPC both ways.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveNode } from '../lib/node-runtime.mjs'

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const entry = path.join(packageDir, 'node_modules', 'obsidian-mcp-server', 'dist', 'index.js')
const { bin } = resolveNode(process.env.OBSIDIAN_MCP_NODE || undefined)
const child = spawn(bin, [entry], {
  cwd: packageDir,
  env: { ...process.env, MCP_TRANSPORT_TYPE: 'stdio' },
  stdio: ['pipe', 'pipe', 'pipe'],
  windowsHide: true,
})

process.stdin.pipe(child.stdin)
child.stdout.pipe(process.stdout)
child.stderr.pipe(process.stderr)
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0)
})
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal))
}
