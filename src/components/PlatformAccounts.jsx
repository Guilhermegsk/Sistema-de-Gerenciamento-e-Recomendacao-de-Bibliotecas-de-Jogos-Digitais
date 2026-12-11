import Icon from './Icon'

const labels = { Steam: 'Entrar com Steam', PlayStation: 'Entrar com PlayStation' }
const descriptions = {
  Steam: 'Entre na Steam para conectar sua própria conta e importar os jogos disponíveis.',
  PlayStation: 'Entre no site oficial da PlayStation e use o código da sua sessão para importar seus jogos.',
}

export default function PlatformAccounts({ platforms, connections, games, busy, working, onConnect, onSync, onUnlink }) {
  return <div className="platform-grid">{platforms.map(capability => {
    const platform = capability.platform
    const connection = connections[platform]
    const verified = connection?.connected && connection.verified === true
    return <article className="panel platform-card" key={platform}>
      <div className="platform-card-top"><span className={`platform-logo platform-${platform.split(' ')[0].toLowerCase()}`}>{platform === 'Steam' ? <Icon name="gamepad" size={30} /> : platform === 'PlayStation' ? 'PS' : platform === 'Xbox' ? 'X' : 'EPIC'}</span><span className={`connection-label ${verified ? 'connected' : ''}`}>{verified ? 'Conta conectada' : connection?.connected ? 'Autorize sua conta' : capability.supported ? 'Não conectada' : 'Sem conector'}</span></div>
      <h2>{platform}</h2><p>{games.filter(game => game.platforms.includes(platform)).length} jogos na sua biblioteca</p>
      {capability.supported && <p className="platform-description">{descriptions[platform]}</p>}
      <span className="sync-caption">{connection?.synced ? `Atualizada em ${new Date(connection.synced).toLocaleString('pt-BR')}` : 'Nenhuma importação realizada'}</span>
      {!capability.supported ? <p className="field-help">Adicione jogos manualmente ou por planilha.</p> : verified ? <>
        <div className="button-row"><button className="button button-secondary" disabled={busy || !capability.configured} onClick={() => onSync(platform)}><Icon name="refresh" size={15} />{working === `sync:${platform}` ? 'Importando…' : 'Atualizar meus jogos'}</button><button className="icon-button" disabled={busy} aria-label={`Desconectar ${platform}`} onClick={() => onUnlink(platform)}><Icon name="close" size={17} /></button></div>
        {!capability.configured && <p className="field-help">Sua conta está conectada. A importação está indisponível no momento.</p>}
      </> : <>
        <button className="button button-secondary full-width" disabled={busy || !capability.loginAvailable} onClick={() => onConnect(platform)}><Icon name="link" size={16} />{working === `authorize:${platform}` ? 'Redirecionando…' : labels[platform] || 'Conectar conta'}</button>
        {!capability.loginAvailable && <p className="field-help">A conexão com esta plataforma está indisponível no momento.</p>}
        {capability.loginAvailable && !capability.configured && <p className="field-help">Você pode conectar a conta. A importação estará disponível quando o serviço for habilitado.</p>}
      </>}
    </article>
  })}</div>
}
