import { useState } from 'react'
import Icon from './Icon'
import Modal from './Modal'
import { GENRES, PLATFORMS } from '../data/games'
import { readLimits } from '../lib/preferences'

/** Lista de opções em que várias podem ser marcadas. */
export function PreferenceOptions({ label, options, selected, onChange }) {
  return <div className="preference-options" role="group" aria-label={label}>{options.map(option => {
    const active = selected.includes(option)
    return <button className={active ? 'selected' : ''} type="button" key={option} aria-pressed={active}
      onClick={() => onChange(active ? selected.filter(value => value !== option) : [...selected, option])}>{active && <Icon name="check" size={15} />}{option}</button>
  })}</div>
}

export function PreferenceLimits({ values, onChange }) {
  const field = key => ({ name: key, value: values[key] ?? '', onChange: event => onChange({ [key]: event.target.value }) })
  return <div className="form preference-limits">
    <label>Duração máxima (h)<input type="number" min="0.1" max="10000" step="any" {...field('maxDuration')} /></label>
    <label>Avaliação mínima<input type="number" min="0" max="10" step="any" {...field('minRating')} /></label>
    <label>Dificuldade máxima<select {...field('maxDifficulty')}><option value="">Sem limite</option>{[1, 2, 3, 4, 5].map(number => <option key={number} value={number}>{number} / 5</option>)}</select></label>
  </div>
}

/** Primeiro acesso: bloqueia a aplicação até que as preferências sejam salvas e informa onde alterá-las. */
export function PreferencesSetup({ profile, onSave, onFinish }) {
  const [draft, setDraft] = useState(profile)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const change = patch => setDraft(previous => ({ ...previous, ...patch }))
  async function submit(event) {
    event.preventDefault()
    if (!draft.genres.length) { setError('Escolha pelo menos um gênero favorito.'); return }
    if (!draft.platforms.length) { setError('Escolha pelo menos uma plataforma.'); return }
    setBusy(true); setError('')
    try { await onSave({ ...draft, ...readLimits(draft) }); setSaved(true) }
    catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }
  if (saved) return <Modal key="saved" title="Preferências salvas!" onClose={onFinish}>
    <div role="status"><p className="modal-subtitle">Tudo pronto para encontrar seu próximo jogo. Quando quiser mudar suas escolhas, abra <strong>Perfil e preferências</strong> no menu principal.</p></div>
    <div className="modal-footer"><button className="button button-primary" type="button" onClick={onFinish}>Entendi, começar</button></div>
  </Modal>
  return <Modal key="setup" title="Conte do que você gosta" wide>
    <p className="modal-subtitle">Antes de começar, informe suas preferências. Elas são usadas para recomendar seu próximo jogo.</p>
    <form className="preferences-setup" onSubmit={submit}>
      <fieldset className="form-fieldset" disabled={busy}>
        <section><h3>Seus gêneros favoritos</h3><PreferenceOptions label="Gêneros favoritos" options={GENRES} selected={draft.genres} onChange={genres => change({ genres })} /></section>
        <section><h3>Onde você gosta de jogar?</h3><PreferenceOptions label="Plataformas preferidas" options={PLATFORMS} selected={draft.platforms} onChange={platforms => change({ platforms })} /></section>
        <section><h3>Limites para recomendações <span className="optional">(opcional)</span></h3><PreferenceLimits values={draft} onChange={change} /></section>
      </fieldset>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="modal-footer"><button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar preferências'}</button></div>
    </form>
  </Modal>
}
