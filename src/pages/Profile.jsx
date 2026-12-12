import { useState } from 'react'
import Icon from '../components/Icon'
import { PreferenceLimits, PreferenceOptions } from '../components/Preferences'
import { GENRES, PLATFORMS } from '../data/games'
import { readLimits } from '../lib/preferences'

export default function Profile({ profile, onSave, notify, onLogout, busy }) {
  const [draft, setDraft] = useState(profile)
  const [error, setError] = useState('')
  const genres = [...new Set([...GENRES, ...profile.genres])]
  const change = patch => setDraft(previous => ({ ...previous, ...patch }))
  async function submit(event) {
    event.preventDefault()
    if (draft.name.trim().length < 2) { setError('Informe um nome com pelo menos 2 caracteres.'); return }
    const values = { ...draft, ...readLimits(draft), name: draft.name.trim(), email: draft.email.trim() }
    setError('')
    try { setDraft(await onSave(values)); notify('Perfil e preferências salvos.') }
    catch (failure) { setError(failure.message) }
  }
  const field = key => ({ value: draft[key] ?? '', onChange: event => change({ [key]: event.target.value }) })
  return <>
    <div className="page-heading"><div><div className="eyebrow">CADA JOGADOR, UM UNIVERSO</div><h1>Do seu jeito<span className="heading-dot">.</span></h1><p>Seu perfil, seus gostos e a próxima aventura.</p></div><button className="button button-secondary" onClick={onLogout}><Icon name="logout" size={17} />Sair da conta</button></div>
    <form className="profile-layout" onSubmit={submit}>
      <section className="panel profile-summary"><div className="profile-avatar">{draft.name.split(' ').filter(Boolean).map(item => item[0]).slice(0, 2).join('')}</div><h2>{draft.name}</h2><p>{draft.email}</p><span className="demo-pill">Conta neste navegador</span><div className="profile-quote"><Icon name="gamepad" size={26} /><p>Há um jogo certo para cada momento.</p></div></section>
      <fieldset className="profile-fields form-fieldset" disabled={busy}>
        <section className="panel"><div className="panel-heading"><Icon name="user" /><h2>Seu perfil</h2></div><div className="form"><label>Nome<input name="name" required minLength={2} maxLength={80} {...field('name')} /></label><label>E-mail de contato<input name="email" type="email" required maxLength={120} {...field('email')} /></label><p className="field-help">Seu e-mail de acesso continua sendo {profile.loginEmail}.</p></div></section>
        <section className="panel"><div className="panel-heading"><Icon name="heart" /><h2>Seus gêneros favoritos</h2></div><p className="muted">Eles ajudam a encontrar jogos que combinam com você.</p><PreferenceOptions label="Gêneros favoritos" options={genres} selected={draft.genres} onChange={value => change({ genres: value })} /></section>
        <section className="panel"><div className="panel-heading"><Icon name="gamepad" /><h2>Onde você gosta de jogar?</h2></div><p className="muted">Escolha suas plataformas preferidas.</p><PreferenceOptions label="Plataformas preferidas" options={PLATFORMS} selected={draft.platforms} onChange={platforms => change({ platforms })} /></section>
        <section className="panel"><div className="panel-heading"><Icon name="filter" /><h2>Limites para recomendações</h2></div><p className="muted">Usados quando você não informar outros limites na seleção. Deixe em branco para remover uma preferência.</p><PreferenceLimits values={draft} onChange={change} /></section>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="profile-save"><span>Perfil e preferências da sua conta.</span><button className="button button-primary" type="submit"><Icon name="check" size={17} />{busy ? 'Salvando…' : 'Salvar alterações'}</button></div>
      </fieldset>
    </form>
  </>
}
