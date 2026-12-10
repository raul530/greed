import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  bringThreadTo,
  describeThread,
  findThreadFile,
  listThreads,
  readThreadEntries,
} from './threads'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'greed-threads-'))
const oldHome = process.env.HOME
const perso = path.join(home, '.claude')
const work = path.join(home, '.claude-work')
const shared = path.join(home, '.claude-shared')
const folder = '-tmp-app'

function profile(dir: string, account: string, projects?: string) {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'settings.json'), '{}')
  fs.writeFileSync(
    path.join(dir, '.claude.json'),
    JSON.stringify({ oauthAccount: { accountUuid: account } }),
  )
  if (projects) fs.symlinkSync(projects, path.join(dir, 'projects'))
}

function thread(dir: string, id: string, lines: object[], at: number) {
  const file = path.join(dir, 'projects', folder, `${id}.jsonl`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n')
  fs.utimesSync(file, at, at)
  return file
}

const user = (text: string) => ({ type: 'user', cwd: '/tmp/app', message: { content: text } })

beforeAll(() => {
  process.env.HOME = home
  profile(perso, 'acc-perso')
  profile(work, 'acc-work')
  profile(shared, 'acc-shared', path.join(work, 'projects'))
  thread(
    perso,
    'owned-by-work',
    [{ type: 'session-owner', accountUuid: 'acc-work' }, user('oi')],
    1000,
  )
  thread(perso, 'no-owner', [user('antiga')], 900)
  thread(
    work,
    'renamed',
    [user('primeira'), { type: 'custom-title', customTitle: 'Nome novo' }],
    800,
  )
  thread(perso, 'twice', [user('velha')], 700)
  thread(work, 'twice', [user('nova')], 1100)
  fs.mkdirSync(path.join(work, 'projects', folder, 'twice', 'tool-results'), { recursive: true })
  fs.writeFileSync(path.join(work, 'projects', folder, 'twice', 'tool-results', 'out.txt'), 'x')
})

afterAll(() => {
  process.env.HOME = oldHome
  fs.rmSync(home, { recursive: true, force: true })
})

describe('listThreads', () => {
  it('lista as threads de todas as contas, cada uma uma vez, com a dona certa', () => {
    const byId = new Map(listThreads(50).map((t) => [t.id, t]))
    expect([...byId.keys()].sort()).toEqual(['no-owner', 'owned-by-work', 'renamed', 'twice'])
    expect(byId.get('owned-by-work')?.owner).toBe(work)
    expect(byId.get('no-owner')?.owner).toBe(perso)
    expect(byId.get('twice')?.preview).toBe('nova')
  })

  it('pasta compartilhada por duas contas não diz quem é a dona', () => {
    expect(listThreads(50).find((t) => t.id === 'renamed')?.owner).toBeNull()
  })

  it('busca acha pelo título renomeado e pelo id', () => {
    expect(listThreads(50, 'nome novo').map((t) => t.id)).toEqual(['renamed'])
    expect(listThreads(50, 'owned-by').map((t) => t.id)).toEqual(['owned-by-work'])
  })
})

describe('bringThreadTo', () => {
  it('copia a thread e a pasta dela pra conta que vai retomar', () => {
    bringThreadTo(perso, 'renamed')
    expect(fs.existsSync(path.join(perso, 'projects', folder, 'renamed.jsonl'))).toBe(true)
    expect(findThreadFile('renamed', [perso])).not.toBeNull()
  })

  it('troca a cópia velha pela mais nova, com a pasta ao lado', () => {
    bringThreadTo(perso, 'twice')
    const file = path.join(perso, 'projects', folder, 'twice.jsonl')
    expect(fs.readFileSync(file, 'utf8')).toContain('nova')
    expect(
      fs.existsSync(path.join(perso, 'projects', folder, 'twice', 'tool-results', 'out.txt')),
    ).toBe(true)
  })

  it('não copia quando a conta já enxerga a cópia mais nova', () => {
    const file = path.join(work, 'projects', folder, 'renamed.jsonl')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8') + JSON.stringify(user('marca')) + '\n')
    fs.utimesSync(file, 800, 800)
    bringThreadTo(shared, 'renamed')
    bringThreadTo(work, 'renamed')
    expect(fs.readFileSync(file, 'utf8')).toContain('marca')
  })
})

describe('importação', () => {
  it('deixa de fora avisos do harness e resumos de compactação', async () => {
    const file = thread(
      perso,
      'ruidosa',
      [
        user('<task-notification>agente terminou</task-notification>'),
        user('<local-command-stdout>ok</local-command-stdout>'),
        { ...user('resumo da conversa anterior'), isCompactSummary: true },
        user('pergunta de verdade'),
      ],
      500,
    )
    const texts = (await readThreadEntries(file)).map((e) => (e.kind === 'user' ? e.text : ''))
    expect(texts).toEqual(['pergunta de verdade'])
    expect(describeThread(file).title).toBe('pergunta de verdade')
  })
})
