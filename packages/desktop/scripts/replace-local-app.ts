// Overlay a local Antumi.app onto an installed copy without leaving a leftover daemon of the old
// bundle. Quit the window first. Same version number as the installed app, as a local overlay must.
//
//   pnpm exec tsx packages/desktop/scripts/replace-local-app.ts <new.app> [--dest /Applications/Antumi.app] [--session <id> ...]

import { execFile } from 'node:child_process'
import { access, constants, rm } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { stopBackendForInstall } from '@antumi/protocol/node'
import { BUNDLE_ID, stagedPath, swapBlocked, swapInto } from '../src/main/app-bundle-swap'
import { isGuiCommand, replaceLocalApp } from '../src/main/local-overlay'

const run = promisify(execFile)

function usage(): never {
  console.error('usage: replace-local-app.ts <new.app> [--dest /Applications/Antumi.app] [--session <id> ...]')
  process.exit(2)
}

async function plistValue(app: string, key: string): Promise<string> {
  const { stdout } = await run('/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', join(app, 'Contents', 'Info.plist')])
  return stdout.trim()
}

async function processes(): Promise<{ pid: number; command: string }[]> {
  const { stdout } = await run('/bin/ps', ['-ax', '-o', 'pid=,command='])
  return stdout.split('\n').flatMap((line) => {
    const match = /^\s*(\d+)\s+(.*)$/.exec(line)
    return match ? [{ pid: Number(match[1]), command: match[2] ?? '' }] : []
  })
}

async function guiRunning(dest: string): Promise<boolean> {
  const exe = join(dest, 'Contents', 'MacOS', basename(dest, '.app'))
  return (await processes()).some(({ command }) => isGuiCommand(command, exe))
}

async function main(argv: string[]): Promise<void> {
  const args = [...argv]
  let dest = '/Applications/Antumi.app'
  const confirmed: string[] = []
  const positional: string[] = []
  while (args.length) {
    const arg = args.shift()!
    if (arg === '--dest') dest = resolve(args.shift() ?? usage())
    else if (arg === '--session') confirmed.push(args.shift() ?? usage())
    else if (arg.startsWith('-')) usage()
    else positional.push(arg)
  }
  const incoming = resolve(positional[0] ?? usage())
  if (positional.length !== 1 || !incoming.endsWith('.app')) usage()
  await access(incoming, constants.R_OK)
  dest = resolve(dest)
  if ((await plistValue(incoming, 'CFBundleIdentifier')) !== BUNDLE_ID) throw new Error('wrong-app')
  const incomingVersion = await plistValue(incoming, 'CFBundleShortVersionString')
  let installed: string | null = null
  const destPresent = await access(dest, constants.R_OK).then(() => true, () => false)
  if (destPresent) {
    const blocked = await swapBlocked(dest)
    if (blocked) throw new Error(blocked)
    if ((await plistValue(dest, 'CFBundleIdentifier')) !== BUNDLE_ID) throw new Error('dest-wrong-app')
    installed = await plistValue(dest, 'CFBundleShortVersionString')
  }
  const staged = stagedPath(dest)
  await rm(staged, { recursive: true, force: true })
  await run('/usr/bin/ditto', [incoming, staged])
  await run('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', staged]).catch(() => {})
  await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', staged])
  await replaceLocalApp({
    guiRunning: () => guiRunning(dest),
    versions: async () => ({ installed, incoming: incomingVersion }),
    stop: (ids) => stopBackendForInstall(installed ?? incomingVersion, undefined, ids),
    swap: async () => {
      const present = await access(dest, constants.R_OK).then(() => true, () => false)
      if (present) await swapInto(dest, staged)
      else await run('/bin/mv', [staged, dest])
    }
  }, confirmed.length ? confirmed : undefined)
  console.log(`replaced ${dest} with ${incoming} (${incomingVersion}). Open ${dest} again.`)
}

main(process.argv.slice(2)).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  const blockers = error instanceof Error && 'blockers' in error ? JSON.stringify(error.blockers) : ''
  console.error(blockers ? `${message} ${blockers}` : message)
  process.exit(1)
})
