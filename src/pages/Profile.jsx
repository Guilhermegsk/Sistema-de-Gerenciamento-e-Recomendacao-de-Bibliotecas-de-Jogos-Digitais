import { useState } from 'react'
import Icon from '../components/Icon'
import { GENRES, PLATFORMS } from '../data/games'

export default function Profile({ profile, onSave, notify, onLogout, busy }) {
  const [draft, setDraft] = useState(profile)
  const [error, setError] = useState('')
  const genres = [...new Set([...GENRES, ...profile.genres])]
  function toggle(field, item) {
    setDraft(previous => ({ ...previous, [field]: previous[field].includes(item)
      ? previous[field].filter(value => value !== item) : [...previous[field], item] }))
  }
  async function submit(event) {
    event.preventDefault()
    if (draft.name.trim().length < 2) { setError('Informe um nome com pelo menos 2 caracteres.'); return }
    const values = { ...draft, name: draft.name.trim(), email: draft.email.trim() }
    for (const key of ['maxDuration', 'minRating', 'maxDifficulty']) {
      values[key] = draft[key] === '' || draft[key] == null ? null : Number(draft[key])
    }
    setError('')
    try { setDraft(await onSave(values)); notify('Perfil e preferências salvos.') }
    catch (failure) { setError(failure.message) }
  }
  const field = key => ({ value: draft[key] ?? '', onChange: event => setDraft(previous => ({ ...previous, [key]: event.target.value })) })
  return <>
    <div className="page-heading"><div><div className="eyebrow">CADA JOGADOR, UM UNIVERSO</div><h1>Do seu jeito<span className="heading-dot">.</span></h1><p>Seu perfil, seus gostos e a próxima aventura.</p></div><button className="button button-secondary" onClick={onLogout}><Icon name="logout" size={17} />Sair da conta</button></div>
    <form className="profile-layout" onSubmit={submit}>
      <section className="panel profile-summary"><div className="profile-avatar">{draft.name.split(' ').filter(Boolean).map(item => item[0]).slice(0, 2).join('')}</div><h2>{draft.name}</h2><p>{draft.email}</p><span className="demo-pill">Conta neste navegador</span><div className="profile-quote"><Icon name="gamepad" size={26} /><p>Há um jogo certo para cada momento.</p></div></section>
      <fieldset className="profile-fields form-fieldset" disabled={busy}>
        <section className="panel"><div className="panel-heading"><Icon name="user" /><h2>Seu perfil</h2></div><div className="form"><label>Nome<input name="name" required minLength={2} maxLength={80} {...field('name')} /></label><label>E-mail de contato<input name="email" type="email" required maxLength={120} {...field('email')} /></label><p className="field-help">Seu e-mail de acesso continua sendo {profile.loginEmail}.</p></div></section>
        <section className="panel"><div className="panel-heading"><Icon name="heart" /><h2>Seus gêneros favoritos</h2></div><p className="muted">Eles ajudam a encontrar jogos que combinam com você.</p><div className="preference-options">{genres.map(genre => <button className={draft.genres.includes(genre) ? 'selected' : ''} type="button" key={genre} onClick={() => toggle('genres', genre)} aria-pressed={draft.genres.includes(genre)}>{draft.genres.includes(genre) && <Icon name="check" size={15} />}{genre}</button>)}</div></section>
        <section className="panel"><div className="panel-heading"><Icon name="gamepad" /><h2>Onde você gosta de jogar?</h2></div><p className="muted">Escolha suas plataformas preferidas.</p><div className="preference-options">{PLATFORMS.map(platform => <button className={draft.platforms.includes(platform) ? 'selected' : ''} type="button" key={platform} onClick={() => toggle('platforms', platform)} aria-pressed={draft.platforms.includes(platform)}>{draft.platforms.includes(platform) && <Icon name="check" size={15} />}{platform}</button>)}</div></section>
        <section className="panel"><div className="panel-heading"><Icon name="filter" /><h2>Limites para recomendações</h2></div><p className="muted">Usados quando você não informar outros limites na seleção. Deixe em branco para remover uma preferência.</p><div className="form preference-limits"><label>Duração máxima (h)<input name="maxDuration" type="number" min="0.1" max="10000" step="any" {...field('maxDuration')} /></label><label>Avaliação mínima<input name="minRating" type="number" min="0" max="10" step="any" {...field('minRating')} /></label><label>Dificuldade máxima<select name="maxDifficulty" {...field('maxDifficulty')}><option value="">Sem limite</option>{[1, 2, 3, 4, 5].map(number => <option key={number} value={number}>{number} / 5</option>)}</select></label></div></section>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="profile-save"><span>Perfil e preferências da sua conta.</span><button className="button button-primary" type="submit"><Icon name="check" size={17} />{busy ? 'Salvando…' : 'Salvar alterações'}</button></div>
      </fieldset>
    </form>
  </>
}
