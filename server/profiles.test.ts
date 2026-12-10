import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { envForProfile, keychainServiceFor, knownProfile, loginCommand } from './profiles'

const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'greed-security-'))
fs.writeFileSync(
  path.join(bin, 'security'),
  '#!/bin/sh\ncase "$*" in *credentials-*) v="$SCOPED" ;; *) v="$PLAIN" ;; esac\n[ -n "$v" ] || exit 44\necho "$v"\n',
  { mode: 0o755 },
)
const oldPath = process.env.PATH
process.env.PATH = `${bin}:${oldPath}`
const CACHE_MS = 60_000
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterAll(() => {
  vi.useRealTimers()
  process.env.PATH = oldPath
  delete process.env.SCOPED
  delete process.env.PLAIN
  fs.rmSync(bin, { recursive: true, force: true })
})

const login = (expiresAt: number, accessToken = 'tok') =>
  JSON.stringify({ claudeAiOauth: { accessToken, expiresAt } })

function setKeychain(keychain: { scoped?: string; plain?: string }) {
  process.env.SCOPED = keychain.scoped ?? ''
  process.env.PLAIN = keychain.plain ?? ''
}

function configDirFor(dir: string, keychain: { scoped?: string; plain?: string }) {
  vi.advanceTimersByTime(CACHE_MS + 1)
  setKeychain(keychain)
  return envForProfile(dir).CLAUDE_CONFIG_DIR
}

const scopedName = (dir: string) =>
  `Claude Code-credentials-${crypto.createHash('sha256').update(dir).digest('hex').slice(0, 8)}`

describe.runIf(process.platform === 'darwin')('envForProfile no perfil padrão', () => {
  const home = path.join(os.homedir(), '.claude')

  it('usa a entrada com sufixo quando ela é a mais nova', () => {
    expect(configDirFor(home, { scoped: login(2000), plain: login(0, '') })).toBe(home)
    expect(configDirFor(home, { scoped: login(2000), plain: login(1000) })).toBe(home)
  })

  it('fica na entrada sem sufixo quando ela é a única ou a mais nova', () => {
    expect(configDirFor(home, { plain: login(1000) })).toBeUndefined()
    expect(configDirFor(home, { scoped: login(1000), plain: login(2000) })).toBeUndefined()
    expect(configDirFor(home, {})).toBeUndefined()
  })

  it('perfil nomeado sempre leva a pasta', () => {
    const other = path.join(os.homedir(), '.claude-trabalho')
    expect(configDirFor(other, { plain: login(2000) })).toBe(other)
  })

  it('guarda o resultado por 60 s e relê depois', () => {
    expect(configDirFor(home, { scoped: login(2000), plain: login(1000) })).toBe(home)
    setKeychain({ plain: login(1000) })
    vi.advanceTimersByTime(CACHE_MS - 1000)
    expect(envForProfile(home).CLAUDE_CONFIG_DIR).toBe(home)
    vi.advanceTimersByTime(1001)
    expect(envForProfile(home).CLAUDE_CONFIG_DIR).toBeUndefined()
  })
})

describe.runIf(process.platform === 'darwin')('keychainServiceFor', () => {
  const home = path.join(os.homedir(), '.claude')

  it('perfil padrão lê a entrada que o CLI lê: com sufixo só quando ela é a mais nova', () => {
    vi.advanceTimersByTime(CACHE_MS + 1)
    setKeychain({ scoped: login(2000), plain: login(1000) })
    expect(keychainServiceFor(home)).toBe(scopedName(home))
    vi.advanceTimersByTime(CACHE_MS + 1)
    setKeychain({ scoped: login(1000), plain: login(2000) })
    expect(keychainServiceFor(home)).toBe('Claude Code-credentials')
  })

  it('perfil nomeado lê sempre a entrada com sufixo', () => {
    const other = path.join(os.homedir(), '.claude-trabalho')
    setKeychain({ plain: login(2000) })
    expect(keychainServiceFor(other)).toBe(scopedName(other))
  })
})

describe('knownProfile', () => {
  it('devolve a pasta de um perfil conhecido e null para o resto', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'greed-home-'))
    const dir = path.join(home, '.claude-trabalho')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'settings.json'), '{}')
    vi.stubEnv('HOME', home)
    try {
      expect(knownProfile(dir)).toBe(dir)
      expect(knownProfile(path.join(home, '.claude-outro'))).toBeNull()
      expect(knownProfile(undefined)).toBeNull()
      expect(knownProfile(42)).toBeNull()
    } finally {
      vi.unstubAllEnvs()
      fs.rmSync(home, { recursive: true, force: true })
    }
  })
})

describe('loginCommand', () => {
  it('perfil padrão usa o login puro', () => {
    expect(loginCommand(path.join(os.homedir(), '.claude'))).toBe('claude auth login')
  })
  it('perfil nomeado leva a pasta', () => {
    expect(loginCommand(path.join(os.homedir(), '.claude-work'))).toBe(
      'CLAUDE_CONFIG_DIR=~/.claude-work claude auth login',
    )
  })
})
