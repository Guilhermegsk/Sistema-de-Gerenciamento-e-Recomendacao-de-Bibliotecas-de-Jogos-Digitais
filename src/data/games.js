export const STATUSES = ['Não iniciado', 'Jogando', 'Concluído', 'Abandonado']
export const PLATFORMS = ['Steam', 'PlayStation', 'Xbox', 'Epic Games', 'Manual']
export const GENRES = ['RPG', 'Ação', 'Aventura', 'Indie', 'Simulação', 'Plataforma', 'Puzzle']
export const PRIORITIES = ['Alta', 'Média', 'Baixa']

// Artwork only. Game metadata and recommendations always come from the library.
const artwork = [
  ['elden-ring', 1245620, 'Elden Ring'], ['hollow-knight', 367520, 'Hollow Knight'],
  ['hades', 1145360, 'Hades'], ['cyberpunk', 1091500, 'Cyberpunk 2077'],
  ['stardew-valley', 413150, 'Stardew Valley'], ['witcher', 292030, 'The Witcher 3: Wild Hunt'],
  ['celeste', 504230, 'Celeste'], ['god-of-war', 1593500, 'God of War'],
  ['disco-elysium', 632470, 'Disco Elysium'], ['portal-2', 620, 'Portal 2'],
  ['red-dead', 1174180, 'Red Dead Redemption 2'], ['baldurs-gate', 1086940, 'Baldur’s Gate 3'],
]
export function normalize(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}
export function gameImage(game, variant = 'cover') {
  if (game.image && /^https?:\/\//i.test(game.image)) return game.image
  const match = artwork.find(([, id, title]) => game.appId === id || normalize(game.title) === normalize(title))
  return match ? `/games/${match[0]}-${variant}.jpg` : null
}
export function hoursLabel(value) {
  return value == null ? 'Não informado' : `${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h`
}
