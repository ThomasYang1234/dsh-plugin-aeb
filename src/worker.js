import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

export const server = fileURLToPath(new URL('../bridge/server.py', import.meta.url))
export const defaultPython = process.env.AEB_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')

/** One sequential channel per turn. No shell interpolation or disk transcript. */
export class Worker {
  constructor(config) {
    this.config = config
    const env = { ...process.env }
    if (config.learning !== 'deepseek') delete env.DEEPSEEK_API_KEY
    this.child = spawn(config.python, ['-IBu', '-X', 'utf8', server, 'serve'], {
      env, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'],
    })
    this.lines = createInterface({ input: this.child.stdout })
    this.lines.on('line', line => {
      try {
        const response = JSON.parse(line)
        if (!response.ok) this.close(new Error(response.error || 'invalid response'))
        else this.pending?.resolve(response.ok)
      } catch {
        this.close(new Error('invalid AEB bridge JSON'))
      }
    })
    this.child.stdin.on('error', () => this.close(new Error('bridge pipe closed')))
    this.child.on('error', () => this.close(new Error('cannot start configured Python')))
    this.child.on('close', () => this.close(new Error('bridge exited, check Python and requirements.txt')))
  }

  async call(op, fields, signal) {
    if (this.closed || this.pending) throw new Error('AEB channel unavailable')
    signal?.throwIfAborted()
    const timeout = op === 'finish' ? this.config.finishTimeoutMs : this.config.timeoutMs
    const cancel = () => this.close(new Error('AEB request cancelled'))
    const timer = setTimeout(() => this.close(new Error('AEB ' + op + ' timeout')), timeout)
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      return await new Promise((resolve, reject) => {
        this.pending = { resolve, reject }
        this.child.stdin.write(JSON.stringify({ op, ...fields }) + '\n')
      })
    } finally {
      this.pending = undefined
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
    }
  }

  close(error = new Error('AEB turn closed')) {
    if (this.closed) return
    this.closed = true
    this.pending?.reject(error)
    this.lines.close()
    this.child.stdin.destroy()
    if (this.child.exitCode == null && !this.child.killed) this.child.kill()
  }
}
