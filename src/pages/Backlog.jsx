import { useState } from 'react'
import Icon from '../components/Icon'
import { GameArtwork } from '../components/GameCard'
import { PRIORITIES, STATUSES, hoursLabel, normalize } from '../data/games'
import Modal from '../components/Modal'
import { ErrorState } from '../components/AsyncState'

export default function Backlog({ games, onOpen, onUpdate, notify, navigate, busy }) {
  const [priority, setPriority] = useState('')
  const [names, setNames] = useState({})
  const [removing, setRemoving] = useState(null)
  const [error, setError] = useState('')
  const backlog = games.filter(game => game.backlog).filter(game => !priority || game.priority === priority)
    .sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) || a.title.localeCompare(b.title, 'pt-BR'))
  async function update(id, patch) {
    setError('')
    try { await onUpdate(id, patch); notify('Backlog atualizado.'); return true }
    catch (failure) { setError(failure.message); return false }
  }
  return <>
    <div className="page-heading"><div><div className="eyebrow">UM PLAY DE CADA VEZ</div><h1>Seu backlog<span className="heading-dot">.</span></h1><p>Organize o que vem a seguir. Jogue no seu ritmo.</p></div><select aria-label="Filtrar por prioridade" value={priority} onChange={event => setPriority(event.target.value)}><option value="">Todas as prioridades</option>{PRIORITIES.map(item => <option key={item} value={item}>Prioridade {item.toLowerCase()}</option>)}</select></div>
    {error && !removing && <ErrorState message={error} inline />}
    {backlog.length ? <div className="kanban-board">{STATUSES.map(status => {
      const column = backlog.filter(game => game.status === status)
      const name = names[status] || ''
      const visible = column.filter(game => normalize(game.title).includes(normalize(name)))
      const setName = value => setNames(previous => ({ ...previous, [status]: value }))
      return <section className="kanban-column" key={status}>
      <div className="kanban-heading"><span className={`column-dot status-${STATUSES.indexOf(status)}`} /><h2>{status}</h2><span>{name && column.length ? `${visible.length}/${column.length}` : column.length}</span></div>
      {column.length > 0 && <label className="search-box kanban-search"><Icon name="search" size={15} /><input aria-label={`Filtrar ${status} por nome`} value={name} onChange={event => setName(event.target.value)} placeholder="Filtrar por nome…" />{name && <button type="button" className="icon-button" aria-label={`Limpar filtro de ${status}`} onClick={() => setName('')}><Icon name="close" size={14} /></button>}</label>}
      <div className="kanban-items">{visible.map(game => <article className="backlog-card" key={game.id}>
        <button className="backlog-art" onClick={() => onOpen(game)} aria-label={`Ver detalhes de ${game.title}`}><GameArtwork game={game} variant="wide" /></button>
        <div className="backlog-body"><div className="backlog-title"><button className="game-title" onClick={() => onOpen(game)}>{game.title}</button><button className="icon-button" disabled={busy} aria-label={`Retirar ${game.title} do backlog`} onClick={() => { setError(''); setRemoving(game) }}><Icon name="close" size={15} /></button></div>
          <p className="backlog-meta">{game.platforms[0]}<span>·</span><Icon name="clock" size={13} />{hoursLabel(game.duration)}</p>
          <label className={`priority-select priority-${game.priority}`}><Icon name="filter" size={14} /><select disabled={busy} aria-label={`Prioridade de ${game.title}`} value={game.priority} onChange={event => update(game.id, { priority: event.target.value })}>{PRIORITIES.map(item => <option key={item} value={item}>Prioridade {item.toLowerCase()}</option>)}</select></label>
          <select disabled={busy} className="backlog-status" aria-label={`Status de ${game.title}`} value={game.status} onChange={event => update(game.id, { status: event.target.value })}>{STATUSES.map(item => <option key={item}>{item}</option>)}</select>
        </div>
      </article>)}{!visible.length && <div className="kanban-empty">{column.length ? 'Nenhum jogo com esse nome.' : 'Nenhum jogo nesta etapa.'}</div>}</div>
    </section>
    })}</div> : <div className="empty-state"><Icon name="list" size={42} /><h2>{priority ? 'Nenhum jogo com essa prioridade.' : 'Sua próxima aventura está na biblioteca.'}</h2><p>Abra os detalhes de um jogo para adicioná-lo ao backlog.</p><button className="button button-primary" onClick={() => priority ? setPriority('') : navigate('biblioteca')}>{priority ? 'Limpar filtro' : 'Explorar biblioteca'}</button></div>}
    {removing && <Modal title="Retirar do backlog?" onClose={() => setRemoving(null)}><p className="description">{removing.title} continuará na sua biblioteca.</p>{error && <ErrorState message={error} inline />}<div className="modal-footer"><button className="button button-secondary" disabled={busy} onClick={() => setRemoving(null)}>Cancelar</button><button className="button button-danger" disabled={busy} onClick={async () => { if (await update(removing.id, { backlog: false })) setRemoving(null) }}>{busy ? 'Retirando…' : 'Retirar do backlog'}</button></div></Modal>}
  </>
}
