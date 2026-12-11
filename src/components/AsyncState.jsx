import Icon from './Icon'

export function LoadingState({ message = 'Carregando seus dados…' }) {
  return <div className="loading-state" role="status"><span className="loading-spinner" /><p>{message}</p></div>
}

export function ErrorState({ message, onRetry, inline = false }) {
  return <div className={inline ? 'notice error-notice' : 'empty-state error-state'} role="alert">
    <Icon name="info" size={inline ? 19 : 34} />
    {!inline && <h2>Não foi possível carregar os dados.</h2>}
    <p>{message}</p>
    {onRetry && <button className="button button-secondary" onClick={onRetry}><Icon name="refresh" size={16} />Tentar novamente</button>}
  </div>
}
