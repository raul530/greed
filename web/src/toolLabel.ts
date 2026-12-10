/** Nome legível de uma tool: `mcp__servidor__fazAlgo` vira `servidor · faz Algo`. */
export function toolLabel(name: string): string {
  if (!name.startsWith('mcp__')) return name
  const parts = name.slice('mcp__'.length).split('__')
  const tool = (parts.pop() ?? name).replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  const server = parts
    .join('__')
    .replace(/^claude_ai_/, '')
    .replace(/^plugin_[^_]+_/, '')
    .replace(/_/g, ' ')
  return server ? `${server} · ${tool}` : tool
}
