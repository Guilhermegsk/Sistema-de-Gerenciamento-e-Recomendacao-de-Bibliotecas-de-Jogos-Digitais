import { useCallback, useEffect, useRef, useState } from 'react'
import Icon from './components/Icon'
import GameDetails from './components/GameDetails'
import { AddGameForm, AuthScreen } from './components/Forms'
import { PreferencesSetup } from './components/Preferences'
import { ErrorState, LoadingState } from './components/AsyncState'
import Dashboard from './pages/Dashboard'
import Library from './pages/Library'
import Backlog from './pages/Backlog'
import Recommendations from './pages/Recommendations'
import Integrations from './pages/Integrations'
import Profile from './pages/Profile'
import Achievements from './pages/Achievements'
import Guides from './pages/Guides'
import { api } from './lib/api'
import { clearSession, readSession, saveSession } from './lib/session'
import { useLibrary } from './lib/useLibrary'
import { useAchievementSync } from './lib/useAchievementSync'
import { usePlatformSync } from './lib/usePlatformSync'
import './App.css'

const navigation = [
  { id: 'inicio', label: 'Visão geral', icon: 'grid' },
  { id: 'biblioteca', label: 'Minha biblioteca', icon: 'library' },
  { id: 'backlog', label: 'Meu backlog', icon: 'list' },
  { id: 'recomendacoes', label: 'Recomendações', icon: 'sparkles' },
  { id: 'favoritos', label: 'Favoritos', icon: 'heart' },
  { id: 'conquistas', label: 'Conquistas', icon: 'trophy' },
  { id: 'guias', label: 'Guias', icon: 'compass' },
]
const extraNavigation = [
  { id: 'plataformas', label: 'Plataformas', icon: 'link' },
  { id: 'perfil', label: 'Perfil e preferências', icon: 'settings' },
]
const pages = [...navigation, ...extraNavigation]
function currentPage() {
  const page = location.hash.replace('#/', '')
  return pages.some(item => item.id === page) ? page : 'inicio'
}

function Workspace({ session, onLogout, refreshOnLogin }) {
  const data = useLibrary()
  const profile = data.profile || { name: session.name, email: session.email, genres: [], platforms: [] }
  const [page, setPage] = useState(currentPage)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 760px)').matches)
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState(null)
  const [toast, setToast] = useState('')
  const [actionError, setActionError] = useState('')
  const [notifications, setNotifications] = useState(false)
  const [importReport, setImportReport] = useState(null)
  const recordReport = useCallback(report => {
    if (!report) return
    setImportReport(previous => !previous || Date.parse(report.at || report.startedAt) >= Date.parse(previous.at || previous.startedAt) ? report : previous)
  }, [])
  const platformSync = usePlatformSync({
    userId: session.id, enabled: !data.loading && !data.error, refreshOnLogin,
    reloadGames: data.reloadGames, onReport: recordReport, notify: setToast,
  })
  const pendingAchievements = useAchievementSync({
    enabled: !data.loading && !data.error && !platformSync.working, revision: importReport?.id,
    onProgress: data.recordProgress, reloadGames: data.reloadGames,
  })
  const searchRef = useRef(null)
  const mainRef = useRef(null)
  const initials = profile.name.split(' ').filter(Boolean).map(item => item[0]).slice(0, 2).join('')
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)')
    const change = event => setCompact(event.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  useEffect(() => {
    if (!mobileOpen || !compact) return
    const sidebar = document.querySelector('.sidebar')
    sidebar.querySelector('a[aria-current]')?.focus()
    const trap = event => {
      if (event.key === 'Escape') { setMobileOpen(false); document.querySelector('.mobile-menu')?.focus() }
      if (event.key !== 'Tab') return
      const controls = [...sidebar.querySelectorAll('a, button')]
      const first = controls[0], last = controls.at(-1)
      if (event.shiftKey && (document.activeElement === first || !sidebar.contains(document.activeElement))) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && (document.activeElement === last || !sidebar.contains(document.activeElement))) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', trap)
    return () => document.removeEventListener('keydown', trap)
  }, [mobileOpen, compact])
  useEffect(() => {
    const change = () => {
      setPage(currentPage()); setMobileOpen(false); setNotifications(false); setActionError('')
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
    const shortcut = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !compact) {
        event.preventDefault(); searchRef.current?.focus()
      }
    }
    window.addEventListener('hashchange', change)
    window.addEventListener('keydown', shortcut)
    return () => { window.removeEventListener('hashchange', change); window.removeEventListener('keydown', shortcut) }
  }, [compact])
  useEffect(() => { document.title = `${pages.find(item => item.id === page)?.label || 'Visão geral'} · sgrbj` }, [page])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4200)
    return () => clearTimeout(timer)
  }, [toast])
  function navigate(next) {
    if (page === next) { setMobileOpen(false); setNotifications(false); return }
    location.hash = `/${next}`
  }
  async function favorite(game) {
    if (data.pending) return
    setActionError('')
    try {
      await data.updateGame(game.id, { favorite: !game.favorite })
      setToast(game.favorite ? 'Jogo removido dos favoritos.' : 'Jogo adicionado aos favoritos.')
    } catch (error) { setActionError(error.message) }
  }
  async function add(game) {
    await data.addGame(game)
    setToast(`${game.title} adicionado à biblioteca.`)
  }
  async function remove(id) {
    await data.removeGame(id)
    setToast('Jogo removido da biblioteca.')
  }
  const selectedGame = modal?.type === 'details' ? data.games.find(game => game.id === modal.id) : null
  const common = {
    games: data.games, profile, busy: data.pending || platformSync.working,
    onOpen: game => setModal({ type: 'details', id: game.id }), onFavorite: favorite,
    onAdd: () => setModal({ type: 'add' }), navigate, notify: setToast, onUpdate: data.updateGame,
  }
  return <div className="app-shell">
    <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); mainRef.current?.focus() }}>Pular para o conteúdo</a>
    {mobileOpen && <button className="sidebar-backdrop" aria-label="Fechar menu" onClick={() => setMobileOpen(false)} />}
    <aside inert={compact && !mobileOpen ? true : undefined} className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`} aria-label="Menu principal">
      <a href="#/inicio" className="brand" aria-label="sgrbj, início"><span className="brand-mark"><Icon name="gamepad" size={25} /></span>sgrbj<span className="brand-period">.</span></a>
      <div className="workspace-label">SEU ESPAÇO DE JOGOS</div>
      <nav className="main-nav">{navigation.map(item => <a href={`#/${item.id}`} key={item.id} aria-current={page === item.id ? 'page' : undefined} onClick={() => setMobileOpen(false)}>
        <Icon name={item.icon} size={20} /><span>{item.label}</span>
        {item.id === 'biblioteca' && <span className="nav-count">{data.loading ? '—' : data.games.length}</span>}
        {item.id === 'recomendacoes' && <span className="nav-spark">✦</span>}
      </a>)}</nav>
      <div className="nav-divider" /><span className="workspace-label settings-label">SEU SGRBJ</span>
      <nav className="secondary-nav">{extraNavigation.map(item => <a href={`#/${item.id}`} key={item.id} aria-current={page === item.id ? 'page' : undefined} onClick={() => setMobileOpen(false)}><Icon name={item.icon} size={19} /><span>{item.label}</span></a>)}</nav>
      <div className="sidebar-bottom"><div className="sidebar-tip"><span className="tip-icon"><Icon name="sparkles" size={20} /></span><h3>Tanto jogo bom esperando.</h3><p>Deixe a gente ajudar a escolher o próximo.</p><button onClick={() => navigate('recomendacoes')}>Encontrar meu próximo jogo<Icon name="chevron" size={14} /></button></div>
        <button className="sidebar-profile" onClick={() => navigate('perfil')}><span className="avatar">{initials}</span><span><strong>{profile.name}</strong><span>Seu espaço pessoal</span></span><Icon name="down" size={15} /></button>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="topbar-location"><button className="icon-button mobile-menu" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Abrir menu" aria-expanded={mobileOpen}><Icon name="menu" /></button><Icon name={pages.find(item => item.id === page)?.icon || 'grid'} size={17} /><span>{pages.find(item => item.id === page)?.label}</span></div>
        <div className="topbar-actions"><label className="global-search"><Icon name="search" size={17} /><input ref={searchRef} value={query} aria-label="Buscar na biblioteca" placeholder="Buscar na sua biblioteca…" onChange={event => { setQuery(event.target.value); if (page !== 'biblioteca') navigate('biblioteca') }} /><kbd>Ctrl K</kbd></label><span className="topbar-divider" /><span className="demo-indicator">PROTÓTIPO</span>
          <div className="notifications-wrap"><button className={`icon-button ${notifications ? 'active' : ''}`} aria-label="Notificações" aria-expanded={notifications} onClick={() => setNotifications(!notifications)}><Icon name="bell" size={20} /></button>
            {notifications && <div className="notifications-panel"><h3>Seu sgrbj em dia</h3><p><Icon name="library" size={18} /><span>{data.games.length} jogos na sua coleção.</span></p>{importReport && <p><Icon name="download" size={18} /><span>Última importação: {importReport.filename}.</span></p>}<button className="text-button" onClick={() => navigate('recomendacoes')}>Descobrir meu próximo jogo</button></div>}
          </div><button className="avatar topbar-avatar" aria-label="Abrir meu perfil" onClick={() => navigate('perfil')}>{initials}</button>
        </div>
      </header>
      {data.pending && <div className="saving-indicator" role="status">Salvando…</div>}
      <main className="main-content" id="main-content" ref={mainRef} tabIndex={-1} aria-busy={data.loading}>
        {actionError && <ErrorState message={actionError} inline />}
        {platformSync.working && <div className="notice platform-sync-notice" role="status"><span className="loading-spinner" /><p>{platformSync.message}</p></div>}
        {platformSync.error && <div className="notice error-notice" role="alert"><Icon name="info" /><p>{platformSync.error}</p><button className="button button-secondary" onClick={() => navigate('plataformas')}>Gerenciar contas</button><button className="icon-button" aria-label="Dispensar aviso de conexão" onClick={platformSync.clearError}><Icon name="close" size={16} /></button></div>}
        {data.loading ? <LoadingState /> : data.error ? <ErrorState message={data.error} onRetry={() => data.reload()} /> : <>
          {page === 'inicio' && <Dashboard {...common} onImport={() => navigate('plataformas')} />}
          {(page === 'biblioteca' || page === 'favoritos') && <Library key={page} {...common} query={query} setQuery={setQuery} favorites={page === 'favoritos'} />}
          {page === 'backlog' && <Backlog {...common} />}
          {page === 'recomendacoes' && <Recommendations {...common} />}
          {page === 'conquistas' && <Achievements {...common} error={data.progressError} pendingDetails={pendingAchievements} onRetry={() => data.loadProgress()} />}
          {page === 'guias' && <Guides {...common} />}
          {page === 'plataformas' && <Integrations {...common} userId={session.id} reloadGames={data.reloadGames} onReport={recordReport} latestReport={importReport} autoSyncing={platformSync.working} onSyncComplete={platformSync.clearError} />}
          {page === 'perfil' && <Profile key={String(data.needsPreferences)} profile={profile} onSave={data.saveProfile} notify={setToast} onLogout={onLogout} busy={data.pending} />}
        </>}
      </main>
    </div>
    {modal?.type === 'add' && <AddGameForm games={data.games} onAdd={add} onClose={() => setModal(null)} />}
    {selectedGame && <GameDetails game={selectedGame} onClose={() => setModal(null)} onUpdate={data.updateGame} onRemove={remove} onProgress={data.recordProgress} notify={setToast} busy={data.pending} />}
    {data.needsPreferences && <PreferencesSetup profile={data.profile} onSave={data.saveProfile} onFinish={data.finishPreferences} />}
    {toast && <div className="toast" role="status"><span><Icon name="check" size={17} /></span>{toast}<button className="icon-button" aria-label="Dispensar mensagem" onClick={() => setToast('')}><Icon name="close" size={16} /></button></div>}
  </div>
}

export default function App() {
  const [session, setSession] = useState(() => {
    const stored = readSession()
    api.setAccessToken(stored?.accessToken || null)
    return stored
  })
  const [message, setMessage] = useState('')
  const [refreshOnLogin, setRefreshOnLogin] = useState(false)
  function logout(reason = '') {
    clearSession(); api.logout(); setSession(null); setMessage(typeof reason === 'string' ? reason : '')
  }
  useEffect(() => {
    const expired = () => logout('Sua sessão expirou. Entre novamente para continuar.')
    window.addEventListener('sgrbj:unauthorized', expired)
    const timer = session ? setTimeout(expired, Math.max(0, session.expiresAt - Date.now())) : null
    return () => { window.removeEventListener('sgrbj:unauthorized', expired); if (timer) clearTimeout(timer) }
  }, [session])
  function authenticate(values) {
    const next = saveSession(values)
    api.setAccessToken(next.accessToken); setMessage(''); setSession(next)
    setRefreshOnLogin(true)
    location.hash = '/inicio'
  }
  return session ? <Workspace key={session.id} session={session} onLogout={() => logout()} refreshOnLogin={refreshOnLogin} /> : <AuthScreen onSession={authenticate} message={message} />
}
