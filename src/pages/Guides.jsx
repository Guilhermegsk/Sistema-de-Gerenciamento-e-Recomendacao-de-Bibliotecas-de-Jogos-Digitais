import { useState } from 'react'
import Icon from '../components/Icon'
import { GameGuides } from '../components/Guides'

export default function Guides({ games, onAdd, notify }) {
  const [selected, setSelected] = useState(null)
  const sorted = [...games].sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'))
  const game = games.find(item => item.id === selected) || sorted.find(item => item.status === 'Jogando') || sorted[0]
  return <>
    <div className="page-heading"><div><div className="eyebrow">UMA AJUDA NO CAMINHO</div><h1>Guias dos seus jogos<span className="heading-dot">.</span></h1><p>Escolha um jogo e encontre dicas, mapas e conquistas.</p></div></div>
    {game ? <section className="panel"><label className="guide-game">Jogo<select value={game.id} onChange={event => setSelected(event.target.value)}>{sorted.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      <GameGuides key={game.id} game={game} notify={notify} /></section>
      : <div className="empty-state"><Icon name="compass" size={42} /><h2>Nenhum jogo para consultar.</h2><p>Adicione um jogo à sua biblioteca para encontrar guias.</p><button className="button button-primary" onClick={onAdd}><Icon name="plus" size={17} />Adicionar jogo</button></div>}
  </>
}
