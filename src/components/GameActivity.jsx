import { useCallback, useEffect, useState } from 'react'
import Icon from './Icon'
import { ErrorState, LoadingState } from './AsyncState'
import { api } from '../lib/api'
import { platformErrorMessage } from '../lib/platformAuthorization'

export function GameAchievements({ game, onProgress, notify }) {
  const [progress, setProgress] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [missableOnly, setMissableOnly] = useState(false)
  const load = useCallback(async signal => {
    setLoading(true); setError('')
    try { const result = await api.gameAchievements(game.id, { signal }); if (!signal?.aborted) setProgress(result) }
    catch (failure) { if (!signal?.aborted) setError(failure.message) }
    finally { if (!signal?.aborted) setLoading(false) }
  }, [game.id])
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort() }, [load])
  async function synchronize() {
    setBusy(true); setError('')
    try {
      const result = await api.syncAchievements(game.id)
      setProgress(result); onProgress(result); notify('Conquistas atualizadas com a plataforma.')
    } catch (failure) { setError(platformErrorMessage(failure, game.platforms[0])) }
    finally { setBusy(false) }
  }
  const canSync = (game.platforms.includes('Steam') && game.appId != null) || Boolean(game.externalIds?.PlayStation || game.externalIds?.Xbox)
  async function classify(item) {
    setError('')
    try { setProgress(await api.setMissable(game.id, item.code, !item.missable)) }
    catch (failure) { setError(failure.message) }
  }
  const items = (progress?.items || []).filter(item => !missableOnly || item.missable === true)
  return <div className="detail-content">
    <div className="section-heading"><div><h3>Seu progresso</h3><p>{progress?.available ? `${progress.achievements} de ${progress.totalAchievements} conquistas obtidas` : 'Conquistas e troféus registrados na plataforma.'}</p></div><button className="button button-secondary" disabled={busy || loading || !canSync} onClick={synchronize}><Icon name="refresh" size={15} />{busy ? 'Sincronizando…' : 'Sincronizar conquistas'}</button></div>
    {!canSync && <p className="field-help">Conecte sua plataforma e importe o jogo para consultar as conquistas. Jogos Steam também precisam de App ID, disponível em Editar informações.</p>}
    {error && <ErrorState message={error} onRetry={() => load()} inline />}
    {loading ? <LoadingState message="Consultando conquistas…" /> : progress && <>
      {progress.available ? <>
        <div className="achievement-progress"><strong className="large-progress">{progress.percentage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%</strong><span>{progress.remaining} restantes{progress.synced && ` · Atualizado em ${new Date(progress.synced).toLocaleString('pt-BR')}`}</span></div>
        <div className="progress-track large-track"><span style={{ width: `${progress.percentage}%` }} /></div>
        {(progress.complete || progress.platinum) && <div className="success-panel"><Icon name="trophy" />{progress.platinum ? 'Troféu de platina obtido.' : 'Todas as conquistas foram obtidas. Jogo em 100%!'} </div>}
        <label className="checkbox-label achievement-filter"><input type="checkbox" checked={missableOnly} onChange={event => setMissableOnly(event.target.checked)} />Mostrar apenas conquistas perdíveis</label>
        <div className="achievement-items">{items.map(item => <article className={`achievement-item ${item.obtained ? 'obtained' : ''}`} key={item.code}>
          <span className="achievement-item-icon"><Icon name={item.obtained ? 'trophy' : 'star'} size={22} /></span>
          <div><h4>{item.name || item.code}</h4><p>{item.obtained ? 'Obtida' : 'Não obtida'}{item.obtainedAt && ` · ${new Date(item.obtainedAt).toLocaleDateString('pt-BR')}`}{item.rarity != null && ` · ${item.rarity.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% dos jogadores`}</p><span className={item.missable === true ? 'missable-label' : 'missable-unknown'}>{item.missable === true ? 'Perdível' : item.missable === false ? 'Não perdível' : 'Perdibilidade não informada'}</span><button className="text-button missable-toggle" type="button" aria-label={`${item.missable ? 'Desmarcar' : 'Marcar'} ${item.name || item.code} como perdível`} onClick={() => classify(item)}>{item.missable ? 'Desmarcar' : 'Marcar como perdível'}</button></div>
        </article>)}</div>
        {!items.length && <div className="inline-empty">{missableOnly ? 'Nenhuma conquista está classificada como perdível nos dados disponíveis.' : progress.totalAchievements > 0 ? 'A lista deste jogo ainda será baixada. Use “Sincronizar conquistas” para ver agora.' : 'Este jogo não possui conquistas na fonte consultada.'}</div>}
        <div className="notice"><Icon name="info" /><span>A plataforma nem sempre informa quais conquistas são perdíveis. A ausência dessa classificação não significa que uma conquista seja imperdível.</span></div>
      </> : <div className="empty-state small-empty"><Icon name="trophy" size={34} /><h3>Conquistas não sincronizadas</h3><p>{progress.message}</p><p>Entre na sua conta em Plataformas e importe seus jogos para consultar o progresso.</p></div>}
    </>}
  </div>
}
