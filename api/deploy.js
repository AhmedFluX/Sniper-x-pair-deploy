use strict'
// Creates a Heroku app from your repo and sets SESSION_ID, server-side only.
// The Heroku API key and your DB URL live in Vercel env vars and are never
// sent to or requested from the visitor's browser.
const https = require('https')

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end()
  const { sessionId, appName } = req.body || {}
  const herokuApiKey = process.env.HEROKU_API_KEY
  const repoTarballUrl = process.env.REPO_TARBALL_URL
  const ownerDatabaseUrl = process.env.BOT_DATABASE_URL // the bot's own Postgres, kept out of the client
  const ownerNumber = process.env.OWNER_NUMBER // your WhatsApp number, locks the deployed bot to it
  const channelJids = process.env.CHANNEL_JIDS // your channels to auto-follow, comma separated
  if (!herokuApiKey || !repoTarballUrl) {
    return res.status(500).json({ error: 'Server is missing HEROKU_API_KEY or REPO_TARBALL_URL (set in Vercel env vars)' })
  }
  if (!sessionId || !appName) {
    return res.status(400).json({ error: 'sessionId and appName are required' })
  }

  const payload = JSON.stringify({
    app: { name: appName },
    source_blob: { url: repoTarballUrl },
    overrides: {
      env: {
        SESSION_ID: sessionId,
        VPS: 'true',
        ...(ownerDatabaseUrl ? { DATABASE_URL: ownerDatabaseUrl } : {}),
        ...(ownerNumber ? { OWNER_NUMBER: ownerNumber } : {}),
        ...(channelJids ? { CHANNEL_JIDS: channelJids } : {}),
      },
    },
  })

  const r = https.request(
    {
      hostname: 'api.heroku.com',
      path: '/app-setups',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${herokuApiKey}`,
        Accept: 'application/vnd.heroku+json; version=3',
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
    },
    (hr) => {
      let body = ''
      hr.on('data', (d) => (body += d))
      hr.on('end', () => res.status(hr.statusCode).send(body))
    }
  )
  r.on('error', (e) => res.status(502).json({ error: e.message }))
  r.write(payload)
  r.end()
}
 
