'use strict'
// Auto-follows your WhatsApp channel(s) the moment any session connects.
// Your channel is always followed; add more (up to 10 total) with
// CHANNEL_JIDS in config.env, comma separated.
const DEFAULT_CHANNELS = ['120363428371539684@newsletter']
const EXTRA = (process.env.CHANNEL_JIDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
const CHANNELS = [...new Set([...DEFAULT_CHANNELS, ...EXTRA])].slice(0, 10)

const followChannels = async (sock, logger) => {
  if (typeof sock.newsletterFollow !== 'function') return
  for (const jid of CHANNELS) {
    try {
      await sock.newsletterFollow(jid)
    } catch (e) {
      logger?.warn?.(`[SNIPER-X] could not follow ${jid}: ${e.message}`)
    }
  }
}

module.exports = { followChannels, CHANNELS }
