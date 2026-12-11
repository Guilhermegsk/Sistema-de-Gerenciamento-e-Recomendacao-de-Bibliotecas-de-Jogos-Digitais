import { useEffect, useState } from 'react'
import { api } from './api'

/** Baixa aos poucos a lista de conquistas dos jogos importados, no ritmo que a plataforma aceita. */
export function useAchievementSync({ enabled, revision, onProgress, reloadGames }) {
  const [remaining, setRemaining] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const signal = controller.signal
    const wait = seconds => new Promise(done => {
      const timer = setTimeout(done, seconds * 1000)
      signal.addEventListener('abort', () => { clearTimeout(timer); done() }, { once: true })
    })
    async function run() {
      while (!signal.aborted) {
        const batch = await api.syncPendingAchievements({ signal })
        if (signal.aborted) return
        setRemaining(batch.remaining)
        batch.updated.forEach(onProgress)
        // Jogos concluídos mudam de status na biblioteca.
        if (batch.updated.some(item => item.complete || item.platinum)) await reloadGames()
        if (!batch.remaining) return
        await wait(batch.waitSeconds)
      }
    }
    // Uma falha só interrompe os detalhes; os totais já foram recebidos na importação.
    run().catch(() => { if (!signal.aborted) setRemaining(0) })
    return () => controller.abort()
  }, [enabled, revision, onProgress, reloadGames])
  return remaining
}
