import { describe, expect, it } from 'vitest'
import type { ActivityItem, BtwExchange, TranscriptEntry } from '../../shared/types'
import { initialState, reducer } from './store'

const note = (id: string, text: string): TranscriptEntry => ({ kind: 'info', id, text, ts: 1 })

const tool = (id: string, status: ActivityItem['status']): ActivityItem => ({
  id,
  parentId: null,
  kind: 'tool',
  name: 'Read',
  detail: '',
  status,
  ts: 1,
  updatedAt: 1,
})

const ask = (id: string, status: BtwExchange['status']): BtwExchange => ({
  id,
  sessionId: 's',
  question: 'q',
  answer: '',
  status,
  ts: 1,
})

describe('reducer upsert by id', () => {
  it('appends a new transcript entry and replaces a known one', () => {
    const one = reducer(initialState, {
      type: 'server',
      msg: { type: 'entry', sessionId: 's', entry: note('a', 'um') },
    })
    const two = reducer(one, {
      type: 'server',
      msg: { type: 'entry', sessionId: 's', entry: note('b', 'dois') },
    })
    const swapped = reducer(two, {
      type: 'server',
      msg: { type: 'entry', sessionId: 's', entry: note('a', 'um de novo') },
    })
    expect(two.transcripts.s.map((e) => e.id)).toEqual(['a', 'b'])
    expect(swapped.transcripts.s).toEqual([note('a', 'um de novo'), note('b', 'dois')])
    expect(two.transcripts.s).not.toBe(swapped.transcripts.s)
  })

  it('appends a new activity item and replaces a known one', () => {
    const run = reducer(initialState, {
      type: 'server',
      msg: { type: 'activity', sessionId: 's', item: tool('t1', 'running') },
    })
    const done = reducer(run, {
      type: 'server',
      msg: { type: 'activity', sessionId: 's', item: tool('t1', 'done') },
    })
    const more = reducer(done, {
      type: 'server',
      msg: { type: 'activity', sessionId: 's', item: tool('t2', 'running') },
    })
    expect(done.activity.s).toEqual([tool('t1', 'done')])
    expect(more.activity.s.map((a) => a.id)).toEqual(['t1', 't2'])
  })

  it('appends a new btw exchange and replaces a known one', () => {
    const asking = reducer(initialState, {
      type: 'server',
      msg: { type: 'btw', exchange: ask('x', 'asking') },
    })
    const answered = reducer(asking, {
      type: 'server',
      msg: { type: 'btw', exchange: { ...ask('x', 'done'), answer: 'ok' } },
    })
    const second = reducer(answered, {
      type: 'server',
      msg: { type: 'btw', exchange: ask('y', 'asking') },
    })
    expect(answered.btw.s).toEqual([{ ...ask('x', 'done'), answer: 'ok' }])
    expect(second.btw.s.map((b) => b.id)).toEqual(['x', 'y'])
    expect(asking.btw.s).not.toBe(answered.btw.s)
  })
})
