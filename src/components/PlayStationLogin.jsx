import { useState } from 'react'
import Icon from './Icon'
import Modal from './Modal'
import { api } from '../lib/api'
import { platformErrorMessage } from '../lib/platformAuthorization'

const home = encodeURIComponent('https://www.playstation.com/pt-br/')
const SIGN_IN = `https://web.np.playstation.com/api/session/v1/signin?redirect_uri=${
  encodeURIComponent(`https://io.playstation.com/central/auth/login?postSignInURL=${home}&cancelURL=${home}`)}&smcid=web%3Apdc`
const SESSION = 'https://ca.account.sony.com/api/v1/ssocookie'
// As duas páginas usam a mesma janela.
const openWindow = url => window.open(url, 'sgrbj-playstation', 'popup,width=520,height=760')
/** Aceita a resposta completa da página, {"npsso":"..."}, ou o código puro. */
const findCode = text => /"npsso"\s*:\s*"([^"\s]{20,})"/.exec(text)?.[1] || /^\s*"?([^\s"{}<>;,:/]{40,})"?\s*$/.exec(text)?.[1]

/** No site publicado a Sony não permite ler a sessão automaticamente; o usuário copia o código exibido por ela. */
export default function PlayStationLogin({ onConnected, onClose }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function connect(text) {
    if (busy) return
    const code = findCode(text)
    if (!code) { setError('Não encontramos o código da sessão. Copie todo o conteúdo da página da Sony.'); return }
    setBusy(true); setError('')
    try { await api.connectPlayStation(code); setValue(''); onConnected('PlayStation') }
    catch (failure) { setError(platformErrorMessage(failure, 'PlayStation')); setBusy(false) }
  }
  async function paste() {
    let text
    try { text = await navigator.clipboard.readText() }
    catch { setError('O navegador não permitiu ler a área de transferência. Cole o código no campo abaixo.'); return }
    await connect(text)
  }
  return <Modal title="Entrar com PlayStation" onClose={() => { if (!busy) onClose() }}>
    <ol className="connection-steps login-steps">
      <li><span>Entre na sua conta na janela oficial da Sony.</span><button className="button button-secondary" type="button" disabled={busy} onClick={() => openWindow(SIGN_IN)}><Icon name="link" size={15} />Abrir login da Sony</button></li>
      <li><span>Depois de entrar, veja o código da sua sessão e copie todo o texto da página.</span><button className="button button-secondary" type="button" disabled={busy} onClick={() => openWindow(SESSION)}>Já entrei, mostrar código</button></li>
      <li><span>Volte aqui. A conta conecta e os jogos são importados.</span><button className="button button-primary" type="button" disabled={busy} onClick={paste}>{busy ? 'Conectando…' : 'Colar e conectar'}</button></li>
    </ol>
    <form className="form" onSubmit={event => { event.preventDefault(); void connect(value) }}>
      <label>Ou cole aqui o código da sessão (NPSSO)<input type="password" value={value} onChange={event => {
        setValue(event.target.value)
      }} onPaste={event => {
        const text = event.clipboardData.getData('text')
        if (findCode(text)) { event.preventDefault(); setValue(text); void connect(text) }
      }} autoComplete="off" spellCheck={false} maxLength={2000} disabled={busy} /></label>
      <p className="field-help">O código dá acesso à sua conta: não compartilhe com ninguém. O sgrbj não recebe sua senha; usa o código uma única vez e guarda a autorização criptografada neste navegador até você desconectar a conta.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  </Modal>
}
