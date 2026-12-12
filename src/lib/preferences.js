const limits = ['maxDuration', 'minRating', 'maxDifficulty']

/** Indica se a conta já informou ao menos uma preferência. */
export const hasPreferences = profile => profile.genres.length > 0 || profile.platforms.length > 0 || limits.some(key => profile[key] != null)

/** Converte os campos do formulário: em branco significa sem limite. */
export const readLimits = values => Object.fromEntries(limits.map(key => [key, values[key] === '' || values[key] == null ? null : Number(values[key])]))
