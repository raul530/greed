import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import type { ClaudeThread, TranscriptEntry } from '../shared/types'
import { accountOf, listProfiles } from './profiles'
import { summarizeToolInput, truncate, uid } from './util'

const HEAD_BYTES = 96 * 1024
const TAIL_BYTES = 64 * 1024
const MAX_ENTRIES = 300
const TITLE_MAX = 90
const PREVIEW_MAX = 220

function projectDirs(root: string): string[] {
  try {
    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name.startsWith('-'))
      .map((e) => path.join(root, e.name))
  } catch {
    return []
  }
}

function mtime(file: string | null): number {
  if (!file) return -1
  try {
    return fs.statSync(file).mtimeMs
  } catch {
    return -1
  }
}

function readLines(file: string, bytes: number, fromEnd = false): Record<string, unknown>[] {
  let fd: number | null = null
  try {
    fd = fs.openSync(file, 'r')
    const size = fs.fstatSync(fd).size
    const start = fromEnd ? Math.max(0, size - bytes) : 0
    const buf = Buffer.alloc(Math.min(bytes, size))
    const read = fs.readSync(fd, buf, 0, buf.length, start)
    const lines = buf.subarray(0, read).toString('utf8').split('\n')
    if (fromEnd && start > 0) lines.shift()
    if (!fromEnd && read < size) lines.pop()
    const out: Record<string, unknown>[] = []
    for (const line of lines) {
      if (!line.trim()) continue
      try {
        out.push(JSON.parse(line) as Record<string, unknown>)
      } catch {
        continue
      }
    }
    return out
  } catch {
    return []
  } finally {
    if (fd !== null) fs.closeSync(fd)
  }
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((b): b is { type: string; text: string } => {
      const block = b as { type?: string; text?: unknown }
      return block.type === 'text' && typeof block.text === 'string'
    })
    .map((b) => b.text)
    .join('\n')
    .trim()
}

const HARNESS_TAG =
  /^<(system-reminder|command-name|command-message|local-command-[a-z]+|task-notification)>/

function isNoise(text: string): boolean {
  return !text || HARNESS_TAG.test(text)
}

interface ThreadInfo {
  cwd: string
  title: string
  preview: string
  account: string | null
}

/** Pasta, título, prévia e conta dona de uma thread, lidos do começo e do fim do arquivo. */
export function describeThread(file: string): ThreadInfo {
  const lines = [...readLines(file, HEAD_BYTES), ...readLines(file, TAIL_BYTES, true)]
  let cwd = ''
  let title = ''
  let agent = ''
  let preview = ''
  let firstUser = ''
  let account: string | null = null
  for (const d of lines) {
    if (!cwd && typeof d.cwd === 'string') cwd = d.cwd
    if (typeof d.customTitle === 'string') title = d.customTitle
    if (!agent && typeof d.agentName === 'string') agent = d.agentName
    if (typeof d.lastPrompt === 'string') preview = d.lastPrompt
    if (d.type === 'session-owner' && typeof d.accountUuid === 'string') account = d.accountUuid
    if (!firstUser && d.type === 'user' && !d.isMeta && !d.isSidechain && !d.isCompactSummary) {
      const text = textOf((d.message as { content?: unknown } | undefined)?.content)
      if (!isNoise(text)) firstUser = text
    }
  }
  return {
    cwd,
    title: truncate(title || agent || firstUser || '(sem título)', TITLE_MAX),
    preview: truncate(preview || firstUser, PREVIEW_MAX),
    account,
  }
}

const described = new Map<string, { stamp: string; info: ThreadInfo }>()

function describeCached(file: string, stamp: string): ThreadInfo {
  const hit = described.get(file)
  if (hit?.stamp === stamp) return hit.info
  const info = describeThread(file)
  described.set(file, { stamp, info })
  return info
}

function projectRoots(profileDirs: string[]): Map<string, string[]> {
  const roots = new Map<string, string[]>()
  for (const dir of profileDirs) {
    try {
      const root = fs.realpathSync(path.join(dir, 'projects'))
      roots.set(root, [...(roots.get(root) ?? []), dir])
    } catch {
      continue
    }
  }
  return roots
}

/**
 * Threads de todas as contas da máquina, mais recentes primeiro, uma vez cada.
 * Com `query`, busca em todas pelo id, título, pasta e prévia.
 */
export function listThreads(limit: number, query = ''): ClaudeThread[] {
  const profiles = listProfiles()
  const owners = new Map<string, string>()
  for (const p of profiles) {
    const account = accountOf(p.dir)
    if (account) owners.set(account, p.dir)
  }
  const files: { file: string; stamp: string; updatedAt: number; home: string | null }[] = []
  for (const [root, dirs] of projectRoots(profiles.map((p) => p.dir))) {
    for (const dir of projectDirs(root)) {
      let names: string[] = []
      try {
        names = fs.readdirSync(dir)
      } catch {
        continue
      }
      for (const name of names) {
        if (!name.endsWith('.jsonl')) continue
        try {
          const st = fs.statSync(path.join(dir, name))
          files.push({
            file: path.join(dir, name),
            stamp: `${st.mtimeMs}:${st.size}`,
            updatedAt: st.mtimeMs,
            home: dirs.length === 1 ? dirs[0] : null,
          })
        } catch {
          continue
        }
      }
    }
  }
  files.sort((a, b) => b.updatedAt - a.updatedAt)
  const needle = query.trim().toLowerCase()
  const seen = new Set<string>()
  const out: ClaudeThread[] = []
  for (const f of files) {
    if (out.length >= limit) break
    const id = path.basename(f.file, '.jsonl')
    if (seen.has(id)) continue
    seen.add(id)
    const { account, ...info } = describeCached(f.file, f.stamp)
    const haystack = `${id} ${info.title} ${info.cwd} ${info.preview}`.toLowerCase()
    if (needle && !haystack.includes(needle)) continue
    const owner = (account && owners.get(account)) || f.home
    out.push({ id, owner, updatedAt: Math.round(f.updatedAt), ...info })
  }
  return out
}

/** Arquivo mais novo de uma thread entre as pastas dos perfis dados (todos, por padrão). */
export function findThreadFile(
  threadId: string,
  profileDirs = listProfiles().map((p) => p.dir),
): string | null {
  if (!/^[\w-]+$/.test(threadId)) return null
  let newest: string | null = null
  let newestAt = -1
  for (const root of projectRoots(profileDirs).keys()) {
    for (const project of projectDirs(root)) {
      const file = path.join(project, `${threadId}.jsonl`)
      const at = mtime(file)
      if (at > newestAt) {
        newest = file
        newestAt = at
      }
    }
  }
  return newest
}

/**
 * Garante que a conta que vai retomar a thread enxergue a cópia mais nova dela:
 * copia o arquivo e a pasta ao lado quando a conta não tem a cópia ou tem uma velha.
 */
export function bringThreadTo(profileDir: string, threadId: string): void {
  const newest = findThreadFile(threadId)
  if (!newest || mtime(findThreadFile(threadId, [profileDir])) >= mtime(newest)) return
  const dest = path.join(profileDir, 'projects', path.basename(path.dirname(newest)))
  const copy = path.join(dest, `${threadId}.jsonl`)
  const st = fs.statSync(newest)
  fs.mkdirSync(dest, { recursive: true })
  fs.copyFileSync(newest, copy)
  fs.utimesSync(copy, st.atime, st.mtime)
  const side = path.join(path.dirname(newest), threadId)
  if (fs.existsSync(side)) fs.cpSync(side, path.join(dest, threadId), { recursive: true })
}

function entriesFor(raw: Record<string, unknown>, ts: number): TranscriptEntry[] {
  if (raw.isSidechain || raw.isMeta || raw.isCompactSummary) return []
  const message = raw.message as { content?: unknown } | undefined
  if (raw.type === 'user') {
    const text = textOf(message?.content)
    return isNoise(text) ? [] : [{ kind: 'user', id: uid(), text, ts }]
  }
  if (raw.type !== 'assistant' || !Array.isArray(message?.content)) return []
  const out: TranscriptEntry[] = []
  const text = textOf(message?.content)
  if (text) out.push({ kind: 'assistant', id: uid(), text, ts })
  for (const block of message?.content as { type?: string; name?: string; input?: unknown }[]) {
    if (block.type !== 'tool_use' || !block.name) continue
    out.push({
      kind: 'tool',
      id: uid(),
      name: block.name,
      summary: summarizeToolInput(block.name, block.input),
      status: 'done',
      ts,
    })
  }
  return out
}

/** As últimas entradas de uma thread, já no formato do transcript do card. */
export async function readThreadEntries(file: string): Promise<TranscriptEntry[]> {
  const rl = readline.createInterface({
    input: fs.createReadStream(file, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  })
  const out: TranscriptEntry[] = []
  for await (const line of rl) {
    if (!line.trim()) continue
    let raw: Record<string, unknown>
    try {
      raw = JSON.parse(line) as Record<string, unknown>
    } catch {
      continue
    }
    const ts = Date.parse(String(raw.timestamp ?? '')) || Date.now()
    for (const entry of entriesFor(raw, ts)) {
      out.push(entry)
      if (out.length > MAX_ENTRIES) out.shift()
    }
  }
  return out
}
