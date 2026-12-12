import { useCallback, useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import Roadmap from './Roadmap'
import { ErrorState, LoadingState } from './AsyncState'
import { api } from '../lib/api'

const steamGuide = url => /^https:\/\/steamcommunity\.com\/sharedfiles\/filedetails\/\?id=([0-9]{1,20})$/.exec(url)?.[1] || null
/** Sites sem consulta automática: abrem a própria pesquisa em outra aba. */
const otherSites = title => [
  ['PSNProfiles', `https://psnprofiles.com/search/guides?q=${encodeURIComponent(title)}`],
  ['StrategyWiki', `https://strategywiki.org/w/index.php?search=${encodeURIComponent(title)}`],
  ['YouTube', `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} guia`)}`],
]
const tags = { b: 'strong', i: 'em', u: 'u', s: 's', li: 'li', ul: 'ul', ol: 'ol', quote: 'blockquote', td: 'td', th: 'th', tr: 'tr' }
const allowedChildren = { ul: ['li'], ol: ['li'], table: ['tr'], tr: ['th', 'td'] }

/** Monta o texto do guia a partir dos tipos conhecidos enviados por /api/guides. */
function GuideContent({ nodes, parent }) {
  const allowed = allowedChildren[parent]
  return nodes.filter(node => !allowed || allowed.includes(node.t)).map((node, index) => {
    if (typeof node === 'string') return node
    if (node.t === 'br') return <br key={index} />
    if (node.t === 'hr') return <hr key={index} />
    if (node.t === 'img') return <img key={index} src={node.src} alt="" loading="lazy" referrerPolicy="no-referrer" />
    const content = <GuideContent nodes={node.c} parent={node.t} />
    if (node.t === 'a') return <a key={index} href={node.href} target="_blank" rel="noreferrer">{content}</a>
    if (node.t === 'h') return <div key={index} className="guide-heading">{content}</div>
    if (node.t === 'code') return <div key={index} className="guide-code">{content}</div>
    if (node.t === 'spoiler') return <Spoiler key={index}>{content}</Spoiler>
    if (node.t === 'table') return <div key={index} className="guide-table"><table><tbody>{content}</tbody></table></div>
    const Tag = tags[node.t] || 'span'
    return <Tag key={index}>{content}</Tag>
  })
}
function Spoiler({ children }) {
  const [open, setOpen] = useState(false)
  return open ? <span className="guide-spoiler">{children}</span> : <button type="button" className="text-button" onClick={() => setOpen(true)}>Mostrar spoiler</button>
}

function GuideReader({ id, onBack, onSave, saved, busy }) {
  const [guide, setGuide] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const back = useRef(null)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    api.readGuide(id, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setGuide(result) })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message) })
    return () => controller.abort()
  }, [id, attempt])
  useEffect(() => back.current?.focus(), [])
  return <div className="guide-reader">
    <div className="guide-toolbar"><button ref={back} className="button button-secondary" type="button" onClick={onBack}>Voltar aos guias</button>
      <a className="button button-secondary" href={`https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`} target="_blank" rel="noreferrer"><Icon name="link" size={16} />Abrir na Steam</a>
      {guide && <button className="button button-primary" type="button" disabled={busy || saved} onClick={() => onSave(guide)}><Icon name={saved ? 'check' : 'plus'} size={16} />{saved ? 'Guia salvo' : 'Salvar nos meus guias'}</button>}</div>
    {error ? <ErrorState message={error} onRetry={() => setAttempt(value => value + 1)} inline /> : !guide ? <LoadingState message="Abrindo guia…" /> : <article>
      <h3>{guide.title}</h3><p className="muted">Por {guide.author || 'autor não informado'} · Comunidade Steam</p>
      {guide.sections.map((section, index) => <details key={index} className="guide-section" open={index === 0}>
        <summary>{section.title || `Parte ${index + 1}`}</summary><div className="guide-body"><GuideContent nodes={section.content} /></div>
      </details>)}
      {!guide.sections.length && <div className="inline-empty">Este guia não tem texto. Abra na Steam para ver o conteúdo original.</div>}
    </article>}
  </div>
}

function SavedGuide({ guide, busy, onRead, onRemove }) {
  const [confirming, setConfirming] = useState(false)
  const steam = steamGuide(guide.url)
  const content = <><span className="guide-icon"><Icon name="library" size={24} /></span><span><strong>{guide.title}</strong><span>{guide.source}</span></span><Icon name={steam ? 'chevron' : 'link'} /></>
  return <div className="saved-guide">
    {steam ? <button type="button" className="guide-link" onClick={() => onRead(steam)}>{content}</button> : <a className="guide-link" href={guide.url} target="_blank" rel="noreferrer">{content}</a>}
    <button className="icon-button danger-button" disabled={busy} aria-label={`Remover guia ${guide.title}`} onClick={() => setConfirming(true)}><Icon name="trash" size={18} /></button>
    {confirming && <div className="confirmation"><p>Remover este guia da sua conta?</p><div className="button-row"><button className="button button-secondary" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</button><button className="button button-danger" disabled={busy} onClick={() => onRemove(guide.id)}>Confirmar remoção do guia</button></div></div>}
  </div>
}

function GuideResults({ found, language, onRead, onAllLanguages }) {
  if (found.restricted) return <div className="notice"><Icon name="info" /><span>{found.message}</span></div>
  if (!found.appId) return <div className="inline-empty">Este jogo não foi encontrado na Steam. Procure nos sites abaixo.</div>
  if (!found.items.length) return <div className="inline-empty">{language === 'pt'
    ? <>Nenhum guia encontrado em português. <button type="button" className="text-button" onClick={onAllLanguages}>Ver em todos os idiomas</button></> : 'Nenhum guia encontrado.'}</div>
  return <div className="guide-results">{found.items.map(guide => <button type="button" key={guide.id} className="guide-result" onClick={() => onRead(guide.id)}>
    {guide.image ? <img src={guide.image} alt="" loading="lazy" /> : <span className="guide-icon"><Icon name="library" size={24} /></span>}
    <span><strong>{guide.title}</strong><span>{[guide.author && `Por ${guide.author}`, guide.stars && `${guide.stars} de 5 estrelas`].filter(Boolean).join(' · ')}</span><span className="guide-summary">{guide.description}</span></span>
  </button>)}</div>
}

export function GameGuides({ game, notify }) {
  const { id, appId, title } = game
  const [saved, setSaved] = useState([])
  const [found, setFound] = useState(null)
  const [filters, setFilters] = useState({ search: '', language: 'pt' })
  const [attempt, setAttempt] = useState(0)
  const [searchError, setSearchError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(null)
  const load = useCallback(async () => {
    try { setSaved((await api.guides(id)).items) } catch (failure) { setError(failure.message) }
  }, [id])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    const controller = new AbortController()
    setFound(null); setSearchError('')
    api.searchGuides({ appId, title, ...filters }, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setFound(result) })
      .catch(failure => { if (!controller.signal.aborted) setSearchError(failure.message) })
    return () => controller.abort()
  }, [appId, title, filters, attempt])

  async function run(action, message) {
    setBusy(true); setError('')
    try { await action(); await load(); notify(message); return true }
    catch (failure) { setError(failure.message); return false }
    finally { setBusy(false) }
  }
  const filter = patch => setFilters(previous => ({ ...previous, ...patch }))
  const save = guide => run(() => api.addGuide(id, { title: guide.title, url: guide.url, source: 'Comunidade Steam' }), 'Guia adicionado à sua conta.')
  async function add(event) {
    event.preventDefault()
    const form = event.currentTarget
    if (await run(() => api.addGuide(id, Object.fromEntries(new FormData(form))), 'Guia adicionado à sua conta.')) form.reset()
  }
  if (reading) return <div className="detail-content">
    {error && <ErrorState message={error} inline />}
    <GuideReader id={reading} busy={busy} saved={saved.some(guide => steamGuide(guide.url) === reading)} onSave={save} onBack={() => setReading(null)} />
  </div>

  const community = found?.appId || appId
  return <div className="detail-content">
    <h3>Guias de {title}</h3>
    <Roadmap game={game} />
    {error && <ErrorState message={error} inline />}
    {saved.length > 0 && <section className="guide-saved"><h4>Seus guias salvos</h4>{saved.map(guide => <SavedGuide key={guide.id} guide={guide} busy={busy} onRead={setReading}
      onRemove={guideId => run(() => api.removeGuide(guideId), 'Guia removido.')} />)}</section>}
    <section className="guide-community"><h4>Guias da comunidade Steam</h4><p className="muted">Os mais bem avaliados, para ler aqui mesmo.</p></section>
    <form className="guide-search" onSubmit={event => { event.preventDefault(); filter({ search: new FormData(event.currentTarget).get('search').trim() }) }}>
      <input name="search" defaultValue={filters.search} aria-label="Pesquisar nos guias" placeholder="Ex.: conquistas, mapa, final…" maxLength={100} />
      <select aria-label="Idioma dos guias" value={filters.language} onChange={event => filter({ language: event.target.value })}><option value="pt">Em português</option><option value="all">Todos os idiomas</option></select>
      <button className="button button-secondary" type="submit"><Icon name="search" size={16} />Pesquisar</button>
    </form>
    {searchError ? <ErrorState message={searchError} onRetry={() => setAttempt(value => value + 1)} inline /> : !found ? <LoadingState message="Consultando guias…" />
      : <GuideResults found={found} language={filters.language} onRead={setReading} onAllLanguages={() => filter({ language: 'all' })} />}
    <section className="guide-sites"><h4>Procurar em outros sites</h4><div className="button-row">
      {community && <a className="button button-secondary" href={`https://steamcommunity.com/app/${community}/guides/`} target="_blank" rel="noreferrer">Comunidade Steam</a>}
      {otherSites(title).map(([name, url]) => <a key={name} className="button button-secondary" href={url} target="_blank" rel="noreferrer">{name}</a>)}</div></section>
    <details className="guide-manual"><summary>Adicionar um link manualmente</summary>
      <form className="form guide-form" onSubmit={add}><fieldset disabled={busy} className="form-fieldset"><label>Título do guia<input name="title" required maxLength={200} /></label><label>URL do guia<input name="url" type="url" pattern="https?://.*" maxLength={2048} placeholder="https://…" required /></label><label>Fonte<input name="source" required maxLength={200} defaultValue="Pessoal" /></label></fieldset><button className="button button-primary" type="submit" disabled={busy}><Icon name="plus" size={17} />{busy ? 'Salvando…' : 'Salvar guia'}</button></form>
    </details>
  </div>
}
