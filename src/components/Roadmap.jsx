import { useEffect, useState } from 'react'
import Icon from './Icon'
import { ErrorState, LoadingState } from './AsyncState'
import { api } from '../lib/api'

const GRADES = [['platinum', 'platina'], ['gold', 'ouro'], ['silver', 'prata'], ['bronze', 'bronze']]
const decimal = value => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
const range = ({ min, max }) => min === max ? decimal(min) : `${decimal(min)} a ${decimal(max)}`

/** Contagem e raridade que a própria plataforma informou na última sincronização. */
function platformFacts(progress) {
  const items = progress?.available ? progress.items : []
  const grades = Object.fromEntries(GRADES.map(([grade]) => [grade, items.filter(item => item.type === grade.toUpperCase()).length]))
  const rated = items.filter(item => item.rarity != null)
  return {
    total: progress?.available ? progress.totalAchievements : null,
    grades: Object.values(grades).some(Boolean) ? grades : null,
    platinum: rated.find(item => item.type === 'PLATINUM') || null,
    rarest: rated.reduce((rarest, item) => !rarest || item.rarity < rarest.rarity ? item : rarest, null),
  }
}

/** Resumo do que é preciso para a platina ou o 100%: site de guias somado aos dados da plataforma. */
export default function Roadmap({ game }) {
  const { id, title } = game
  const [guide, setGuide] = useState(null)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const current = action => value => { if (!controller.signal.aborted) action(value) }
    setGuide(null); setError('')
    api.roadmap(title, { signal: controller.signal }).then(current(setGuide)).catch(current(failure => setError(failure.message)))
    api.gameAchievements(id).then(current(setProgress)).catch(() => {}) // complemento: o guia aparece mesmo sem ele
    return () => controller.abort()
  }, [id, title, attempt])

  const own = platformFacts(progress), sheet = guide?.sheet
  const grades = own.grades || sheet?.grades, total = own.total || sheet?.total
  const rare = own.platinum || own.rarest
  const facts = [
    sheet?.difficulty && ['star', `${range(sheet.difficulty)} / 10`, 'Dificuldade da platina'],
    sheet?.hours && ['clock', `${range(sheet.hours)}${sheet.hours.more ? '+' : ''} h`, 'Tempo estimado'],
    total > 0 && ['trophy', total, grades ? GRADES.filter(([grade]) => grades[grade]).map(([grade, name]) => `${grades[grade]} ${name}`).join(' · ') : 'Conquistas'],
    sheet?.missable != null && ['info', sheet.missable || 'Nenhum', 'Troféus perdíveis'],
    sheet?.online != null && ['link', sheet.online || 'Nenhum', 'Troféus online'],
    sheet?.playthroughs && ['refresh', sheet.playthroughs, 'Jogadas necessárias'],
    sheet?.difficultyMatters != null && ['settings', sheet.difficultyMatters ? 'Sim' : 'Não', 'Nível de dificuldade importa'],
    rare && ['chart', `${decimal(rare.rarity)}%`, own.platinum ? 'Jogadores com a platina' : `Mais rara: ${rare.name}`],
  ].filter(Boolean)

  return <section className="roadmap" aria-label="Ficha da platina">
    <h4>Ficha da platina</h4>
    {error ? <ErrorState message={error} onRetry={() => setAttempt(value => value + 1)} inline /> : !guide && <LoadingState message="Consultando ficha…" />}
    {facts.length > 0 && <dl className="roadmap-facts">{facts.map(([icon, value, label]) => <div key={label}><Icon name={icon} size={18} /><dd>{value}</dd><dt>{label}</dt></div>)}</dl>}
    {sheet?.notes.length > 0 && <details className="roadmap-notes"><summary>Observações do guia (em inglês)</summary><ul>{sheet.notes.map(note => <li key={note.label}><strong>{note.label}:</strong> <span lang="en">{note.text}</span></li>)}</ul></details>}
    {guide?.found ? <>
      {!sheet && <p className="muted">O PowerPyx tem um guia deste jogo, mas sem a ficha resumida.</p>}
      <a className="button button-primary" href={guide.url} target="_blank" rel="noreferrer"><Icon name="link" size={16} />Ver guia completo no {guide.source}</a>
      {sheet && <p className="field-help">Estimativas do {guide.source} para {guide.title} no PlayStation. Em outras plataformas, a lista pode ser diferente.</p>}
    </> : guide && <p className="muted">O PowerPyx ainda não tem um guia com este nome.</p>}
  </section>
}
