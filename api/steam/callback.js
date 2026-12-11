import { clearState, readState, saveAccount } from '../../server/accounts.js'
import { PlatformError, publicOrigin } from '../../server/http.js'
import { verifyLogin } from '../../server/steam.js'

/** Volta da Steam. A página confere o vínculo e mostra o resultado ao usuário. */
export async function GET(request) {
  const origin = publicOrigin(request)
  const headers = new Headers({ Location: `${origin}/#/plataformas`, 'Cache-Control': 'no-store' })
  const add = cookies => cookies.forEach(cookie => headers.append('Set-Cookie', cookie))
  try {
    const query = new URL(request.url).searchParams
    const state = readState(request)
    if (!state || query.get('state') !== state.value) throw new PlatformError(400, 'Autorização inexistente, expirada ou já utilizada.')
    add(clearState(request)) // vale para uma única tentativa
    const accountId = await verifyLogin(query, `${origin}/api/steam/callback?state=${state.value}`)
    add(saveAccount(request, 'Steam', state.owner, { accountId }))
  } catch (error) {
    console.error('Login Steam não concluído:', error instanceof PlatformError ? error.message : error?.name)
  }
  return new Response(null, { status: 303, headers })
}
