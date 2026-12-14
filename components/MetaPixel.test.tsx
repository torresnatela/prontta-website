import { render, screen, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let pathname = '/'
vi.mock('next/navigation', () => ({ usePathname: () => pathname }))
vi.mock('@next/third-parties/google', () => ({ GoogleAnalytics: () => null }))

import { MetaPixel, isMetaPixelTrackedPath } from './MetaPixel'
import { CookieConsent } from './CookieConsent'

const PIXEL_ID = '1042973301420849'

function pixelCalls() {
  return (window.fbq?.queue ?? []) as unknown[][]
}

function fbeventsScripts() {
  return document.querySelectorAll('script[src*="connect.facebook.net"]')
}

beforeEach(() => {
  pathname = '/'
  window.localStorage.clear()
})

afterEach(() => {
  delete window.fbq
  delete window._fbq
  fbeventsScripts().forEach((s) => s.remove())
})

describe('isMetaPixelTrackedPath', () => {
  it('rastreia as páginas públicas e ignora a área logada', () => {
    expect(isMetaPixelTrackedPath('/')).toBe(true)
    expect(isMetaPixelTrackedPath('/blog/um-post')).toBe(true)
    expect(isMetaPixelTrackedPath('/proposta/clinicas')).toBe(true)
    expect(isMetaPixelTrackedPath('/administracao')).toBe(true)
    expect(isMetaPixelTrackedPath('/admin')).toBe(false)
    expect(isMetaPixelTrackedPath('/admin/usuarios')).toBe(false)
    expect(isMetaPixelTrackedPath('/painel/propostas')).toBe(false)
    expect(isMetaPixelTrackedPath('/login')).toBe(false)
  })
})

describe('MetaPixel', () => {
  it('carrega o fbevents.js, faz init e dispara PageView a cada rota', () => {
    const { rerender } = render(<MetaPixel pixelId={PIXEL_ID} />)

    expect(fbeventsScripts()).toHaveLength(1)
    expect(window.fbq?.disablePushState).toBe(true)
    expect(pixelCalls()).toEqual([
      ['init', PIXEL_ID],
      ['set', 'autoConfig', true, PIXEL_ID],
      ['track', 'PageView'],
    ])

    pathname = '/blog'
    rerender(<MetaPixel pixelId={PIXEL_ID} />)

    expect(fbeventsScripts()).toHaveLength(1)
    expect(pixelCalls().slice(3)).toEqual([
      ['set', 'autoConfig', true, PIXEL_ID],
      ['track', 'PageView'],
    ])
  })

  it('desliga os eventos automáticos ao entrar na área logada e religa ao sair', () => {
    const { rerender } = render(<MetaPixel pixelId={PIXEL_ID} />)

    pathname = '/painel/propostas'
    rerender(<MetaPixel pixelId={PIXEL_ID} />)
    // O SDK ainda não carregou (jsdom): o PageView pendente da home é
    // descartado para não sair com a URL do /painel.
    expect(pixelCalls()).toEqual([
      ['init', PIXEL_ID],
      ['set', 'autoConfig', true, PIXEL_ID],
      ['set', 'autoConfig', false, PIXEL_ID],
    ])

    pathname = '/'
    rerender(<MetaPixel pixelId={PIXEL_ID} />)
    expect(pixelCalls().slice(3)).toEqual([
      ['set', 'autoConfig', true, PIXEL_ID],
      ['track', 'PageView'],
    ])
  })

  it('não carrega nada na área logada', () => {
    pathname = '/painel'
    render(<MetaPixel pixelId={PIXEL_ID} />)
    expect(window.fbq).toBeUndefined()
    expect(fbeventsScripts()).toHaveLength(0)
  })
})

describe('CookieConsent + Meta Pixel', () => {
  it('só carrega o pixel depois do aceite', () => {
    render(<CookieConsent metaPixelId={PIXEL_ID} />)
    expect(window.fbq).toBeUndefined()

    fireEvent.click(screen.getByRole('button', { name: 'Aceitar' }))
    expect(pixelCalls()).toContainEqual(['track', 'PageView'])
    expect(window.localStorage.getItem('prontta-cookie-consent-v2')).toBe('accepted')
  })

  it('não carrega o pixel se o visitante recusar', () => {
    render(<CookieConsent metaPixelId={PIXEL_ID} />)
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    expect(window.fbq).toBeUndefined()
  })

  it('pergunta de novo a quem aceitou só a versão antiga do aviso', () => {
    window.localStorage.setItem('prontta-cookie-consent', 'accepted')
    render(<CookieConsent metaPixelId={PIXEL_ID} />)
    expect(window.fbq).toBeUndefined()
    expect(screen.getByRole('dialog', { name: 'Aviso de cookies' })).toBeInTheDocument()
  })
})
