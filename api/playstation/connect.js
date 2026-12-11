import { saveAccount } from '../../server/accounts.js'
import { body, endpoint, json, owner, PlatformError } from '../../server/http.js'
import { authorize } from '../../server/playstation.js'
import { vaultConfigured } from '../../server/vault.js'

export const POST = endpoint(async request => {
  const ownerId = owner(request)
  if (!vaultConfigured()) throw new PlatformError(503, 'A proteção das sessões não está configurada neste site.')
  const account = await authorize((await body(request)).npsso)
  return json({ platform: 'PlayStation', accountId: account.accountId }, { cookies: saveAccount(request, 'PlayStation', ownerId, account) })
})
