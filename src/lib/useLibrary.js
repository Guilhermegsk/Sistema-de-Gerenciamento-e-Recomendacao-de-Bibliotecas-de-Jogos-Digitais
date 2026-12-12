import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api'
import { hasPreferences } from './preferences'

export function useLibrary() {
  const [records, setRecords] = useState([])
  const [profile, setProfile] = useState(null)
  const [needsPreferences, setNeedsPreferences] = useState(false)
  const [progress, setProgress] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [progressError, setProgressError] = useState('')
  const [pending, setPending] = useState(0)

  const loadProgress = useCallback(async signal => {
    try {
      const results = await api.achievements({ signal })
      if (signal?.aborted) return
      setProgress(Object.fromEntries(results.map(item => [item.entryId, item])))
      setProgressError('')
    } catch (failure) {
      if (!signal?.aborted) { setProgress({}); setProgressError(failure.message) }
    }
  }, [])

  const reload = useCallback(async signal => {
    setLoading(true)
    setError('')
    try {
      const [user, games] = await Promise.all([api.profile({ signal }), api.games({ signal })])
      if (signal?.aborted) return
      setProfile(user)
      setNeedsPreferences(!hasPreferences(user))
      setRecords(games)
      void loadProgress(signal)
    } catch (failure) {
      if (!signal?.aborted) setError(failure.message)
    } finally { if (!signal?.aborted) setLoading(false) }
  }, [loadProgress])

  useEffect(() => {
    const controller = new AbortController()
    void reload(controller.signal)
    return () => controller.abort()
  }, [reload])

  async function mutation(operation) {
    setPending(value => value + 1)
    try { return await operation() } finally { setPending(value => value - 1) }
  }
  async function addGame(values) {
    return mutation(async () => {
      const game = await api.addGame(values)
      setRecords(previous => [...previous, game])
      return game
    })
  }
  async function updateGame(id, patch) {
    return mutation(async () => {
      const keys = Object.keys(patch)
      let result
      if (keys.length === 1 && keys[0] === 'backlog') {
        if (patch.backlog) result = await api.addBacklog(id)
        else { await api.removeBacklog(id); result = await api.game(id) }
      } else if (keys.every(key => ['status', 'priority'].includes(key)) && records.find(item => item.id === id)?.backlog) {
        result = await api.updateBacklog(id, patch)
      } else result = await api.updateGame(id, patch)
      setRecords(previous => previous.map(game => game.id === id ? result : game))
      return result
    })
  }
  async function removeGame(id) {
    return mutation(async () => {
      await api.removeGame(id)
      setRecords(previous => previous.filter(game => game.id !== id))
    })
  }
  async function saveProfile(values) {
    return mutation(async () => {
      const user = await api.saveProfile(values)
      setProfile(user)
      return user
    })
  }
  // Só depois da confirmação: salvar não fecha a janela que informa onde alterar as preferências.
  const finishPreferences = () => setNeedsPreferences(false)
  const reloadGames = useCallback(async () => {
    const games = await api.games()
    setRecords(games)
    await loadProgress()
  }, [loadProgress])
  const recordProgress = useCallback(item => setProgress(previous => ({ ...previous, [item.entryId]: item })), [])
  const games = useMemo(() => records.map(game => ({
    ...game,
    progressAvailable: progress[game.id]?.available === true,
    achievements: progress[game.id]?.achievements ?? null,
    totalAchievements: progress[game.id]?.totalAchievements ?? null,
    percentage: progress[game.id]?.percentage ?? null,
    complete: progress[game.id]?.complete === true,
    platinum: progress[game.id]?.platinum === true,
  })), [records, progress])

  return { games, profile, loading, error, progressError, pending: pending > 0, reload, reloadGames,
    addGame, updateGame, removeGame, saveProfile, loadProgress, needsPreferences, finishPreferences,
    recordProgress }
}
