import { statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { processImage } from './process-image'

describe('processImage', () => {
  it('names this process and its inode', () => {
    const image = processImage()
    expect(image.executable.length).toBeGreaterThan(0)
    expect(image.inode).toBe(String(statSync(image.executable).ino))
  })
})
