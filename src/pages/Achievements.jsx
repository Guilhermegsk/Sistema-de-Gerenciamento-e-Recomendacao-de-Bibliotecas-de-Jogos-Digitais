import { useState } from 'react'
import Icon from '../components/Icon'
import { GameArtwork } from '../components/GameCard'
import { ErrorState } from '../components/AsyncState'

export default function Achievements({ games, onOpen, error, pendingDetails = 0, onRetry }) {
  const [onlyComplete, setOnlyComplete] = useState(false)
  const known = games.filter(game => game.progressAvailable)
  const unknown = games.length - known.length
  const total = known.reduce((sum, game) => sum + game.achievements, 0)
  const perfect = known.filter(game => game.complete)
  const platinums = known.filter(game => game.platinum)
  const relevant = games.filter(game => !onlyComplete || game.complete || game.platinum)
    .sort((a, b) => (b.percentage ?? -1) - (a.percentage ?? -1) || a.title.localeCompare(b.title, 'pt-BR'))
  return <>
    <div className="page-heading"><div><div className="eyebrow">CADA PASSO CONTA</div><h1>Histórias e conquistas<span className="heading-dot">.</span></h1><p>Um registro de tudo o que você já explorou.</p></div><button className="button button-secondary" onClick={onRetry}><Icon name="refresh" size={16} />Atualizar progresso</button></div>
    {error && <ErrorState message={error} onRetry={onRetry} inline />}
    {pendingDetails > 0 && <div className="notice" role="status"><span className="loading-spinner" /><p>Baixando a lista de conquistas de {pendingDetails} jogo(s). O progresso de cada um já aparece conforme a plataforma informa.</p></div>}
    <div className="achievement-banner"><div className="achievement-emblem"><Icon name="trophy" size={42} /></div><div><span className="eyebrow">SUA JORNADA ATÉ AQUI</span><h2>Todo play deixa uma conquista.</h2><p>{known.length} de {games.length} jogos com dados de conquistas disponíveis.</p></div><div className="achievement-total"><strong>{known.length || !games.length ? total : '—'}</strong><span>conquistas obtidas</span></div><div className="achievement-total"><strong>{known.length || !games.length ? perfect.length : '—'}</strong><span>jogos em 100%</span></div>{platinums.length > 0 && <div className="achievement-total"><strong>{platinums.length}</strong><span>platinas</span></div>}</div>
    <div className="section-heading achievements-heading"><div><h2>Progresso da sua coleção</h2><p>Selecione um jogo para consultar ou sincronizar suas conquistas.</p></div><label className="checkbox-label"><input type="checkbox" checked={onlyComplete} onChange={event => setOnlyComplete(event.target.checked)} />Somente 100% ou platina</label></div>
    {relevant.length ? <div className="achievement-grid">{relevant.map(game => <button className="achievement-card" key={game.id} onClick={() => onOpen(game)}>
      <GameArtwork game={game} variant="wide" /><div className="achievement-card-body"><div className="achievement-card-title"><h3>{game.title}</h3>{(game.complete || game.platinum) && <span className="completion-label"><Icon name="trophy" size={14} />{game.platinum ? 'Platina' : '100%'}</span>}</div>
      <div className="progress-heading"><span>{game.progressAvailable ? `${game.achievements} de ${game.totalAchievements} conquistas` : 'Conquistas não sincronizadas'}</span><strong>{game.progressAvailable ? `${game.percentage}%` : '—'}</strong></div><div className="progress-track"><span style={{ width: `${game.percentage ?? 0}%` }} /></div><span className="achievement-remaining">{game.complete ? 'Coleção completa. Muito bem!' : game.progressAvailable ? `${game.totalAchievements - game.achievements} conquistas para descobrir` : 'Abra o jogo para consultar a disponibilidade.'}</span>
      </div></button>)}</div> : <div className="empty-state"><Icon name="trophy" size={42} /><h2>A jornada continua.</h2><p>{onlyComplete ? 'Nenhum jogo tem 100% das conquistas registradas.' : 'Adicione jogos à sua biblioteca para acompanhar as conquistas.'}</p></div>}
    <div className="notice"><Icon name="info" /><span>Concluir a campanha e obter todas as conquistas são marcos diferentes. O selo 100% usa os dados sincronizados; uma platina só é indicada quando o serviço confirma esse troféu.{unknown > 0 && ` Há ${unknown} jogo(s) sem progresso conhecido.`}</span></div>
  </>
}
