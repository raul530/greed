import type { ClientMsg, ServerMsg } from '../../shared/types'

export interface WSHandle {
  /** retorna false se a mensagem não pôde ser enviada (socket fechado/reconectando) */
  send(m: ClientMsg): boolean
  close(): void
}

export function connectWS(
  onMsg: (m: ServerMsg) => void,
  onStatus: (connected: boolean) => void,
): WSHandle {
  let ws: WebSocket | null = null
  let closed = false
  let timer: number | undefined

  const open = () => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    const sock = new WebSocket(`${proto}://${location.host}/ws`)
    ws = sock
    sock.onopen = () => onStatus(true)
    sock.onmessage = (ev) => {
      try {
        onMsg(JSON.parse(String(ev.data)) as ServerMsg)
      } catch {
        // mensagem malformada — ignora
      }
    }
    sock.onclose = () => {
      if (ws !== sock) return
      onStatus(false)
      ws = null
      if (!closed) timer = window.setTimeout(open, 1000)
    }
    sock.onerror = () => sock.close()
  }
  open()

  const revive = () => {
    if (closed || (ws && ws.readyState <= WebSocket.OPEN)) return
    window.clearTimeout(timer)
    open()
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') revive()
  }
  window.addEventListener('online', revive)
  document.addEventListener('visibilitychange', onVisible)

  return {
    send(m) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(m))
        return true
      }
      return false
    },
    close() {
      closed = true
      window.clearTimeout(timer)
      window.removeEventListener('online', revive)
      document.removeEventListener('visibilitychange', onVisible)
      ws?.close()
    },
  }
}
