import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { defaultPython, server } from '../src/worker.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const [action = 'demo', ...args] = process.argv.slice(2)

function run(executable, argv, cwd = process.cwd()) {
  const result = spawnSync(executable, argv, { cwd, windowsHide: true, stdio: 'inherit' })
  if (result.error) console.error(result.error.message)
  if (result.status !== 0) process.exit(result.status ?? 1)
}

if (action === 'test') {
  run(defaultPython, ['-IB', '-X', 'utf8', '-m', 'unittest', 'discover', '-s', 'tests', '-v'], root)
  run(process.execPath, ['--test', 'tests/adapter.test.js', 'tests/memory.test.js', 'tests/studio.test.js', 'tests/controls.test.js', 'tests/digest.test.js'], root)
} else if (['demo', 'demo-store', 'init', 'inspect'].includes(action)) {
  run(defaultPython, ['-IB', '-X', 'utf8', server, action, ...args])
} else {
  console.error('Usage: node scripts/cli.js demo | test | init PATH | demo-store PATH | inspect PATH')
  process.exitCode = 2
}
