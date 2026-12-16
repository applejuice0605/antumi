import type { BackendStop } from '@antumi/protocol/node'

export function isGuiCommand(command: string, exe: string): boolean {
  if (command === exe) return true
  if (!command.startsWith(`${exe} `)) return false
  return !command.slice(exe.length + 1).includes('.mjs')
}

export type LocalOverlay = {
  guiRunning: () => Promise<boolean>
  versions: () => Promise<{ installed: string | null; incoming: string }>
  stop: (confirmed?: readonly string[]) => Promise<BackendStop>
  swap: () => Promise<void>
}

// Overlaying a local build keeps the leftover daemon's path identical unless the old processes
// leave first: macOS then still attributes App Data prompts to whatever bundle that process was
// launched from. The GUI must already be gone; this never kills it.
export async function replaceLocalApp(overlay: LocalOverlay, confirmed?: readonly string[]): Promise<void> {
  if (await overlay.guiRunning()) throw new Error('gui-running')
  const { installed, incoming } = await overlay.versions()
  if (installed !== null && installed !== incoming) throw new Error('version-mismatch')
  const stopped = await overlay.stop(confirmed)
  if (!stopped.stopped) {
    if (stopped.blockers) throw Object.assign(new Error('agents-running'), { blockers: stopped.blockers })
    throw new Error(stopped.process === 'core' ? 'core-unresponsive' : 'daemon-unresponsive')
  }
  await overlay.swap()
}
