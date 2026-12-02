import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { McpStdioClient } from './mcp-client.mjs'
import { resolveNode } from './node-runtime.mjs'
import { assertContracts, validateModel } from '../sdk/harness/contracts.mjs'

const contract = assertContracts(JSON.parse(readFileSync(new URL('../contracts/plugin.json', import.meta.url), 'utf8')))
const tools = JSON.parse(readFileSync(new URL('../contracts/upstream-tools.json', import.meta.url), 'utf8'))
const entry = createRequire(import.meta.url).resolve('obsidian-mcp')

export function allowed(config, identity) {
  return Number.isSafeInteger(config.allowedUserId) && config.allowedUserId > 0
    && typeof config.allowedProfile === 'string' && config.allowedProfile.length > 0
    && Number.isSafeInteger(identity?.userId) && identity.userId === config.allowedUserId
    && typeof identity?.profile === 'string' && identity.profile === config.allowedProfile
}

export function toStudio(result) {
  if (!result || !Array.isArray(result.content)) throw new Error('Invalid upstream MCP result')
  const content = result.content.map(item => item.type === 'text' ? item.text : JSON.stringify(item)).join('\n')
  return validateModel(contract, 'result', {
    ok: result.isError !== true, content, data: result,
    ...(result.isError === true ? { error: content || 'Upstream tool failed' } : {}),
  })
}

export function createAdapter(ctx) {
  // Never read ctx.identity: it is the activation identity, not the tool caller.
  const config = structuredClone(ctx.config ?? {})
  let client, starting, disposed = false
  const dispose = () => { disposed = true; client?.dispose(); client = undefined }
  ctx.lifecycle.add(dispose)
  const connect = async () => {
    if (disposed) throw new Error('Plugin unloaded')
    if (client) return client
    if (starting) return starting
    starting = (async () => {
      if (!Array.isArray(config.vaults) || config.vaults.length < 1 || config.vaults.length > 10) throw new Error('Configure 1-10 explicit vaults')
      const args = [entry, 'serve']
      for (const vault of config.vaults) {
        if (!/^[a-z][a-z0-9_-]*$/.test(vault.id) || typeof vault.path !== 'string' || !path.isAbsolute(vault.path)) throw new Error('Invalid vault configuration')
        args.push('--vault', `${vault.id}=${vault.path}`)
      }
      const node = resolveNode(config.nodePath)
      // Do not forward unrelated API keys or Studio authentication to the child.
      const env = Object.fromEntries(['PATH', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'HOME', 'USERPROFILE'].filter(k => process.env[k]).map(k => [k, process.env[k]]))
      const next = new McpStdioClient({ bin: node.bin, args, env, label: 'obsidian-mcp@2.0.1' })
      client = next
      try {
        await next.start()
        if (disposed) throw new Error('Plugin unloaded')
        return next
      } catch (error) { next.dispose(); if (client === next) client = undefined; throw error }
    })().finally(() => { starting = undefined })
    return starting
  }
  return {
    init() {
      for (const tool of tools) {
        const definition = contract.tools[tool.name]
        ctx.lifecycle.add(ctx.extensions.tools.register({
          name: tool.name, description: tool.description,
          inputSchema: contract.models[definition.input],
          readOnly: tool.annotations?.readOnlyHint === true,
          execute: async (input, run) => {
            if (!allowed(config, run?.identity)) return validateModel(contract, 'result', {
              ok: false, content: 'ACCESS_DENIED: caller identity is missing or outside the configured account/Profile.',
              error: 'ACCESS_DENIED',
            })
            try {
              run.signal?.throwIfAborted()
              validateModel(contract, definition.input, input)
              const active = await connect()
              run.signal?.throwIfAborted()
              return toStudio(await active.callTool(tool.name, input, run.signal))
            } catch (error) {
              if (error.name === 'AbortError') throw error
              ctx.logger.error(`Obsidian tool failed: ${error.message}`)
              return validateModel(contract, 'result', { ok: false, content: 'Obsidian tool failed; inspect local plugin logs.', error: 'OBSIDIAN_TOOL_FAILED' })
            }
          },
        }))
      }
    },
    dispose,
  }
}
