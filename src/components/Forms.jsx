import { useState } from 'react'
import Modal from './Modal'
import Icon from './Icon'
import { GENRES, PLATFORMS, STATUSES, normalize } from '../data/games'
import { api } from '../lib/api'

export function GameEditor({ games = [], game, onSave, onCancel }) {
  const [error, setError] = useState('')
  const [fields, setFields] = useState([])
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values = Object.fromEntries(form)
    const title = values.title.trim()
    const platforms = form.getAll('platform')
    if (!title) { setError('Informe o nome do jogo.'); return }
    if (!platforms.length) { setError('Escolha pelo menos uma plataforma.'); return }
    if (games.some(item => item.id !== game?.id && normalize(item.title) === normalize(title))) {
      setError('Este jogo já está na sua biblioteca.'); return
    }
    const genres = [...new Set(values.genres.split(',').map(item => item.trim()).filter(Boolean))]
    if (genres.length > 20 || genres.some(item => item.length > 80)) { setError('Use até 20 gêneros, com no máximo 80 caracteres cada.'); return }
    const payload = {
      title, genres, platforms, status: values.status, hours: Number(values.hours),
      backlog: form.has('backlog'), description: values.description.trim(), developer: values.developer.trim(),
      ...(game ? {} : { favorite: false, priority: 'Média' }),
    }
    for (const key of ['duration', 'rating', 'difficulty', 'appId']) {
      if (values[key] !== '') payload[key] = Number(values[key])
    }
    if (values.image.trim()) payload.image = values.image.trim()
    setBusy(true); setError(''); setFields([])
    try { await onSave(payload) }
    catch (failure) { setError(failure.message); setFields(failure.fields || []) }
    finally { setBusy(false) }
  }
  return <form className="form" onSubmit={submit}>
    <fieldset disabled={busy} className="form-fieldset">
      <label>Nome do jogo<input name="title" defaultValue={game?.title || ''} placeholder="Como se chama sua próxima aventura?" maxLength={120} required autoFocus /></label>
      <fieldset className="platform-options"><legend>Plataformas</legend>{PLATFORMS.map(platform => <label className="checkbox-label" key={platform}><input type="checkbox" name="platform" value={platform} defaultChecked={game ? game.platforms.includes(platform) : platform === 'Manual'} />{platform}</label>)}</fieldset>
      <label>Gêneros<input name="genres" defaultValue={game?.genres.join(', ') || ''} list="genre-suggestions" placeholder="Ex.: RPG, Aventura" maxLength={1600} /><datalist id="genre-suggestions">{GENRES.map(genre => <option key={genre} value={genre} />)}</datalist></label>
      <label>Status<select name="status" defaultValue={game?.status || 'Não iniciado'}>{STATUSES.map(status => <option key={status}>{status}</option>)}</select></label>
      <div className="form-grid"><label>Duração estimada (h)<input name="duration" type="number" min="0.1" max="10000" step="any" defaultValue={game?.duration ?? ''} placeholder="Não informada" /></label><label>Tempo jogado (h)<input name="hours" type="number" min="0" max="100000" step="any" defaultValue={game?.hours ?? 0} required /></label></div>
      <div className="form-grid"><label>Avaliação (0 a 10)<input name="rating" type="number" min="0" max="10" step="any" defaultValue={game?.rating ?? ''} placeholder="Necessária para recomendações" /></label><label>Dificuldade<select name="difficulty" defaultValue={game?.difficulty ?? ''}><option value="">Não informada</option>{[1, 2, 3, 4, 5].map(number => <option key={number} value={number}>{number} / 5</option>)}</select></label></div>
      <label>Desenvolvedora<input name="developer" maxLength={200} defaultValue={game?.developer || ''} placeholder="Opcional" /></label>
      <div className="form-grid"><label>Steam App ID<input name="appId" type="number" min="1" step="1" defaultValue={game?.appId ?? ''} placeholder="Opcional, ex.: 620" /></label><label>URL da capa<input name="image" type="url" pattern="https?://.*" maxLength={2048} defaultValue={game?.image || ''} placeholder="https://…" /></label></div>
      <label>Descrição<textarea name="description" rows="3" maxLength={5000} defaultValue={game?.description || ''} placeholder="Uma nota sobre o jogo…" /></label>
      <label className="checkbox-label"><input type="checkbox" name="backlog" defaultChecked={game?.backlog ?? true} />Manter no meu backlog</label>
      <p className="field-help">{game ? 'Campos numéricos e URL vazios preservam os valores registrados. ' : 'Metadados desconhecidos podem ficar em branco. '}Informe uma avaliação para o jogo participar das recomendações.</p>
    </fieldset>
    {error && <div className="form-error" role="alert">{error}{fields.length > 0 && <ul>{fields.map((field, index) => <li key={index}>{field.field}: {field.message}</li>)}</ul>}</div>}
    <div className="modal-footer"><button className="button button-secondary" type="button" disabled={busy} onClick={onCancel}>Cancelar</button><button className="button button-primary" type="submit" disabled={busy}><Icon name={game ? 'check' : 'plus'} />{busy ? 'Salvando…' : game ? 'Salvar jogo' : 'Adicionar à biblioteca'}</button></div>
  </form>
}

export function AddGameForm({ games, onAdd, onClose }) {
  return <Modal title="Adicionar um jogo" onClose={onClose}>
    <p className="modal-subtitle">Mais uma história para sua coleção.</p>
    <GameEditor games={games} onSave={async values => { await onAdd(values); onClose() }} onCancel={onClose} />
  </Modal>
}

export function AuthScreen({ onSession, message }) {
  const [register, setRegister] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState('')
  async function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    if (register && values.password !== values.confirm) { setError('As senhas não coincidem.'); return }
    if (register && values.name.trim().length < 2) { setError('Informe um nome com pelo menos 2 caracteres.'); return }
    values.email = values.email.trim()
    if (register) values.name = values.name.trim()
    setBusy(true); setError('')
    try {
      if (register) { await api.register(values); setCreated(values.email); setRegister(false) }
      else onSession(await api.login(values))
    }
    catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }
  return <div className="auth-screen">
    <div className="auth-art"><div className="brand"><span className="brand-mark"><Icon name="gamepad" size={26} /></span>sgrbj<span className="brand-period">.</span></div><div><div className="eyebrow">SUA BIBLIOTECA. SUAS HISTÓRIAS.</div><h1>O próximo grande jogo<br />já é seu.</h1><p>Todos os seus jogos em um lugar.<br />Encontre a próxima aventura na sua coleção.</p></div><span className="auth-caption">Sistema de gerenciamento e recomendação de bibliotecas de jogos digitais</span></div>
    <div className="auth-form-wrap"><div className="auth-form"><span className="demo-pill"><Icon name="gamepad" size={15} />SUA CONTA SGRBJ</span><h2>{register ? 'Sua próxima fase começa aqui.' : 'Bom ter você de volta.'}</h2><p className="muted">{register ? 'Crie sua conta e comece a organizar sua coleção.' : 'Entre na sua conta para continuar.'}</p>
      {(created && !register ? <div className="notice" role="status">Conta criada com sucesso. Entre com seu e-mail e senha.</div> : message && <div className="notice" role="status">{message}</div>)}
      <form className="form" onSubmit={submit} key={String(register)}><fieldset disabled={busy} className="form-fieldset">
        {register && <label>Seu nome<input name="name" autoComplete="name" required minLength={2} maxLength={80} /></label>}
        <label>E-mail<input name="email" type="email" defaultValue={register ? '' : created} autoComplete="email" required maxLength={120} /></label>
        <label>Senha<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={8} required placeholder="Pelo menos 8 caracteres" maxLength={128} /></label>
        {register && <label>Confirmar senha<input name="confirm" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label>}
      </fieldset>{error && <p className="form-error" role="alert">{error}</p>}<button className="button button-primary full-width" type="submit" disabled={busy}>{busy ? 'Aguarde…' : register ? 'Criar conta' : 'Entrar'}</button></form>
      <p className="auth-switch">{register ? 'Já tem uma conta?' : 'Ainda não tem uma conta?'} <button className="text-button" disabled={busy} onClick={() => { setRegister(!register); setError('') }}>{register ? 'Entrar' : 'Cadastre-se'}</button></p>
      <p className="auth-notice">Seus jogos e preferências ficam salvos neste navegador. Depois de entrar, conecte suas plataformas para importar os jogos da sua conta.</p>
    </div></div>
  </div>
}
