import { capabilities, connections } from '../server/accounts.js'
import { endpoint, json } from '../server/http.js'

export const GET = endpoint(request => json({ platforms: capabilities(), connections: connections(request) }))
