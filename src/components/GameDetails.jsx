import { useState } from 'react'
import Icon from './Icon'
import Modal from './Modal'
import { GameArtwork, StatusBadge } from './GameCard'
import { GameEditor } from './Forms'
import { GameAchievements } from './GameActivity'
import { GameGuides } from './Guides'
import { PRIORITIES, STATUSES, hoursLabel } from '../data/games'

export default function GameDetails({ game, onClose, onUpdate, onRemove, onProgress, notify, busy }) {
  const [tab, setTab] = useState('overview')
  const [confirm, setConfirm] = useState('')
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  async function update(patch) {
    setError('')
    try { await onUpdate(game.id, patch); notify('Jogo atualizado na sua biblioteca.'); return true }
    catch (failure) { setError(failure.message); return false }
  }
  async function confirmRemoval() {
    setError('')
    if (confirm === 'backlog') {
      if (await update({ backlog: false })) setConfirm('')
      return
    }
    try { await onRemove(game.id); onClose() }
    catch (failure) { setError(failure.message) }
  }
  return <Modal title="Detalhes do jogo" onClose={onClose} wide>
    <div className="detail-intro"><GameArtwork game={game} variant="wide" /><div><div className="eyebrow">{game.developer || 'Desenvolvedora não informada'}</div><h3>{game.title}</h3><StatusBadge status={game.status} /><p>{game.genres.join(' · ') || 'Gênero não informado'}<span className="separator">/</span>{game.platforms.join(' + ')}</p></div></div>
    {editing ? <><h3>Editar informações</h3><GameEditor game={game} onCancel={() => setEditing(false)} onSave={async values => { await onUpdate(game.id, values); setEditing(false); notify('Informações do jogo salvas.') }} /></> : <>
      <div className="tabs detail-tabs" role="tablist" aria-label="Informações do jogo">{[['overview', 'Visão geral'], ['achievements', 'Conquistas'], ['guides', 'Guias']].map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setError(''); setConfirm('') }}>{label}</button>)}</div>
      {tab === 'overview' && <div className="detail-content"><p className="description">{game.description || 'Este jogo ainda não tem uma descrição registrada.'}</p><div className="detail-stats"><div><Icon name="clock" /><strong>{hoursLabel(game.duration)}</strong><span>Duração estimada</span></div><div><Icon name="star" /><strong>{game.rating ?? '—'}<small> / 10</small></strong><span>Avaliação</span></div><div><Icon name="gamepad" /><strong>{hoursLabel(game.hours)}</strong><span>Tempo jogado</span></div></div>
        <div className="form-grid"><label>Status<select disabled={busy} value={game.status} onChange={event => update({ status: event.target.value })}>{STATUSES.map(status => <option key={status}>{status}</option>)}</select></label><label>Prioridade no backlog<select value={game.priority} disabled={busy || !game.backlog} onChange={event => update({ priority: event.target.value })}>{PRIORITIES.map(priority => <option key={priority}>{priority}</option>)}</select></label></div>
        <button className="text-button metadata-edit" disabled={busy} onClick={() => { setEditing(true); setError('') }}><Icon name="settings" size={16} />Editar informações</button>
        <div className="detail-actions"><button disabled={busy} className={game.backlog ? 'button button-secondary' : 'button button-primary'} onClick={() => game.backlog ? setConfirm('backlog') : update({ backlog: true })}><Icon name={game.backlog ? 'check' : 'plus'} />{game.backlog ? 'No seu backlog' : 'Adicionar ao backlog'}</button><button disabled={busy} className={`button button-secondary ${game.favorite ? 'favorite-text' : ''}`} onClick={() => update({ favorite: !game.favorite })}><Icon name="heart" />{game.favorite ? 'Favoritado' : 'Favoritar'}</button><button disabled={busy} className="icon-button danger-button" aria-label="Remover jogo da biblioteca" onClick={() => setConfirm('library')}><Icon name="trash" /></button></div>
      </div>}
      {tab === 'achievements' && <GameAchievements game={game} onProgress={onProgress} notify={notify} />}
      {tab === 'guides' && <GameGuides game={game} notify={notify} />}
      {error && <p className="form-error" role="alert">{error}</p>}
      {confirm && <div className="confirmation" role="alert"><div><strong>{confirm === 'library' ? `Remover ${game.title}?` : 'Retirar do backlog?'}</strong><p>{confirm === 'library' ? 'O vínculo deste jogo com sua biblioteca será removido.' : 'O jogo continuará na sua biblioteca.'}</p></div><div className="button-row"><button className="button button-secondary" disabled={busy} onClick={() => setConfirm('')}>Cancelar</button><button className="button button-danger" disabled={busy} onClick={confirmRemoval}>{busy ? 'Removendo…' : 'Confirmar remoção'}</button></div></div>}
    </>}
  </Modal>
}
