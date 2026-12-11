import { removeAccount } from '../server/accounts.js'
import { body, endpoint, json } from '../server/http.js'

export const POST = endpoint(async request => json({ ok: true }, { cookies: removeAccount(request, (await body(request)).platform) }))
