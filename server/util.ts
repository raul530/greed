import { randomUUID } from 'node:crypto'

export const uid = () => randomUUID()
export const now = () => Date.now()

export function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`
}

/** Resumo de uma linha do input de uma tool, para chips e pedidos de permissão. */
export function summarizeToolInput(toolName: string, input: unknown): string {
  try {
    if (input == null) return toolName
    if (typeof input !== 'object') return truncate(String(input), 200)
    const obj = input as Record<string, unknown>
    const preferred = [
      'command',
      'file_path',
      'path',
      'url',
      'pattern',
      'query',
      'prompt',
      'description',
      'text',
      'content',
    ]
    for (const key of preferred) {
      const v = obj[key]
      if (typeof v === 'string' && v.trim()) return `${key}: ${truncate(v, 200)}`
    }
    return truncate(readable(obj), 200) || toolName
  } catch {
    return toolName
  }
}

function count(list: unknown[]): string {
  return `${list.length} ${list.length === 1 ? 'item' : 'itens'}`
}

function readable(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return count(value)
  if (!value || typeof value !== 'object') return String(value)
  let obj = value as Record<string, unknown>
  for (;;) {
    const keys = Object.keys(obj)
    const only = keys.length === 1 ? obj[keys[0]] : null
    if (!only || typeof only !== 'object' || Array.isArray(only)) break
    obj = only as Record<string, unknown>
  }
  return Object.entries(obj)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => {
      if (Array.isArray(v)) return `${k}: ${v.every((x) => typeof x !== 'object') ? v.join(', ') : count(v)}`
      return `${k}: ${typeof v === 'object' ? '{…}' : String(v)}`
    })
    .join(' · ')
}

export function summarizeToolResult(content: unknown): string {
  const text = Array.isArray(content)
    ? content
        .map((b) => {
          const block = b as { type?: string; text?: unknown; tool_name?: unknown }
          if (block.type === 'text' && typeof block.text === 'string') return block.text
          if (block.type === 'tool_reference' && typeof block.tool_name === 'string') return block.tool_name
          if (block.type === 'image') return '[imagem]'
          return readable(b)
        })
        .join(' · ')
    : readable(content)
  const trimmed = text.trim()
  if (/^[[{]/.test(trimmed)) {
    try {
      return truncate(readable(JSON.parse(trimmed)), 200)
    } catch {}
  }
  return truncate(trimmed, 200)
}

/**
 * O alvo concreto de uma tool: caminho, padrão, url ou comando.
 * Diferente do resumo, vem sem o nome do campo — serve pra agrupar por arquivo tocado.
 */
export function toolTarget(input: unknown): string | undefined {
  if (!input || typeof input !== 'object') return undefined
  const obj = input as Record<string, unknown>
  for (const key of ['file_path', 'notebook_path', 'path', 'pattern', 'url', 'command', 'query']) {
    const v = obj[key]
    if (typeof v === 'string' && v.trim()) return truncate(v, 160)
  }
  return undefined
}

/** Expande tokens ${VAR} e ${VAR:-default} a partir do ambiente (formato do .mcp.json do Claude Code). */
export function expandEnvVars(value: string): string {
  return value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g, (_m, name: string, def?: string) => {
    return process.env[name] ?? def ?? ''
  })
}

export function expandEnvVarsDeep<T>(value: T): T {
  if (typeof value === 'string') return expandEnvVars(value) as unknown as T
  if (Array.isArray(value)) return value.map((v) => expandEnvVarsDeep(v)) as unknown as T
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = expandEnvVarsDeep(v)
    }
    return out as unknown as T
  }
  return value
}
