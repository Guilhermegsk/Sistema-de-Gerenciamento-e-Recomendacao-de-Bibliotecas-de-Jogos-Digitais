import { useCallback, useEffect, useRef, useState } from 'react'
import Icon from '../components/Icon'
import Modal from '../components/Modal'
import PlatformAccounts from '../components/PlatformAccounts'
import PlatformLogin from '../components/PlatformLogin'
import PlayStationLogin from '../components/PlayStationLogin'
import { ErrorState, LoadingState } from '../components/AsyncState'
import { api } from '../lib/api'
import { readSession } from '../lib/session'
import { authorizationTarget, clearPlatformAuthorization, rememberPlatformAuthorization, platformErrorMessage } from '../lib/platformAuthorization'

function mergeReports(...groups) {
  return [...new Map(groups.flat().map(report => [report.id, report])).values()]
    .sort((a, b) => Date.parse(b.at || b.startedAt) - Date.parse(a.at || a.startedAt)).slice(0, 20)
}

export default function Integrations({ games, userId, reloadGames, notify, onReport, latestReport, autoSyncing, onSyncComplete }) {
  const fileInput = useRef(null)
  const [platforms, setPlatforms] = useState([])
  const [connections, setConnections] = useState({})
  const [reports, setReports] = useState([])
  const [selectedReport, setSelectedReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [working, setWorking] = useState('')
  const [login, setLogin] = useState(null)
  const [unlinking, setUnlinking] = useState(null)
  const busy = Boolean(working) || autoSyncing
  const load = useCallback(async signal => {
    setLoading(true); setLoadError('')
    try {
      const [capabilities, links, history] = await Promise.all([api.platforms({ signal }), api.connections({ signal }), api.imports({ signal })])
      if (signal?.aborted) return
      setPlatforms(capabilities)
      setConnections(Object.fromEntries(links.map(link => [link.platform, link])))
      setReports(previous => mergeReports(previous, history))
      onReport(history[0] || null)
      setSelectedReport(previous => previous || history[0]?.id || null)
    } catch (failure) { if (!signal?.aborted) setLoadError(platformErrorMessage(failure, 'suas contas')) }
    finally { if (!signal?.aborted) setLoading(false) }
  }, [onReport])
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])
  useEffect(() => {
    if (!latestReport) return
    setReports(previous => mergeReports(previous, [latestReport]))
    setSelectedReport(latestReport.id)
    const controller = new AbortController()
    api.connections({ signal: controller.signal }).then(links => {
      if (!controller.signal.aborted) setConnections(Object.fromEntries(links.map(link => [link.platform, link])))
    }).catch(failure => { if (!controller.signal.aborted) setLoadError(platformErrorMessage(failure, 'suas contas')) })
    return () => controller.abort()
  }, [latestReport])
  function record(report) {
    setReports(previous => mergeReports(previous, [report]))
    setSelectedReport(report.id); onReport(report)
  }
  async function refreshLibrary() {
    try { await reloadGames() }
    catch (failure) { throw new Error(`A operação foi salva, mas não foi possível atualizar a biblioteca: ${failure.message} Recarregue a página para consultar os dados.`, { cause: failure }) }
  }
  async function importFile(event) {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return
    setError('')
    if (!/\.(csv|xlsx)$/i.test(file.name)) { setError('Selecione um arquivo CSV ou Excel (.xlsx).'); input.value = ''; return }
    if (file.size > 5 * 1024 * 1024) { setError('O arquivo deve ter até 5 MB.'); input.value = ''; return }
    setWorking('import')
    try {
      const result = await api.importFile(file)
      record(result); await refreshLibrary()
      notify(`Importação concluída: ${result.added} jogo(s) adicionado(s), ${result.rejected.length} rejeitado(s).`)
    } catch (failure) { setError(failure.message) }
    finally { setWorking(''); input.value = '' }
  }
  async function sync(platform) {
    setWorking(`sync:${platform}`); setError('')
    try {
      const result = await api.syncPlatform(platform)
      record(result)
      await Promise.all([refreshLibrary(), load()])
      onSyncComplete()
      notify(`${platform}: ${result.added} novo(s), ${result.updated} atualizado(s).`)
    } catch (failure) { setError(platformErrorMessage(failure, platform)); void load() }
    finally { setWorking('') }
  }
  async function connect(platform) {
    const method = platforms.find(item => item.platform === platform)?.authentication
    if (['browser', 'npsso'].includes(method)) { setError(''); setLogin({ platform, method }); return }
    setWorking(`authorize:${platform}`); setError(''); clearPlatformAuthorization()
    try {
      if (readSession()?.id !== userId) throw new Error('Sua sessão não pode ser mantida durante a autorização. Entre novamente e permita o armazenamento nesta aba.')
      const authorization = await api.authorizePlatform(platform)
      const destination = authorizationTarget(authorization.authorizationUrl)
      rememberPlatformAuthorization(platform, userId, authorization.expiresAt)
      window.location.assign(destination)
    } catch (failure) { clearPlatformAuthorization(); setError(platformErrorMessage(failure, platform)) }
    finally { setWorking('') }
  }
  async function platformConnected(platform) {
    setLogin(null)
    await sync(platform)
  }
  async function unlink() {
    const platform = unlinking
    setWorking('unlink'); setError('')
    try {
      await api.unlink(platform); await load(); setUnlinking(null)
      notify(`${platform} desconectada. Os jogos continuam na sua biblioteca.`)
    } catch (failure) { setError(platformErrorMessage(failure, platform)) }
    finally { setWorking('') }
  }
  async function downloadTemplate() {
    setWorking('template'); setError('')
    try {
      const blob = await api.importTemplate()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url; anchor.download = 'modelo-biblioteca-sgrbj.csv'; anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (failure) { setError(failure.message) }
    finally { setWorking('') }
  }
  const report = reports.find(item => item.id === selectedReport) || reports[0]
  return <>
    <div className="page-heading"><div><div className="eyebrow">CONECTE SEUS UNIVERSOS</div><h1>Uma só coleção<span className="heading-dot">.</span></h1><p>Entre nas suas plataformas e importe os jogos da sua conta.</p></div><button className="button button-secondary" disabled={busy || loading} onClick={() => load()}><Icon name="refresh" size={16} />Atualizar conexões</button></div>
    <div className="notice integrations-notice"><Icon name="link" /><span>Conecte sua conta e autorize o acesso na própria plataforma. Seus jogos disponíveis serão importados automaticamente depois da conexão. Você não precisa criar nem informar uma chave de API.</span></div>
    {error && !unlinking && <ErrorState message={error} inline />}
    {loading ? <LoadingState message="Consultando suas contas e importações…" /> : loadError ? <ErrorState message={loadError} onRetry={() => load()} /> : <PlatformAccounts platforms={platforms} connections={connections} games={games} busy={busy} working={working} onConnect={connect} onSync={sync} onUnlink={platform => { setError(''); setUnlinking(platform) }} />}
    <section className="panel import-panel"><div className="section-heading"><div><h2><Icon name="download" />Sua biblioteca também pode vir de uma planilha.</h2><p>Importe arquivos CSV ou Excel (.xlsx) de até 5 MB e 5.000 jogos.</p></div><button className="text-button" disabled={busy} onClick={downloadTemplate}><Icon name="download" size={16} />Baixar modelo CSV</button></div>
      <input type="file" ref={fileInput} accept=".csv,.xlsx" onChange={importFile} className="visually-hidden" tabIndex={-1} aria-label="Arquivo da biblioteca" disabled={busy} />
      <button className="upload-area" disabled={busy} onClick={() => fileInput.current?.click()}><span className="upload-icon"><Icon name="download" size={28} /></span><strong>{working === 'import' ? 'Importando sua planilha…' : 'Escolha sua planilha para importar'}</strong><span>CSV ou XLSX · A coluna “titulo” é obrigatória.</span><span className="button button-secondary">{working === 'import' ? 'Processando…' : 'Selecionar arquivo'}</span></button>
      <p className="import-help">O arquivo é processado neste navegador. Colunas opcionais: plataforma, genero, status, horas, duracao, prioridade e avaliacao. Registros duplicados ou inválidos aparecem no relatório. No Excel, utilize valores em vez de fórmulas.</p>
    </section>
    {report && <section className="panel import-report" aria-live="polite"><div className="section-heading"><div><h2>Resultado da importação</h2><p>{report.filename} · {report.status === 'COMPLETED' ? 'Concluída' : report.status === 'FAILED' ? 'Falhou' : 'Em processamento'}</p></div><span className="muted">{new Date(report.at || report.startedAt).toLocaleString('pt-BR')}</span></div>
      {reports.length > 1 && <label className="report-selector">Histórico de importações<select value={report.id} onChange={event => setSelectedReport(event.target.value)}>{reports.map(item => <option key={item.id} value={item.id}>{new Date(item.at || item.startedAt).toLocaleString('pt-BR')} · {item.filename}</option>)}</select></label>}
      <div className="import-totals"><div><strong>{report.total}</strong><span>Processados</span></div><div className="accent-icon"><strong>{report.added}</strong><span>Adicionados</span></div><div><strong>{report.updated}</strong><span>Atualizados</span></div><div><strong>{report.rejected.length}</strong><span>Rejeitados</span></div></div>
      {report.error && <div className="form-error">{report.error}</div>}
      {report.accepted.length > 0 && <p className="import-accepted"><Icon name="check" size={16} />{report.accepted.slice(0, 8).map(item => item.title).join(', ')}{report.accepted.length > 8 && ` e mais ${report.accepted.length - 8}`}</p>}
      {report.rejected.length > 0 && <div className="rejected-table"><table><thead><tr><th>Linha</th><th>Jogo</th><th>Motivo</th></tr></thead><tbody>{report.rejected.slice(0, 100).map((item, index) => <tr key={index}><td>{item.row}</td><td>{item.title || 'Sem título'}</td><td>{item.reason}</td></tr>)}</tbody></table>{report.rejected.length > 100 && <p>Mostrando os primeiros 100 registros rejeitados.</p>}</div>}
    </section>}
    {login?.method === 'browser' && <PlatformLogin platform={login.platform} onConnected={platformConnected} onClose={() => setLogin(null)} />}
    {login?.method === 'npsso' && <PlayStationLogin onConnected={platformConnected} onClose={() => setLogin(null)} />}
    {unlinking && <Modal title={`Desconectar ${unlinking}?`} onClose={() => { if (!busy) setUnlinking(null) }}><p className="description">Seus jogos e seu progresso serão preservados na biblioteca. Você poderá autorizar sua conta novamente quando quiser.</p>{error && <p className="form-error" role="alert">{error}</p>}<div className="modal-footer"><button className="button button-secondary" disabled={busy} onClick={() => setUnlinking(null)}>Cancelar</button><button className="button button-danger" disabled={busy} onClick={unlink}>Confirmar desconexão</button></div></Modal>}
  </>
}
