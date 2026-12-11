import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { GameArtwork, StatusBadge } from '../components/GameCard'
import { ErrorState, LoadingState } from '../components/AsyncState'
import { PLATFORMS, hoursLabel } from '../data/games'
import { api } from '../lib/api'

const MODES = [
  { id: 'balanced', icon: 'sparkles', title: 'Para você', text: 'O que mais combina com seu gosto entre os não iniciados e os que está jogando.' },
  { id: 'resume', icon: 'play', title: 'Retomar um jogo', text: 'Jogos que você começou e deixou de lado.' },
  { id: 'progress', icon: 'trophy', title: 'Perto da platina', text: 'Jogos em que faltam poucas conquistas.' },
  { id: 'short', icon: 'clock', title: 'Algo rápido', text: 'Os mais curtos entre os que têm duração informada.' },
]
const defaults = { k: 4, genre: '', platform: '', maxDuration: '', minRating: '', maxDifficulty: '', focus: 'balanced' }

export default function Recommendations({ games, profile, busy, onOpen, onUpdate, notify, navigate }) {
  const [criteria, setCriteria] = useState(defaults)
  const [seen, setSeen] = useState([])
  const [ranking, setRanking] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const genres = [...new Set(games.flatMap(game => game.genres))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const platforms = PLATFORMS.filter(platform => games.some(game => game.platforms.includes(platform)))
  const has = field => games.some(game => game[field] != null)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true); setError('')
      try {
        const result = await api.recommendations({ ...criteria, exclude: seen.length ? seen : null }, { signal: controller.signal })
        if (!controller.signal.aborted) setRanking(result)
      } catch (failure) { if (!controller.signal.aborted) { setRanking(null); setError(failure.message) } }
      finally { if (!controller.signal.aborted) setLoading(false) }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [criteria, seen, revision])
  function change(patch) { setSeen([]); setCriteria(previous => ({ ...previous, ...patch })) }
  const field = name => ({ value: criteria[name], onChange: event => change({ [name]: event.target.value }) })
  const results = ranking?.games || []
  const current = id => games.find(game => game.id === id)
  const mode = MODES.find(item => item.id === criteria.focus)
  const filtered = ['genre', 'platform', 'maxDuration', 'minRating', 'maxDifficulty'].some(name => criteria[name] !== '')
  const limits = [profile.maxDuration && `até ${hoursLabel(profile.maxDuration)}`, profile.minRating && `nota mínima ${profile.minRating}`, profile.maxDifficulty && `dificuldade até ${profile.maxDifficulty}`].filter(Boolean)
  async function start(game) {
    setError('')
    try { await onUpdate(game.id, { status: 'Jogando' }); notify(`${game.title} marcado como Jogando.`) }
    catch (failure) { setError(failure.message) }
  }
  return <>
    <div className="page-heading"><div><div className="eyebrow">MENOS INDECISÃO, MAIS DIVERSÃO</div><h1>Seu próximo play<span className="heading-dot">.</span></h1><p>Escolha o que você quer agora e veja sugestões da sua própria biblioteca.</p></div></div>
    <div className="mode-grid" role="group" aria-label="O que você quer jogar?">{MODES.map(item => <button key={item.id} type="button" className={`mode-card ${criteria.focus === item.id ? 'selected' : ''}`} aria-pressed={criteria.focus === item.id} onClick={() => change({ focus: item.id })}><Icon name={item.icon} size={22} /><strong>{item.title}</strong><span>{item.text}</span></button>)}</div>
    <form className="panel recommendation-filters" onSubmit={event => event.preventDefault()}>
      <label>Gênero<select {...field('genre')}><option value="">Todos</option>{genres.map(item => <option key={item}>{item}</option>)}</select></label>
      <label>Plataforma<select {...field('platform')}><option value="">Todas</option>{platforms.map(item => <option key={item}>{item}</option>)}</select></label>
      <label>Nota mínima<select disabled={!has('rating')} {...field('minRating')}><option value="">Qualquer</option>{[6, 7, 8, 9].map(number => <option key={number} value={number}>{number} ou mais</option>)}</select></label>
      <label>Duração máxima<select disabled={!has('duration')} title={has('duration') ? undefined : 'Nenhum jogo da biblioteca tem duração informada'} {...field('maxDuration')}><option value="">{has('duration') ? 'Qualquer' : 'Sem dados'}</option>{[5, 10, 20, 40, 80].map(number => <option key={number} value={number}>Até {number}h</option>)}</select></label>
      <label>Dificuldade máxima<select disabled={!has('difficulty')} title={has('difficulty') ? undefined : 'Nenhum jogo da biblioteca tem dificuldade informada'} {...field('maxDifficulty')}><option value="">{has('difficulty') ? 'Qualquer' : 'Sem dados'}</option>{[1, 2, 3, 4, 5].map(number => <option key={number} value={number}>{number} / 5</option>)}</select></label>
      <label>Quantidade (K)<select {...field('k')}>{[3, 4, 5, 10, 20].map(number => <option key={number} value={number}>{number} jogos</option>)}</select></label>
      {filtered && <button className="text-button" type="button" onClick={() => change({ ...defaults, focus: criteria.focus })}>Limpar filtros</button>}
    </form>
    <section className="recommendation-results" aria-live="polite" aria-busy={loading}>
      <div className="section-heading"><div><h2>{mode.title}</h2><p>{loading ? 'Procurando na sua biblioteca…' : results.length ? `Top ${results.length}, do mais para o menos compatível com você` : mode.text}</p></div>{results.length > 0 && <button className="button button-secondary" type="button" disabled={loading} onClick={() => setSeen(previous => [...new Set([...previous, ...results.map(game => game.id)])].slice(-500))}><Icon name="refresh" size={16} />Ver outras sugestões</button>}</div>
      {error && <ErrorState message={error} onRetry={() => setRevision(value => value + 1)} inline />}
      {loading ? <LoadingState message="Calculando seu próximo play…" /> : results.length ? <div className="ranking-list">{results.map((game, index) => {
        const live = current(game.id) || game
        return <article className="ranking-card" key={game.id}>
          <span className="ranking-number">{index + 1}º</span><button className="ranking-art" aria-label={`Ver detalhes de ${game.title}`} onClick={() => onOpen(game)}><GameArtwork game={game} /></button>
          <div className="ranking-info"><span className="eyebrow">{game.genres.join(' · ') || 'Gênero não informado'}</span><button className="game-title" onClick={() => onOpen(game)}>{game.title}</button><div className="ranking-meta"><StatusBadge status={live.status} /><span>{game.platforms.join(' + ')}</span></div><div className="ranking-reasons" aria-label="Por que este jogo">{game.reasons.map(reason => <span key={reason}><Icon name="check" size={13} />{reason}</span>)}</div></div>
          <div className="ranking-score"><strong>{game.score}%</strong><span>compatível</span>{live.status === 'Jogando' ? <button className="button button-secondary" onClick={() => onOpen(game)}>Ver jogo</button> : <button className="button button-primary" disabled={busy} onClick={() => start(game)}>Vou jogar este</button>}</div>
        </article>
      })}</div> : !error && <div className="empty-state"><Icon name="sparkles" size={40} /><h2>{ranking?.status === 'EMPTY_LIBRARY' ? 'Sua biblioteca ainda está vazia.' : seen.length ? 'Você já viu tudo por aqui.' : 'Nenhum jogo para esta escolha.'}</h2><p>{ranking?.message || 'Experimente outra opção.'}</p>{seen.length ? <button className="button button-secondary" onClick={() => setSeen([])}>Voltar ao início</button> : filtered ? <button className="button button-secondary" onClick={() => change({ ...defaults, focus: criteria.focus })}>Limpar filtros</button> : <button className="button button-secondary" onClick={() => navigate(ranking?.status === 'EMPTY_LIBRARY' ? 'plataformas' : 'biblioteca')}>{ranking?.status === 'EMPTY_LIBRARY' ? 'Importar jogos' : 'Ver biblioteca'}</button>}</div>}
      <details className="notice recommendation-help"><summary>Como a compatibilidade é calculada?</summary><p>Ela vai de 0 a 100% e considera os gêneros que você mais joga e os favoritos do perfil, a nota do jogo, a prioridade no backlog, os favoritos e o objetivo escolhido acima. Uma informação desconhecida conta pela metade. Jogos concluídos não entram; abandonados só aparecem em “Retomar um jogo” e “Perto da platina”.{limits.length > 0 && ` Seu perfil também limita: ${limits.join(', ')}.`}</p>{limits.length > 0 && <button className="text-button" type="button" onClick={() => navigate('perfil')}>Alterar limites do perfil</button>}</details>
    </section>
  </>
}
