import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

// obsidian-mcp-server 3.9.0 refuses to start below Node 24.
const MIN_MAJOR = 24
let cached

function majorOf(bin) {
  try {
    const out = execFileSync(bin, ['--version'], {
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    const match = /^v(\d+)\./.exec(out)
    return match ? Number(match[1]) : 0
  } catch {
    return 0
  }
}

export function resolveNode(explicitPath) {
  if (cached) return cached
  const candidates = [explicitPath, process.env.OBSIDIAN_MCP_NODE, process.execPath]
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (dir) candidates.push(path.join(dir, process.platform === 'win32' ? 'node.exe' : 'node'))
  }
  if (process.platform === 'win32') candidates.push('C:\\Program Files\\nodejs\\node.exe')

  const seen = new Set()
  for (const candidate of candidates) {
    if (!candidate || seen.has(candidate) || !existsSync(candidate)) continue
    seen.add(candidate)
    const major = majorOf(candidate)
    if (major >= MIN_MAJOR) {
      cached = { bin: candidate, major }
      return cached
    }
  }
  throw new Error(
    `obsidian-mcp-server requires Node.js >= ${MIN_MAJOR}. Install Node 24+ or set the plugin's nodePath setting (or OBSIDIAN_MCP_NODE) to a Node 24+ binary.`,
  )
}
