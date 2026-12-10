import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'greed-insights-'))
const projectDir = path.join(home, '.claude', 'projects', 'proj')
const NOW = Date.UTC(2026, 11, 10, 12, 0, 0)

let buildInsights: typeof import('./insights').buildInsights

beforeAll(async () => {
  vi.stubEnv('HOME', home)
  ;({ buildInsights } = await import('./insights'))
})

beforeEach(() => {
  fs.rmSync(projectDir, { recursive: true, force: true })
  fs.mkdirSync(projectDir, { recursive: true })
})

afterAll(() => {
  vi.unstubAllEnvs()
  fs.rmSync(home, { recursive: true, force: true })
})

function line(id: string | null, output: number): string {
  return JSON.stringify({
    type: 'assistant',
    timestamp: new Date(NOW - 60_000).toISOString(),
    sessionId: 'sessao-1',
    cwd: '/tmp/proj',
    message: {
      ...(id ? { id } : {}),
      model: 'claude-opus-4-8',
      usage: { input_tokens: 10, output_tokens: output, cache_read_input_tokens: 0 },
    },
  })
}

function report(lines: string[]) {
  fs.writeFileSync(path.join(projectDir, 'sessao-1.jsonl'), lines.join('\n') + '\n')
  return buildInsights(new Map(), 24 * 60 * 60 * 1000, NOW)
}

describe('buildInsights', () => {
  it('conta uma vez só as linhas que repetem o mesmo message.id', async () => {
    const r = await report([line('msg_1', 20), line('msg_1', 20), line('msg_2', 5)])
    expect(r.calls).toBe(2)
    expect(r.tokens).toBe(10 + 20 + (10 + 5))
  })

  it('linha sem message.id sempre conta', async () => {
    const r = await report([line(null, 20), line(null, 20)])
    expect(r.calls).toBe(2)
  })
})
