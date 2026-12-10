import { describe, expect, it } from 'vitest'
import { unquote } from './util'

describe('unquote', () => {
  it('tira aspas retas e curvas, espaços e o ponto final', () => {
    expect(unquote('  "Revisar o login."  ')).toBe('Revisar o login')
    expect(unquote('“Revisar o login”.')).toBe('Revisar o login')
    expect(unquote("'Revisar'")).toBe('Revisar')
  })

  it('mantém o que está no meio do texto', () => {
    expect(unquote('Ajustar "login" e logout')).toBe('Ajustar "login" e logout')
    expect(unquote('.env novo')).toBe('.env novo')
  })
})
