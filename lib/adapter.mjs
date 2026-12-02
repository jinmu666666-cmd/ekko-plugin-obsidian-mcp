import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { McpStdioClient } from './mcp-client.mjs'
import { resolveNode } from './node-runtime.mjs'

const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const upstreamEntry = path.join(packageDir, 'node_modules', 'obsidian-mcp-server', 'dist', 'index.js')
const FALLBACK_TOOL = 'obsidian_mcp_status'

function normalizeConfig(raw) {
  const config = raw && typeof raw === 'object' ? raw : {}
  const text = (value, fallback = '') => (typeof value === 'string' ? value.trim() : fallback)
  return {
    apiKey: text(config.apiKey),
    baseUrl: text(config.baseUrl, 'http://127.0.0.1:27123') || 'http://127.0.0.1:27123',
    verifySsl: config.verifySsl === true,
    readOnly: config.readOnly === true,
    readPaths: text(config.readPaths),
    writePaths: text(config.writePaths),
    denyPaths: text(config.denyPaths),
    enableCommands: config.enableCommands === true,
    nodePath: text(config.nodePath),
  }
}

export function createAdapter(ctx) {
  const config = normalizeConfig(ctx?.config)
  const log = (level, message) => {
    const logger = ctx?.logger
    if (logger && typeof logger[level] === 'function') logger[level](message)
    else console[level === 'error' ? 'error' : 'log'](`[obsidian-mcp] ${message}`)
  }

  let client = null
  let starting = null
  let disposed = false
  let toolCount = 0
  let lastError = ''
  let node = null

  const buildEnv = () => {
    const env = { ...process.env, MCP_TRANSPORT_TYPE: 'stdio', MCP_LOG_LEVEL: 'error', NODE_ENV: 'production' }
    env.OBSIDIAN_API_KEY = config.apiKey
    env.OBSIDIAN_BASE_URL = config.baseUrl
    env.OBSIDIAN_VERIFY_SSL = String(config.verifySsl)
    env.OBSIDIAN_READ_ONLY = String(config.readOnly)
    env.OBSIDIAN_ENABLE_COMMANDS = String(config.enableCommands)
    if (config.readPaths) env.OBSIDIAN_READ_PATHS = config.readPaths
    if (config.writePaths) env.OBSIDIAN_WRITE_PATHS = config.writePaths
    if (config.denyPaths) env.OBSIDIAN_DENY_PATHS = config.denyPaths
    return env
  }

  const connect = async () => {
    if (disposed) throw new Error('Plugin is unloading.')
    if (client) return client
    if (!existsSync(upstreamEntry)) {
      throw new Error(`Upstream server is missing at ${upstreamEntry}. Reinstall the plugin so npm installs its dependencies.`)
    }
    node = resolveNode(config.nodePath || undefined)
    const next = new McpStdioClient({
      bin: node.bin,
      args: [upstreamEntry],
      env: buildEnv(),
      cwd: packageDir,
      label: 'obsidian-mcp-server',
    })
    await next.start()
    client = next
    lastError = ''
    return client
  }

  const status = () => ({
    ok: Boolean(client),
    upstream: 'cyanheads/obsidian-mcp-server 3.9.0',
    node: node?.bin ?? null,
    nodeMajor: node?.major ?? null,
    connected: Boolean(client),
    toolCount,
    baseUrl: config.baseUrl,
    readOnly: config.readOnly,
    commandTools: config.enableCommands,
    apiKeyConfigured: Boolean(config.apiKey),
    lastError: lastError || null,
  })

  const registerFallback = () => {
    if (!ctx?.extensions?.tools) return
    const registration = ctx.extensions.tools.register({
      name: FALLBACK_TOOL,
      description: 'Report why the Obsidian MCP tools are unavailable (Node runtime, upstream server, API key, connection) and what to fix.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      readOnly: true,
      execute: async () => ({ content: [{ type: 'text', text: JSON.stringify(status(), null, 2) }] }),
    })
    if (ctx.lifecycle?.add) ctx.lifecycle.add(registration)
  }

  const init = async () => {
    if (!ctx?.extensions?.tools) {
      log('error', 'The "tools" plugin permission is missing; no Obsidian tools were registered.')
      return
    }
    if (!config.apiKey) {
      lastError = 'Obsidian API key is not configured. Install and enable the Obsidian Local REST API plugin, then paste its API key in this plugin\'s settings.'
      log('error', lastError)
      registerFallback()
      return
    }
    try {
      const active = await connect()
      const tools = await active.listTools()
      for (const tool of tools) {
        const registration = ctx.extensions.tools.register({
          name: tool.name,
          description: tool.description || tool.title || tool.name,
          inputSchema: tool.inputSchema ?? { type: 'object', properties: {} },
          readOnly: tool.annotations?.readOnlyHint === true,
          execute: async (input, run) => {
            if (!client) await connect()
            return client.callTool(tool.name, input ?? {}, run?.signal)
          },
        })
        if (ctx.lifecycle?.add) ctx.lifecycle.add(registration)
      }
      toolCount = tools.length
      log('info', `Registered ${toolCount} Obsidian tools via ${node.bin}.`)
    } catch (error) {
      lastError = error?.message || String(error)
      client = null
      log('error', `Obsidian MCP tools are unavailable: ${lastError}`)
      registerFallback()
    }
  }

  return {
    init,
    status,
    dispose() {
      disposed = true
      client?.dispose()
      client = null
    },
  }
}
