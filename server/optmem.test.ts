import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import * as opt from './optmem'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'greed-optmem-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

describe('coverLines', () => {
  it('sem resumos prontos, o teto corta o detalhe antigo e mantém o fato mais novo', () => {
    const dir = path.join(root, 'sem-arvore')
    opt.init(dir)
    opt.logAppend(
      dir,
      Array.from({ length: 300 }, (_, i) => ({ date: '2026-12-10', text: `fato ${i}` })),
    )
    const lines = opt.coverLines(dir, 64)
    expect(lines.length).toBe(256)
    expect(lines.at(-1)?.text).toBe('fato 299')
    expect(lines.map((l) => l.lo)).toEqual([...lines.map((l) => l.lo)].sort((a, b) => a - b))
  })

  it('com espaço no teto, a ordem e o conteúdo não mudam', () => {
    const dir = path.join(root, 'pequena')
    opt.init(dir)
    opt.logAppend(
      dir,
      Array.from({ length: 40 }, (_, i) => ({ date: '2026-12-10', text: `fato ${i}` })),
    )
    expect(opt.coverLines(dir, 64).map((l) => l.text)).toEqual(
      Array.from({ length: 40 }, (_, i) => `fato ${i}`),
    )
  })
})
