import { describe, expect, it } from 'vitest'
import type { ActivityItem, ServerMsg } from '../shared/types'
import { FleetLog } from './fleet'

function tool(over: Partial<ActivityItem> = {}): ActivityItem {
  return {
    id: 't1',
    parentId: null,
    kind: 'tool',
    name: 'Bash',
    detail: 'ls -la',
    status: 'running',
    ts: 1000,
    updatedAt: 1000,
    ...over,
  }
}

function spanOf(log: FleetLog) {
  return log.snapshot().spans.find((s) => s.itemId === 't1')!
}

describe('FleetLog.track', () => {
  it('progresso de uma tool não copia o input pro resultado', () => {
    const log = new FleetLog((_msg: ServerMsg) => {})
    log.track('s1', tool())
    log.track('s1', tool({ elapsedMs: 3000 }))
    expect(spanOf(log).detail).toBe('ls -la')
    expect(spanOf(log).result).toBeNull()
  })

  it('o tool_result vira o resultado e o input continua no detalhe', () => {
    const log = new FleetLog((_msg: ServerMsg) => {})
    log.track('s1', tool())
    log.track('s1', tool({ elapsedMs: 3000 }))
    log.track('s1', tool({ status: 'done', detail: 'total 8' }))
    expect(spanOf(log).detail).toBe('ls -la')
    expect(spanOf(log).result).toBe('total 8')
  })

  it('um progresso depois do resultado não apaga o resultado', () => {
    const log = new FleetLog((_msg: ServerMsg) => {})
    log.track('s1', tool())
    log.track('s1', tool({ status: 'done', detail: 'total 8' }))
    log.track('s1', tool({ status: 'done', detail: 'total 8', elapsedMs: 9000 }))
    expect(spanOf(log).result).toBe('total 8')
  })
})
