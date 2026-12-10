import { describe, expect, it } from 'vitest'
import { toolLabel } from './toolLabel'

describe('toolLabel', () => {
  it('mostra servidor · tool no lugar do nome mcp__', () => {
    expect(toolLabel('mcp__claude_ai_Atlassian__searchConfluenceUsingCql')).toBe(
      'Atlassian · search Confluence Using Cql',
    )
    expect(toolLabel('mcp__plugin_slack_slack__slack_send_message')).toBe(
      'slack · slack send message',
    )
    expect(toolLabel('mcp__greed_memory__memory_recall')).toBe('greed memory · memory recall')
    expect(toolLabel('Bash')).toBe('Bash')
  })
})
