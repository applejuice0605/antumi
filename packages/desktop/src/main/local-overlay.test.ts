import { describe, expect, it, vi } from 'vitest'
import type { BackendStop } from '@antumi/protocol/node'
import { isGuiCommand, replaceLocalApp, type LocalOverlay } from './local-overlay'

function overlay(result: BackendStop, versions = { installed: '0.23.2', incoming: '0.23.2' }): LocalOverlay {
  return {
    guiRunning: vi.fn(async () => false),
    versions: vi.fn(async () => versions),
    stop: vi.fn(async () => result),
    swap: vi.fn(async () => {})
  }
}

const exe = '/Applications/Antumi.app/Contents/MacOS/Antumi'

describe('local overlay process check', () => {
  it('treats the window as running, and the leftover daemon as backend', () => {
    expect(isGuiCommand(exe, exe)).toBe(true)
    expect(isGuiCommand(`${exe} /Applications/Antumi.app/Contents/Resources/backend/daemon.mjs`, exe)).toBe(false)
    expect(isGuiCommand(`${exe} /Applications/Antumi.app/Contents/Resources/backend/core.mjs`, exe)).toBe(false)
    expect(isGuiCommand('/Applications/Antumi.codex-backup.app/Contents/MacOS/Antumi', exe)).toBe(false)
  })
})

describe('local overlay', () => {
  it('stops the backend before swapping, and keeps the same version', async () => {
    const service = overlay({ stopped: true })
    let finish: (() => void) | undefined
    service.stop = vi.fn(() => new Promise<BackendStop>((resolve) => { finish = () => resolve({ stopped: true }) }))
    const replacing = replaceLocalApp(service)
    await vi.waitFor(() => expect(service.stop).toHaveBeenCalled())
    expect(service.swap).not.toHaveBeenCalled()
    finish?.()
    await replacing
    expect(service.stop).toHaveBeenCalledWith(undefined)
    expect(service.swap).toHaveBeenCalledOnce()
  })

  it('refuses to swap while the window is still running', async () => {
    const service = overlay({ stopped: true })
    service.guiRunning = vi.fn(async () => true)
    await expect(replaceLocalApp(service)).rejects.toThrow('gui-running')
    expect(service.stop).not.toHaveBeenCalled()
    expect(service.swap).not.toHaveBeenCalled()
  })

  it('refuses a version change: a local overlay keeps the installed version', async () => {
    const service = overlay({ stopped: true }, { installed: '0.23.2', incoming: '0.22.4' })
    await expect(replaceLocalApp(service)).rejects.toThrow('version-mismatch')
    expect(service.stop).not.toHaveBeenCalled()
    expect(service.swap).not.toHaveBeenCalled()
  })

  it.each([{ blockers: [] }, { blockers: [{ sessionId: 'agent', agent: 'cursor' as const }] }])('keeps the installed app when sessions block retirement: $blockers', async ({ blockers }) => {
    const service = overlay({ stopped: false, blockers })
    const error = await replaceLocalApp(service).catch((error: unknown) => error)
    expect(error).toMatchObject({ message: 'agents-running', blockers })
    expect(service.swap).not.toHaveBeenCalled()
  })

  it.each(['daemon', 'core'] as const)('does not swap when %s exit is unproven', async (process) => {
    const service = overlay({ stopped: false, blockers: null, process })
    await expect(replaceLocalApp(service)).rejects.toThrow(`${process}-unresponsive`)
    expect(service.swap).not.toHaveBeenCalled()
  })

  it('passes a confirmed session list through to the stop', async () => {
    const service = overlay({ stopped: true })
    await replaceLocalApp(service, ['s1'])
    expect(service.stop).toHaveBeenCalledWith(['s1'])
  })
})
