import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectWS } from './ws'

class FakeSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3
  static all: FakeSocket[] = []
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  sent: string[] = []

  constructor(readonly url: string) {
    FakeSocket.all.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.readyState = FakeSocket.CLOSING
  }

  open() {
    this.readyState = FakeSocket.OPEN
    this.onopen?.()
  }

  finish() {
    this.readyState = FakeSocket.CLOSED
    this.onclose?.()
  }
}

describe('connectWS', () => {
  const listeners = new Map<string, () => void>()

  beforeEach(() => {
    FakeSocket.all = []
    listeners.clear()
    vi.useFakeTimers()
    vi.stubGlobal('WebSocket', FakeSocket)
    vi.stubGlobal('location', { protocol: 'http:', host: 'greed.test' })
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: () => {},
      removeEventListener: () => {},
    })
    vi.stubGlobal('window', {
      addEventListener: (name: string, fn: () => void) => listeners.set(name, fn),
      removeEventListener: (name: string) => listeners.delete(name),
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (id: number) => clearTimeout(id),
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('does not open a second socket while the first one is still connecting', () => {
    const handle = connectWS(vi.fn(), vi.fn())
    listeners.get('online')?.()
    expect(FakeSocket.all).toHaveLength(1)
    handle.close()
  })

  it('does not open a second socket while the first one is open', () => {
    const handle = connectWS(vi.fn(), vi.fn())
    FakeSocket.all[0].open()
    listeners.get('online')?.()
    expect(FakeSocket.all).toHaveLength(1)
    handle.close()
  })

  it('keeps the new socket alive when a closing socket finishes or errors', () => {
    const onStatus = vi.fn()
    const handle = connectWS(vi.fn(), onStatus)
    const [old] = FakeSocket.all
    old.open()
    old.close()
    listeners.get('online')?.()
    expect(FakeSocket.all).toHaveLength(2)
    const fresh = FakeSocket.all[1]
    fresh.open()
    onStatus.mockClear()

    old.onerror?.()
    old.finish()
    vi.advanceTimersByTime(5000)

    expect(fresh.readyState).toBe(FakeSocket.OPEN)
    expect(FakeSocket.all).toHaveLength(2)
    expect(onStatus).not.toHaveBeenCalled()
    expect(handle.send({ type: 'mark_read', sessionId: 's' })).toBe(true)
    expect(fresh.sent).toHaveLength(1)
    handle.close()
  })

  it('reconnects after the current socket closes', () => {
    const onStatus = vi.fn()
    const handle = connectWS(vi.fn(), onStatus)
    FakeSocket.all[0].open()
    FakeSocket.all[0].finish()
    expect(onStatus).toHaveBeenLastCalledWith(false)
    vi.advanceTimersByTime(1000)
    expect(FakeSocket.all).toHaveLength(2)
    handle.close()
  })
})
