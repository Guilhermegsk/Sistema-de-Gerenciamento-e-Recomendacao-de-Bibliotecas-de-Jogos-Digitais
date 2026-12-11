import { useState } from 'react'
import Icon from './Icon'
import Modal from './Modal'
import { api } from '../lib/api'
import { platformErrorMessage } from '../lib/platformAuthorization'

const SIGN_IN = 'https://www.playstation.com/pt-br/'
const SESSION = 'https://ca.account.sony.com/api/v1/ssocookie'

/** Aceita o código puro ou a resposta completa da página: {"npsso":"..."} */
export default function PlayStationLogin({ onConnected, onClose }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    const code = /(?:^|[^A-Za-z0-9_-])([A-Za-z0-9_-]{64})(?![A-Za-z0-9_-])/.exec(value)?.[1]
    if (!code) { setError('Não encontramos o código de 64 caracteres. Copie todo o conteúdo da página da Sony.'); return }
    setBusy(true); setError('')
    try { await api.connectPlayStation(code); setValue(''); onConnected() }
    catch (failure) { setError(platformErrorMessage(failure, 'PlayStation')); setBusy(false) }
  }
  return <Modal title="Entrar com PlayStation" onClose={() => { if (!busy) onClose() }}>
    <ol className="connection-steps">
      <li>Abra o <a href={SIGN_IN} target="_blank" rel="noreferrer">site oficial da PlayStation</a> e entre na sua conta.</li>
      <li>No mesmo navegador, abra a <a href={SESSION} target="_blank" rel="noreferrer">página da sua sessão na Sony</a>.</li>
      <li>Copie todo o texto que aparecer e cole abaixo. Seus jogos são importados em seguida.</li>
    </ol>
    <form className="form" onSubmit={submit}>
      <label>Código da sessão (NPSSO)<input type="password" value={value} onChange={event => setValue(event.target.value)} autoComplete="off" spellCheck={false} maxLength={2000} required disabled={busy} /></label>
      <p className="field-help">O código dá acesso à sua conta: não compartilhe com ninguém. O sgrbj não recebe sua senha; usa o código uma única vez e guarda a autorização criptografada neste navegador até você desconectar a conta.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-footer"><button className="button button-secondary" type="button" disabled={busy} onClick={onClose}>Cancelar</button><button className="button button-primary" type="submit" disabled={busy}><Icon name="link" size={16} />{busy ? 'Conectando…' : 'Conectar conta'}</button></div>
    </form>
  </Modal>
}
