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
          <div><h4>{item.name || item.code}</h4><p>{item.obtained ? 'Obtida' : 'Não obtida'}{item.obtainedAt && ` · ${new Date(item.obtainedAt).toLocaleDateString('pt-BR')}`}</p><span className={item.missable === true ? 'missable-label' : 'missable-unknown'}>{item.missable === true ? 'Perdível' : item.missable === false ? 'Não perdível' : 'Perdibilidade não informada'}</span><button className="text-button missable-toggle" type="button" aria-label={`${item.missable ? 'Desmarcar' : 'Marcar'} ${item.name || item.code} como perdível`} onClick={() => classify(item)}>{item.missable ? 'Desmarcar' : 'Marcar como perdível'}</button></div>
        </article>)}</div>
        {!items.length && <div className="inline-empty">{missableOnly ? 'Nenhuma conquista está classificada como perdível nos dados disponíveis.' : progress.totalAchievements > 0 ? 'A lista deste jogo ainda será baixada. Use “Sincronizar conquistas” para ver agora.' : 'Este jogo não possui conquistas na fonte consultada.'}</div>}
        <div className="notice"><Icon name="info" /><span>A plataforma nem sempre informa quais conquistas são perdíveis. A ausência dessa classificação não significa que uma conquista seja imperdível.</span></div>
      </> : <div className="empty-state small-empty"><Icon name="trophy" size={34} /><h3>Conquistas não sincronizadas</h3><p>{progress.message}</p><p>Entre na sua conta em Plataformas e importe seus jogos para consultar o progresso.</p></div>}
    </>}
  </div>
}

export function GameGuides({ game, notify }) {
  const [collection, setCollection] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(null)
  const load = useCallback(async signal => {
    setLoading(true); setError('')
    try { const result = await api.guides(game.id, { signal }); if (!signal?.aborted) setCollection(result) }
    catch (failure) { if (!signal?.aborted) setError(failure.message) }
    finally { if (!signal?.aborted) setLoading(false) }
  }, [game.id])
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort() }, [load])
  async function add(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    setBusy(true); setError('')
    try {
      await api.addGuide(game.id, { title: values.title.trim(), url: values.url.trim(), source: values.source.trim() })
      form.reset(); await load(); notify('Guia adicionado à sua conta.')
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }
  async function remove(id) {
    setBusy(true); setError('')
    try { await api.removeGuide(id); setRemoving(null); await load(); notify('Guia removido.') }
    catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }
  return <div className="detail-content"><h3>Encontre seu próximo passo</h3><p className="muted">Guarde links úteis para este jogo na sua conta.</p>
    {error && <ErrorState message={error} inline />}
    {loading ? <LoadingState message="Consultando guias…" /> : collection && <>
      {collection.items.map(guide => <div key={guide.id} className="saved-guide"><a className="guide-link" href={guide.url} target="_blank" rel="noreferrer"><span className="guide-icon"><Icon name="library" size={24} /></span><span><strong>{guide.title}</strong><span>{guide.source}</span></span><Icon name="link" /></a><button className="icon-button danger-button" disabled={busy} aria-label={`Remover guia ${guide.title}`} onClick={() => setRemoving(guide.id)}><Icon name="trash" size={18} /></button>{removing === guide.id && <div className="confirmation"><p>Remover este guia da sua conta?</p><div className="button-row"><button className="button button-secondary" disabled={busy} onClick={() => setRemoving(null)}>Cancelar</button><button className="button button-danger" disabled={busy} onClick={() => remove(guide.id)}>Confirmar remoção do guia</button></div></div>}</div>)}
      {!collection.items.length && <div className="inline-empty">{collection.message || 'Nenhum guia específico foi cadastrado para este jogo.'}</div>}
      {collection.communityUrl && <a className="guide-link community-guide" href={collection.communityUrl} target="_blank" rel="noreferrer"><span className="guide-icon"><Icon name="compass" size={24} /></span><span><strong>Diretório da comunidade Steam</strong><span>Explore a comunidade para encontrar guias deste jogo.</span></span><Icon name="link" /></a>}
    </>}
    <form className="form guide-form" onSubmit={add}><h3>Adicionar um guia</h3><fieldset disabled={busy || loading} className="form-fieldset"><label>Título do guia<input name="title" required maxLength={200} /></label><label>URL do guia<input name="url" type="url" pattern="https?://.*" maxLength={2048} placeholder="https://…" required /></label><label>Fonte<input name="source" required maxLength={200} defaultValue="Pessoal" /></label></fieldset><button className="button button-primary" type="submit" disabled={busy || loading}><Icon name="plus" size={17} />{busy ? 'Salvando…' : 'Salvar guia'}</button></form>
  </div>
}
