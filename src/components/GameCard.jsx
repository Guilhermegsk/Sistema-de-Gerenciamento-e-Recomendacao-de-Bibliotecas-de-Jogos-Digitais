import { useState } from 'react'
import Icon from './Icon'
import { gameImage, hoursLabel } from '../data/games'

export function GameArtwork({ game, variant = 'cover', className = '', ...props }) {
  const source = gameImage(game, variant)
  const [failedSource, setFailedSource] = useState(null)
  return source && source !== failedSource
    ? <img className={className} src={source} alt={game.title} loading="lazy" onError={() => setFailedSource(source)} {...props} />
    : <div className={`artwork-placeholder ${className}`} style={{ '--game-color': game.color || '#b7d997' }}><Icon name="gamepad" size={40} /><span>{game.title}</span></div>
}
export function StatusBadge({ status }) {
  return <span className={`status-badge status-${({ 'Jogando': 'playing', 'Concluído': 'completed', 'Não iniciado': 'new', 'Abandonado': 'dropped' })[status]}`}><span />{status}</span>
}
export default function GameCard({ game, onOpen, onFavorite, compact = false, rank, busy = false }) {
  const known = game.progressAvailable && game.percentage != null
  return <article className={`game-card ${compact ? 'compact-card' : ''}`}>
    <div className="game-cover">
      <button className="cover-button" onClick={() => onOpen(game)} aria-label={`Ver detalhes de ${game.title}`}><GameArtwork game={game} variant={compact ? 'wide' : 'cover'} /></button>
      {rank && <span className="rank-badge">#{rank}</span>}
      <button className={`favorite-button ${game.favorite ? 'is-favorite' : ''}`} disabled={busy} onClick={() => onFavorite(game)} aria-label={`${game.favorite ? 'Desfavoritar' : 'Favoritar'} ${game.title}`} aria-pressed={game.favorite}><Icon name="heart" size={17} /></button>
      {(game.complete || game.platinum) && <span className="platinum-badge"><Icon name="trophy" size={14} />{game.platinum ? 'Platina' : '100%'}</span>}
      <span className="platform-chip">{game.platforms[0]}{game.platforms.length > 1 ? ` +${game.platforms.length - 1}` : ''}</span>
    </div>
    <div className="game-card-body"><button className="game-title" onClick={() => onOpen(game)}>{game.title}</button>
      <div className="game-meta"><span>{game.genres.join(' · ') || 'Gênero não informado'}</span><span className="rating"><Icon name="star" size={13} />{game.rating == null ? '—' : game.rating.toFixed(1)}</span></div>
      {compact ? <><div className="progress-heading"><span>{hoursLabel(game.hours)} jogadas</span><span>{known ? `${game.percentage}% conquistas` : 'Não sincronizadas'}</span></div><div className="progress-track"><span style={{ width: `${known ? game.percentage : 0}%` }} /></div></>
        : <div className="card-footer"><StatusBadge status={game.status} /><span>{game.hours > 0 ? hoursLabel(game.hours) : game.duration == null ? 'Duração não informada' : `${hoursLabel(game.duration)} estimadas`}</span></div>}
    </div>
  </article>
}
