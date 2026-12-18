'use client'

import { useEffect, useState } from 'react'
import { GoogleAnalytics } from '@next/third-parties/google'
import { motion, AnimatePresence } from 'framer-motion'
import { Cookie } from 'lucide-react'
import { Button } from './ui/Button'
import { MetaPixel } from './MetaPixel'

// v2: o consentimento passou a cobrir também cookies de publicidade (Meta
// Pixel). Quem aceitou só a análise antes é perguntado de novo (LGPD).
const STORAGE_KEY = 'prontta-cookie-consent-v2'
type Consent = 'accepted' | 'rejected'

/** O visitante aceitou os cookies de análise e publicidade (Google e Meta)? */
export function hasAdConsent(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'accepted'
  } catch {
    return false
  }
}

/**
 * Banner de consentimento de cookies (LGPD) que controla o carregamento do
 * Google Analytics e do Meta Pixel. Os dois só são injetados depois do usuário
 * aceitar; a decisão fica salva em localStorage. Sem nenhum dos dois
 * configurado, nada é renderizado.
 */
export function CookieConsent({ gaId, metaPixelId }: { gaId?: string; metaPixelId?: string }) {
  const [consent, setConsent] = useState<Consent | null>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    const stored = window.localStorage.getItem(STORAGE_KEY) as Consent | null
    if (stored === 'accepted' || stored === 'rejected') setConsent(stored)
  }, [])

  const decide = (value: Consent) => {
    window.localStorage.setItem(STORAGE_KEY, value)
    setConsent(value)
  }

  // Sem GA nem Pixel configurados: não há o que consentir.
  if (!gaId && !metaPixelId) return null

  const showBanner = mounted && consent === null

  return (
    <>
      {consent === 'accepted' && gaId && <GoogleAnalytics gaId={gaId} />}
      {consent === 'accepted' && metaPixelId && <MetaPixel pixelId={metaPixelId} />}

      <AnimatePresence>
        {showBanner && (
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ duration: 0.3 }}
            role="dialog"
            aria-label="Aviso de cookies"
            className="fixed bottom-4 inset-x-4 z-[60] mx-auto max-w-3xl"
          >
            <div className="rounded-card border border-line bg-card p-5 shadow-2xl shadow-black/40 md:p-6">
              <div className="flex flex-col gap-4 md:flex-row md:items-center">
                <div className="flex flex-1 items-start gap-3">
                  <Cookie className="mt-0.5 h-6 w-6 shrink-0 text-cyan" />
                  <p className="text-[14px] leading-[1.6] text-ink-2 md:text-[15px]">
                    Usamos cookies de análise e de publicidade (Google e Meta) para medir o
                    tráfego, melhorar sua experiência e nossos anúncios. Você pode aceitar ou
                    recusar.
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <Button variant="ghost" size="sm" onClick={() => decide('rejected')}>
                    Recusar
                  </Button>
                  <Button variant="primary" size="sm" onClick={() => decide('accepted')}>
                    Aceitar
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
