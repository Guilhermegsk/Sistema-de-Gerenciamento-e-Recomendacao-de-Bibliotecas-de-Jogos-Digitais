import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import GameCard from '../components/GameCard'
import { ErrorState, LoadingState } from '../components/AsyncState'
import { hoursLabel } from '../data/games'
import { api } from '../lib/api'

export default function Dashboard({ games, profile, onOpen, onFavorite, navigate, onAdd, onImport, busy }) {
  const [slide, setSlide] = useState(0)
  const [ranking, setRanking] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  // Só o que muda o ranking gera outra solicitação; o progresso chega aos poucos e não deve repetir a consulta.
  const signature = games.map(game => [game.id, game.status, game.priority, game.favorite, game.backlog, game.rating, game.hours, game.genres.join()].join()).join('|')
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true); setError('')
      try {
        const result = await api.recommendations({ k: 4 }, { signal: controller.signal })
        if (!controller.signal.aborted) setRanking(result)
      } catch (failure) { if (!controller.signal.aborted) setError(failure.message) }
      finally { if (!controller.signal.aborted) setLoading(false) }
    }, 80)
    return () => { clearTimeout(timer); controller.abort() }
  }, [signature, profile, revision])
  const suggestions = ranking?.games || []
  const featuredGames = (suggestions.length ? suggestions : games.filter(game => !['Concluído', 'Abandonado'].includes(game.status))).slice(0, 3)
  const featured = featuredGames[slide % (featuredGames.length || 1)] || games[0]
  const playing = games.filter(game => game.status === 'Jogando')
  const completed = games.filter(game => game.status === 'Concluído')
  const hours = games.reduce((sum, game) => sum + game.hours, 0)
  const stats = [
    { icon: 'library', value: games.length, label: 'Jogos na biblioteca', color: 'lime', page: 'biblioteca', caption: 'Todas as suas plataformas' },
    { icon: 'play', value: playing.length, label: 'Jogando agora', color: 'blue', page: 'biblioteca', caption: 'Histórias em andamento' },
    { icon: 'trophy', value: completed.length, label: 'Jogos concluídos', color: 'purple', page: 'conquistas', caption: 'Cada final, uma conquista' },
    { icon: 'clock', value: hoursLabel(hours), label: 'Tempo de jogo', color: 'orange', page: 'conquistas', caption: 'Bem investidas em aventuras' },
  ]
  return <>
    <div className="page-heading"><div><div className="eyebrow">SEU PONTO DE PARTIDA</div><h1>Bom te ver, {profile.name.split(' ')[0]}<span className="heading-dot">.</span></h1><p>Menos tempo escolhendo. Mais tempo jogando.</p></div><div className="button-row"><button className="button button-secondary" onClick={onImport}><Icon name="download" size={17} />Importar biblioteca</button><button className="button button-primary" onClick={onAdd}><Icon name="plus" size={18} />Adicionar jogo</button></div></div>
    {featured ? <section className="feature-hero">
      <div className="hero-content"><span className="hero-label"><Icon name="sparkles" size={14} />REDESCUBRA SUA BIBLIOTECA</span><h2>Um mundo inteiro<br />à sua espera.</h2><p>Às vezes, sua próxima grande aventura<br className="desktop-break" /> está entre os jogos que você já tem.</p><div className="hero-game-meta"><strong>{featured.title}</strong>{featured.genres[0] && <><span>·</span><span>{featured.genres[0]}</span></>}{featured.rating != null && <span className="hero-rating"><Icon name="star" size={14} />{featured.rating}</span>}</div><button className="button button-primary" onClick={() => onOpen(featured)}><Icon name="play" size={17} />Conhecer o jogo</button></div>
      <div className="hero-top-note"><span className="tiny-spark">✦</span> UMA NOVA HISTÓRIA COMEÇA AQUI</div><div className="hero-footer"><div className="hero-dots" aria-label="Jogos em destaque">{featuredGames.map((game, index) => <button key={game.id} className={slide % featuredGames.length === index ? 'active' : ''} onClick={() => setSlide(index)} aria-label={`Destacar ${game.title}`} aria-pressed={slide % featuredGames.length === index} />)}</div><span><Icon name="library" size={14} />Já faz parte da sua coleção</span></div>
    </section> : <section className="welcome-panel"><Icon name="library" size={38} /><h2>Sua coleção começa com um jogo.</h2><p>Conecte suas contas para importar seus jogos e encontrar a próxima aventura.</p><div className="button-row"><button className="button button-primary" onClick={onImport}><Icon name="link" />Conectar minhas contas</button><button className="button button-secondary" onClick={onAdd}>Adicionar jogo</button></div></section>}
    <div className="stats-grid">{stats.map(stat => <button key={stat.label} className="stat-card" onClick={() => navigate(stat.page)}><div className={`stat-icon icon-${stat.color}`}><Icon name={stat.icon} size={21} /></div><div><span className="stat-label">{stat.label}</span><strong>{stat.value}</strong><span className="stat-caption">{stat.caption}</span></div><Icon name="chevron" size={16} className="stat-chevron" /></button>)}</div>
    <section className="dashboard-section"><div className="section-heading"><div><h2><Icon name="play" size={20} />Continue de onde parou</h2><p>Sua próxima sessão já tem lugar marcado.</p></div><button className="text-button" onClick={() => navigate('biblioteca')}>Ver biblioteca<Icon name="chevron" size={16} /></button></div>{playing.length ? <div className="continue-grid">{playing.slice(0, 3).map(game => <GameCard key={game.id} game={game} onOpen={onOpen} onFavorite={onFavorite} busy={busy} compact />)}</div> : <div className="inline-empty"><Icon name="gamepad" />Nenhum jogo em andamento. Escolha sua próxima aventura na biblioteca.</div>}</section>
    <section className="dashboard-section"><div className="section-heading"><div><h2><Icon name="sparkles" size={21} className="accent-icon" />Feitos para o seu próximo play</h2><p>Escolhas da sua coleção que combinam com você.</p></div><button className="text-button" onClick={() => navigate('recomendacoes')}>Explorar recomendações<Icon name="chevron" size={16} /></button></div>
      {loading ? <LoadingState message="Encontrando jogos para você…" /> : error ? <ErrorState message={error} onRetry={() => setRevision(value => value + 1)} inline /> : suggestions.length ? <div className="recommend-preview-grid">{suggestions.map(game => <GameCard key={game.id} game={game} onOpen={onOpen} onFavorite={onFavorite} busy={busy} />)}</div> : <div className="inline-empty"><Icon name="sparkles" /><span>{ranking?.message || 'Adicione jogos para receber recomendações.'}</span></div>}
    </section>
    <div className="collection-banner"><span className="banner-icon"><Icon name="link" size={27} /></span><div><h3>Várias plataformas. Uma só coleção.</h3><p>Reúna suas bibliotecas e dê uma nova chance aos jogos esquecidos.</p></div><button className="button button-secondary" onClick={onImport}>Gerenciar plataformas<Icon name="chevron" size={16} /></button></div>
    <footer className="page-footer"><span>Feito para quem ama jogar.</span><span>sgrbj<span className="accent-icon">.</span> <span className="footer-divider">/</span> Projeto de Software</span></footer>
  </>
}
