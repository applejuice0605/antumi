import { execFileSync } from 'node:child_process'
import { readlinkSync, statSync } from 'node:fs'
import { basename } from 'node:path'

export type ProcessImage = { executable: string; inode: string | null }

// The file this process is actually running. After a macOS bundle is renamed, argv and
// process.execPath can still name the original path, which now belongs to a different copy.
export function processImage(pid = process.pid): ProcessImage {
  if (process.platform === 'linux') {
    const executable = readlinkSync(`/proc/${pid}/exe`).replace(/ \(deleted\)$/, '')
    return { executable, inode: inodeOf(`/proc/${pid}/exe`) }
  }
  if (process.platform === 'darwin') {
    const fromLsof = darwinImage(pid)
    if (fromLsof) return fromLsof
  }
  return { executable: process.execPath, inode: inodeOf(process.execPath) }
}

function inodeOf(path: string): string | null {
  try {
    return String(statSync(path).ino)
  } catch {
    return null
  }
}

function darwinImage(pid: number): ProcessImage | null {
  try {
    const out = execFileSync('/usr/sbin/lsof', ['-a', '-p', String(pid), '-d', 'txt', '-Fin'], {
      encoding: 'utf8',
      timeout: 2000,
      stdio: ['ignore', 'pipe', 'ignore']
    })
    const wanted = basename(process.execPath)
    let inode: string | null = null
    let fallback: ProcessImage | null = null
    for (const line of out.split('\n')) {
      if (line.startsWith('i')) inode = line.slice(1) || null
      else if (line.startsWith('n')) {
        const executable = line.slice(1)
        const image = { executable, inode }
        if (!fallback && executable.includes('/MacOS/')) fallback = image
        if (basename(executable) === wanted) return image
      }
    }
    return fallback
  } catch {
    return null
  }
}
