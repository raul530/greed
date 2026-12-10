import { describe, expect, it } from 'vitest'
import type { FleetSpan, SessionMeta } from '../../../../shared/types'
import { buildFleet, shortTokens } from './useFleet'

const NOW = 1_000_000

const session = { id: 's1', projectName: 'greed', title: 'chat' } as SessionMeta

function span(itemId: string, parentId: string | null, startedAt: number): FleetSpan {
  return {
    key: `s1:${itemId}`,
    runId: 'r1',
    sessionId: 's1',
    itemId,
    parentId,
    kind: 'tool',
    name: 'Read',
    detail: '',
    result: null,
    target: null,
    tool: null,
    status: 'done',
    startedAt,
    endedAt: startedAt + 10,
    tokens: 0,
    toolUses: 0,
  }
}

describe('buildFleet', () => {
  const spans = [
    span('a', null, NOW - 500),
    span('b', 'a', NOW - 400),
    span('c', 'a', NOW - 300),
    span('d', 'b', NOW - 200),
  ]
  const byKey = Object.fromEntries(spans.map((s) => [s.key, s]))
  const fleet = buildFleet({ s1: session }, {}, byKey, 60_000, NOW)
  const unit = fleet.units[0]

  it('devolve os filhos de uma operação na ordem de início', () => {
    expect(unit.childrenOf('a').map((s) => s.itemId)).toEqual(['b', 'c'])
    expect(unit.childrenOf('b').map((s) => s.itemId)).toEqual(['d'])
  })

  it('devolve lista vazia pra quem não tem filhos', () => {
    expect(unit.childrenOf('c')).toEqual([])
    expect(unit.childrenOf('nenhum')).toEqual([])
  })

  it('mantém só a raiz em roots', () => {
    expect(unit.roots.map((s) => s.itemId)).toEqual(['a'])
  })
})

describe('shortTokens', () => {
  it('troca zero por traço e abrevia o resto', () => {
    expect(shortTokens(0)).toBe('—')
    expect(shortTokens(950)).toBe('950')
    expect(shortTokens(4200)).toBe('4.2k')
    expect(shortTokens(142_000)).toBe('142k')
  })
})
