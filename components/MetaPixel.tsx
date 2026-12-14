'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void
  queue: unknown[]
  push: Fbq
  loaded: boolean
  version: string
  disablePushState?: boolean
}

declare global {
  interface Window {
    fbq?: Fbq
    _fbq?: Fbq
  }
}

/**
 * Áreas logadas (parceiros e admin): não interessam às campanhas e não devem
 * mandar URLs internas para a Meta.
 */
const EXCLUDED_PREFIXES = ['/admin', '/painel', '/login']

export function isMetaPixelTrackedPath(pathname: string): boolean {
  return !EXCLUDED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )
}

/**
 * Snippet oficial do Meta Pixel (o mesmo `!function(f,b,e,v,n,t,s)` que a Meta
 * fornece), portado para TS. Cria a fila `fbq`, injeta o fbevents.js e faz o
 * `init` uma única vez por carregamento de página.
 */
function installMetaPixel(pixelId: string) {
  if (window.fbq) return

  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args)
    else fbq.queue.push(args)
  } as Fbq
  fbq.push = fbq
  fbq.loaded = true
  fbq.version = '2.0'
  fbq.queue = []
  // O pixel rastreia sozinho as trocas de rota via history.pushState. Aqui o
  // PageView é disparado pelo componente (a cada rota do App Router), então o
  // automático fica desligado para não contar duas vezes nem rastrear o /admin.
  fbq.disablePushState = true
  window.fbq = fbq
  if (!window._fbq) window._fbq = fbq

  const script = document.createElement('script')
  script.async = true
  script.src = 'https://connect.facebook.net/en_US/fbevents.js'
  const first = document.getElementsByTagName('script')[0]
  if (first?.parentNode) first.parentNode.insertBefore(script, first)
  else document.head.appendChild(script)

  fbq('init', pixelId)
}

/**
 * Meta Pixel para todas as páginas públicas. Só é montado pelo CookieConsent
 * depois que o visitante aceita os cookies (LGPD). Dispara um PageView na
 * primeira página e a cada navegação client-side (o App Router não recarrega a
 * página, então o PageView do snippet original só contaria a primeira).
 *
 * Não há a parte `<noscript>` do snippet: sem JavaScript não há como registrar
 * o consentimento, então o pixel nunca pode disparar nesse caso.
 */
export function MetaPixel({ pixelId }: { pixelId: string }) {
  const pathname = usePathname()

  useEffect(() => {
    if (!pathname) return
    const tracked = isMetaPixelTrackedPath(pathname)
    // Enquanto o visitante só esteve na área logada, o pixel nem é carregado.
    if (!tracked && !window.fbq) return
    installMetaPixel(pixelId)
    // Antes do fbevents.js carregar, as chamadas ficam numa fila e o SDK usa a
    // URL do momento em que processa a fila. Se o visitante já entrou na área
    // logada, descarta os PageViews pendentes para não enviar essa URL.
    const fbq = window.fbq
    if (!tracked && fbq && !fbq.callMethod) {
      fbq.queue = fbq.queue.filter((args) => (args as unknown[])[0] !== 'track')
    }
    // Uma vez carregado, o SDK continua na página nas navegações client-side e
    // registra cliques sozinho (eventos automáticos, ex. SubscribedButtonClick).
    // Desliga isso na área logada e religa ao voltar para as páginas públicas.
    window.fbq?.('set', 'autoConfig', tracked, pixelId)
    if (tracked) window.fbq?.('track', 'PageView')
  }, [pathname, pixelId])

  return null
}
