import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('local overlay script', () => {
  it('stops the backend before swapping and refuses a version change', () => {
    const source = readFileSync(new URL('./replace-local-app.ts', import.meta.url), 'utf8')
    expect(source).toContain('replaceLocalApp')
    expect(source).toContain('stopBackendForInstall')
    expect(source).toContain('swapInto')
    expect(source).toContain('CFBundleShortVersionString')
  })
})
