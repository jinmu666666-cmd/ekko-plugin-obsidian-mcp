import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

// StevenStavrakis/obsidian-mcp 2.0.1 requires Node 22+.
const MIN_MAJOR = 22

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
      return { bin: candidate, major }
    }
  }
  throw new Error(
    `obsidian-mcp requires Node.js >= ${MIN_MAJOR}. Configure a Node 22+ binary.`,
  )
}
