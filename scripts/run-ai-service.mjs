import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const serviceDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'ai-service')
const python =
  process.platform === 'win32'
    ? join(serviceDir, '.venv', 'Scripts', 'python.exe')
    : join(serviceDir, '.venv', 'bin', 'python')

if (!existsSync(python)) {
  console.error('Python virtual environment not found. See "Setup" in README.md.')
  process.exit(1)
}

const port = process.env.AI_SERVICE_PORT ?? '8000'
const args = ['-m', 'uvicorn', 'app.main:app', '--port', port]
if (!process.argv.includes('--no-reload')) args.push('--reload')

const child = spawn(python, args, { cwd: serviceDir, stdio: 'inherit' })
child.on('exit', (code) => process.exit(code ?? 0))

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal))
}
