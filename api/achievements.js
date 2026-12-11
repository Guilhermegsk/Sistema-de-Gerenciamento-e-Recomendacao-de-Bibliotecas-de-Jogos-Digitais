import { withAccount } from '../server/accounts.js'
import { body, endpoint } from '../server/http.js'
import { playStationAchievements } from '../server/playstation.js'
import { steamAchievements } from '../server/steam.js'

export const POST = endpoint(async request => {
  const { platform, externalId } = await body(request)
  return withAccount(request, platform, async account => ({
    platform,
    items: platform === 'Steam' ? await steamAchievements(account.accountId, String(externalId)) : await playStationAchievements(account, String(externalId)),
  }))
})
