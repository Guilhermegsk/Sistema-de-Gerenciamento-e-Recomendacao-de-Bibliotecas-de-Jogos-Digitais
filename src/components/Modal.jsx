import { useEffect, useRef } from 'react'
import Icon from './Icon'

/** Sem onClose, a janela é obrigatória: não pode ser fechada pelo usuário. */
export default function Modal({ title, children, onClose, wide = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement
    dialog.showModal()
    const oldOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { dialog.close(); document.body.style.overflow = oldOverflow; previous?.focus() }
  }, [])
  // O navegador pode ignorar o cancelamento quando Esc é pressionado repetidamente.
  function reopen(event) {
    const dialog = event.currentTarget
    if (!onClose && dialog.isConnected && !dialog.open) dialog.showModal()
  }
  return <dialog ref={ref} className={`modal ${wide ? 'modal-wide' : ''}`} aria-label={title} onCancel={event => { event.preventDefault(); onClose?.() }} onClose={reopen} onClick={event => { if (event.target === event.currentTarget) onClose?.() }}>
    <div className="modal-inner"><div className="modal-heading"><h2>{title}</h2>{onClose && <button className="icon-button" aria-label="Fechar janela" onClick={onClose}><Icon name="close" /></button>}</div>{children}</div>
  </dialog>
}
