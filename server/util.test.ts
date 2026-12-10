import { describe, expect, it } from 'vitest'
import { toolLabel } from '../web/src/toolLabel'
import { summarizeToolInput, summarizeToolResult } from './util'

describe('summarizeToolInput', () => {
  it('Skill e MCP viram campo: valor, sem JSON', () => {
    expect(summarizeToolInput('Skill', { skill: 'create-adr', args: 'campos dinâmicos' })).toBe(
      'skill: create-adr · args: campos dinâmicos',
    )
    expect(
      summarizeToolInput('mcp__claude_ai_Atlassian__searchConfluenceUsingCql', {
        cloudId: 'ambassador.atlassian.net',
        cql: 'title ~ "ADR"',
        limit: 50,
      }),
    ).toBe('cloudId: ambassador.atlassian.net · cql: title ~ "ADR" · limit: 50')
    expect(summarizeToolInput('TodoWrite', { todos: [{ content: 'a' }, { content: 'b' }] })).toBe('todos: 2 itens')
  })
})

describe('summarizeToolResult', () => {
  it('abre o texto dos blocos e resume o JSON que o MCP devolve', () => {
    const page = JSON.stringify({ content: { totalCount: 10, nodes: [{ id: '1' }, { id: '2' }] } })
    expect(summarizeToolResult([{ type: 'text', text: page }])).toBe('totalCount: 10 · nodes: 2 itens')
    expect(summarizeToolResult([{ type: 'text', text: 'Report follows.' }])).toBe('Report follows.')
    expect(
      summarizeToolResult([
        { type: 'tool_reference', tool_name: 'mcp__x__a' },
        { type: 'tool_reference', tool_name: 'mcp__x__b' },
      ]),
    ).toBe('mcp__x__a · mcp__x__b')
    expect(summarizeToolResult('Launching skill: create-adr')).toBe('Launching skill: create-adr')
    expect(summarizeToolResult('{não é json')).toBe('{não é json')
    expect(summarizeToolResult({ labels: ['BE', 'Regression'] })).toBe('labels: BE, Regression')
  })
})

describe('toolLabel', () => {
  it('mostra servidor · tool no lugar do nome mcp__', () => {
    expect(toolLabel('mcp__claude_ai_Atlassian__searchConfluenceUsingCql')).toBe('Atlassian · search Confluence Using Cql')
    expect(toolLabel('mcp__plugin_slack_slack__slack_send_message')).toBe('slack · slack send message')
    expect(toolLabel('mcp__greed_memory__memory_recall')).toBe('greed memory · memory recall')
    expect(toolLabel('Bash')).toBe('Bash')
  })
})
