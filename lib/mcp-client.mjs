import { spawn } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'

const PROTOCOL_VERSION = '2025-06-18'

export class McpStdioClient {
  #child
  #decoder = new StringDecoder('utf8')
  #buffer = ''
  #pending = new Map()
  #nextId = 0
  #stderr = ''
  #closed = false
  serverInfo = null

  constructor({ bin, args, env, cwd, label = 'obsidian-mcp' }) {
    this.label = label
    this.#child = spawn(bin, args, {
      cwd,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })
    this.#child.stdout.on('data', (chunk) => this.#onData(chunk))
    this.#child.stderr.on('data', (chunk) => {
      this.#stderr = (this.#stderr + chunk.toString()).slice(-8000)
    })
    this.#child.stdin.on('error', () => {})
    this.#child.on('error', error => {
      this.#closed = true
      for (const { reject } of this.#pending.values()) reject(error)
      this.#pending.clear()
    })
    this.#child.on('exit', () => {
      this.#closed = true
      for (const { reject } of this.#pending.values()) {
        reject(new Error(`${this.label} exited. ${this.stderrTail()}`.trim()))
      }
      this.#pending.clear()
    })
  }

  get pid() {
    return this.#child.pid
  }

  stderrTail() {
    return this.#stderr.trim().split('\n').slice(-6).join('\n')
  }

  async start(timeoutMs = 45000) {
    const result = await this.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'ekko-studio-obsidian-mcp', version: '0.2.0' },
    }, timeoutMs)
    this.serverInfo = result?.serverInfo ?? null
    this.#write({ jsonrpc: '2.0', method: 'notifications/initialized' })
    return result
  }

  async listTools() {
    const tools = []
    let cursor
    for (let page = 0; page < 20; page += 1) {
      const result = await this.request('tools/list', cursor ? { cursor } : {}, 45000)
      tools.push(...(result?.tools ?? []))
      cursor = result?.nextCursor
      if (!cursor) break
    }
    return tools
  }

  callTool(name, args, signal) {
    return this.request('tools/call', { name, arguments: args ?? {} }, 120000, signal)
  }

  request(method, params, timeoutMs = 45000, signal) {
    if (this.#closed) {
      return Promise.reject(new Error(`${this.label} is not running. ${this.stderrTail()}`.trim()))
    }
    const id = ++this.#nextId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id)
        signal?.removeEventListener('abort', onAbort)
        reject(new Error(`${this.label} did not answer ${method} within ${timeoutMs} ms. ${this.stderrTail()}`.trim()))
      }, timeoutMs)
      const onAbort = () => {
        this.#pending.delete(id)
        clearTimeout(timer)
        this.#write({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: id, reason: 'cancelled' } })
        reject(Object.assign(new Error('cancelled'), { name: 'AbortError' }))
      }
      if (signal) {
        if (signal.aborted) return onAbort()
        signal.addEventListener('abort', onAbort, { once: true })
      }
      this.#pending.set(id, {
        resolve: (value) => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); resolve(value) },
        reject: (error) => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); reject(error) },
      })
      this.#write({ jsonrpc: '2.0', id, method, params })
    })
  }

  dispose() {
    this.#closed = true
    for (const { reject } of this.#pending.values()) reject(new Error('MCP client disposed'))
    this.#pending.clear()
    this.#child.kill()
  }

  #onData(chunk) {
    this.#buffer += this.#decoder.write(chunk)
    let index
    while ((index = this.#buffer.indexOf('\n')) >= 0) {
      const line = this.#buffer.slice(0, index).trim()
      this.#buffer = this.#buffer.slice(index + 1)
      if (line) this.#onLine(line)
    }
  }

  #onLine(line) {
    let message
    try {
      message = JSON.parse(line)
    } catch {
      return
    }
    if (message.id !== undefined && message.method) {
      // Server-to-client request (elicitation/sampling): decline rather than hang.
      if (String(message.method).includes('elicitation')) {
        this.#write({ jsonrpc: '2.0', id: message.id, result: { action: 'decline' } })
      } else {
        this.#write({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `Unsupported client method: ${message.method}` } })
      }
      return
    }
    if (message.id === undefined) return
    const pending = this.#pending.get(message.id)
    if (!pending) return
    this.#pending.delete(message.id)
    if (message.error) {
      pending.reject(new Error(`${this.label}: ${message.error.message || JSON.stringify(message.error)}`))
    } else {
      pending.resolve(message.result)
    }
  }

  #write(message) {
    if (!this.#child.stdin.writable) return
    this.#child.stdin.write(`${JSON.stringify(message)}\n`)
  }
}
