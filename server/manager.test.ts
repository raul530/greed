import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ServerMsg, SessionMeta, TranscriptEntry } from '../shared/types'

const disk = vi.hoisted(() => ({
  sessions: [] as unknown[],
  transcripts: new Map<string, unknown[]>(),
  kv: new Map<string, unknown>(),
  saves: 0,
}))

vi.mock('./store', () => ({
  store: {
    loadProjects: () => [],
    loadSessions: () => structuredClone(disk.sessions),
    saveSessions: () => {
      disk.saves += 1
    },
    loadTranscript: (id: string) => disk.transcripts.get(id) ?? [],
    saveTranscript: (id: string, entries: unknown[]) => disk.transcripts.set(id, entries),
    deleteTranscript: (id: string) => disk.transcripts.delete(id),
    read: (name: string, fallback: unknown) => disk.kv.get(name) ?? fallback,
    write: (name: string, value: unknown) => disk.kv.set(name, value),
    flush: () => {},
  },
}))

import { SessionManager } from './manager'

interface Internals {
  sessions: Map<string, SessionMeta>
  transcripts: Map<string, TranscriptEntry[]>
  live: Map<string, unknown>
  turnEnd: Map<string, number>
  addEntry(id: string, entry: TranscriptEntry): void
  settleAssistant(id: string, live: unknown): void
  handleMessage(id: string, live: unknown, msg: unknown): void
}

const sent: ServerMsg[] = []
const hub = { broadcast: (msg: ServerMsg) => void sent.push(msg) }
const projects = { get: () => ({ id: 'p', name: 'Novo nome', path: '/tmp' }) }

function chat(id: string, over: Partial<SessionMeta> = {}): SessionMeta {
  return {
    id,
    projectId: 'p',
    projectName: 'Velho',
    title: id,
    sdkSessionId: null,
    model: null,
    effort: null,
    permissionMode: 'default',
    codebasePath: null,
    profile: null,
    open: true,
    status: 'idle',
    attention: null,
    createdAt: 1000,
    updatedAt: 1000,
    lastError: null,
    ...over,
  }
}

function boot(): { m: SessionManager; x: Internals } {
  const m = new SessionManager(hub as never, projects as never)
  return { m, x: m as unknown as Internals }
}

function fakeLive(currentAssistantId: string | null = null) {
  return {
    queue: { end: () => {} },
    abort: new AbortController(),
    pending: new Map(),
    currentAssistantId,
    activity: new Map(),
    turnText: [] as string[],
    turnTextLen: 0,
  }
}

const streaming: TranscriptEntry = {
  kind: 'assistant',
  id: 'a1',
  text: 'oi',
  ts: 1,
  streaming: true,
}

beforeEach(() => {
  disk.sessions = []
  disk.transcripts.clear()
  disk.kv.clear()
  disk.saves = 0
  sent.length = 0
})

describe('importSession', () => {
  const opts = { projectId: 'p', threadId: 'T1', profile: null, cwd: '', title: 't', entries: [] }

  it('importar a mesma thread de novo devolve o chat que já existe', () => {
    const { m, x } = boot()
    const first = m.importSession(opts)
    const again = m.importSession(opts)
    expect(again.id).toBe(first.id)
    expect(x.sessions.size).toBe(1)
  })

  it('reabre o chat arquivado em vez de criar outro', () => {
    const { m, x } = boot()
    const first = m.importSession(opts)
    m.closeCard(first.id)
    expect(first.open).toBe(false)
    expect(m.importSession(opts).open).toBe(true)
    expect(x.sessions.size).toBe(1)
  })

  it('importar de novo em outra conta troca a conta do chat que já existe', () => {
    const { m } = boot()
    const first = m.importSession(opts)
    const again = m.importSession({ ...opts, profile: '/tmp/.claude-trabalho' })
    expect(again.id).toBe(first.id)
    expect(again.profile).toBe('/tmp/.claude-trabalho')
  })
})

describe('renameProject', () => {
  it('troca o nome sem mexer no updatedAt e grava uma vez só', () => {
    disk.sessions = [chat('a'), chat('b'), chat('c', { projectId: 'outro' })]
    const { m, x } = boot()
    m.renameProject('p', 'Novo nome')
    const byId = Object.fromEntries(x.sessions)
    expect(byId.a.projectName).toBe('Novo nome')
    expect(byId.b.updatedAt).toBe(1000)
    expect(byId.c.projectName).toBe('Velho')
    expect(disk.saves).toBe(1)
    expect(sent.filter((s) => s.type === 'session')).toHaveLength(2)
  })

  it('sem chat pra mudar, não grava nada', () => {
    disk.sessions = [chat('a', { projectName: 'Novo nome' })]
    const { m } = boot()
    m.renameProject('p', 'Novo nome')
    expect(disk.saves).toBe(0)
  })
})

describe('transcript na memória', () => {
  it('fechar um chat sem processo vivo tira o transcript da memória', () => {
    disk.sessions = [chat('a')]
    disk.transcripts.set('a', [])
    const { m, x } = boot()
    x.addEntry('a', { kind: 'user', id: 'u1', text: 'oi', ts: 1 })
    expect(x.transcripts.has('a')).toBe(true)
    m.closeCard('a')
    expect(x.transcripts.has('a')).toBe(false)
  })

  it('arquivar chat parado tira o transcript da memória', () => {
    disk.sessions = [chat('a', { updatedAt: 1000 })]
    const { m, x } = boot()
    x.addEntry('a', { kind: 'user', id: 'u1', text: 'oi', ts: 1 })
    expect(m.archiveStale(7, 1000 + 8 * 24 * 60 * 60 * 1000)).toBe(1)
    expect(x.transcripts.has('a')).toBe(false)
  })

  it('a subida do servidor não puxa o transcript de chat fechado pra memória', () => {
    disk.sessions = [chat('a', { open: false }), chat('b', { open: false })]
    const files = ['/p/relatorio.md']
    disk.kv.set('authored', { a: { files }, b: { files } })
    disk.transcripts.set('a', [{ kind: 'user', id: 'u1', text: 'abre o relatorio.md', ts: 1 }])
    disk.transcripts.set('b', [{ kind: 'user', id: 'u2', text: 'outra coisa', ts: 1 }])
    const { x } = boot()
    expect(x.transcripts.size).toBe(0)
  })

  it('apagar o chat também limpa o fim do último turno', () => {
    disk.sessions = [chat('a')]
    const { m, x } = boot()
    x.turnEnd.set('a', 5)
    m.deleteSession('a')
    expect(x.turnEnd.has('a')).toBe(false)
  })
})

describe('resposta em streaming sem mensagem final', () => {
  it('settleAssistant tira o streaming e zera o id da resposta atual', () => {
    disk.sessions = [chat('a')]
    const { x } = boot()
    x.addEntry('a', streaming)
    const live = fakeLive('a1')
    x.settleAssistant('a', live)
    expect(live.currentAssistantId).toBeNull()
    expect(x.transcripts.get('a')).toEqual([{ ...streaming, streaming: false }])
  })

  it('shutdown tira o streaming de quem ainda estava respondendo', () => {
    disk.sessions = [chat('a')]
    const { m, x } = boot()
    x.addEntry('a', streaming)
    x.live.set('a', fakeLive('a1'))
    m.shutdown()
    expect(x.transcripts.get('a')).toEqual([{ ...streaming, streaming: false }])
  })
})

describe('tool_result de AskUserQuestion', () => {
  it('sem item na árvore de atividade, não inventa um item "trabalho"', () => {
    disk.sessions = [chat('a')]
    const { x } = boot()
    const live = fakeLive()
    const msg = {
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: 'q1', content: 'ok' }] },
    }
    x.handleMessage('a', live, msg)
    expect(live.activity.size).toBe(0)
    expect(sent.some((s) => s.type === 'activity')).toBe(false)
  })
})
