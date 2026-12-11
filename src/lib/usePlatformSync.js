import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { clearPlatformAuthorization, pendingPlatformAuthorization, platformErrorMessage } from './platformAuthorization'

export function usePlatformSync({ userId, enabled, refreshOnLogin, reloadGames, onReport, notify }) {
  const [status, setStatus] = useState({ working: false, message: '', error: '' })
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const restore = event => {
      if (event.persisted && pendingPlatformAuthorization(userId)) setRevision(value => value + 1)
    }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [userId])

  useEffect(() => {
    if (!enabled) return
    const pending = pendingPlatformAuthorization(userId)
    if (!pending && !refreshOnLogin) return
    const controller = new AbortController()
    const signal = controller.signal
    const timer = setTimeout(async () => {
      setStatus({ working: true, message: 'Consultando suas contas conectadas…', error: '' })
      try {
        const [connections, capabilities] = await Promise.all([api.connections({ signal }), api.platforms({ signal })])
        if (signal.aborted) return
        const verified = connections.filter(connection => connection.connected && connection.verified === true)
        const targets = pending ? verified.filter(connection => connection.platform === pending.platform) : verified
        if (pending) clearPlatformAuthorization()
        if (pending && !targets.length) {
          setStatus({ working: false, message: '', error: 'A autorização da plataforma não foi concluída. Conecte sua conta novamente quando quiser.' })
          return
        }
        const errors = []
        let successes = 0
        for (const connection of targets) {
          const capability = capabilities.find(item => item.platform === connection.platform)
          if (!capability?.supported || !capability.configured) {
            if (pending) errors.push(`Conta ${connection.platform} conectada. A importação está indisponível no momento; tente novamente mais tarde.`)
            continue
          }
          if (signal.aborted) return
          setStatus({ working: true, message: `Importando seus jogos de ${connection.platform}…`, error: '' })
          try {
            const report = await api.syncPlatform(connection.platform, { signal })
            if (signal.aborted) return
            onReport(report)
            successes++
          } catch (failure) {
            if (signal.aborted) return
            errors.push(platformErrorMessage(failure, connection.platform))
          }
        }
        if (targets.length && !signal.aborted) await reloadGames()
        if (signal.aborted) return
        setStatus({ working: false, message: '', error: errors.join(' ') })
        if (successes) notify(successes === 1 ? 'Sua biblioteca conectada foi atualizada.' : 'Suas bibliotecas conectadas foram atualizadas.')
      } catch (failure) {
        if (!signal.aborted) setStatus({ working: false, message: '', error: platformErrorMessage(failure, pending?.platform || 'suas contas') })
      }
    }, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [userId, enabled, refreshOnLogin, reloadGames, onReport, notify, revision])

  const clearError = useCallback(() => setStatus(previous => ({ ...previous, error: '' })), [])
  return { ...status, clearError }
}
