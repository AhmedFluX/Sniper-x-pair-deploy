'use strict'
// Streams a WhatsApp pairing code, then the resulting SESSION_ID, over SSE —
// a Vercel-hosted equivalent of Levanter's own pairing site, for SNIPER-X.
// No database, no environment variables — see lib/pair-core.js.
const pino = require('pino')
const { pair } = require('../lib/pair-core')

module.exports = async (req, res) => {
  const number = String(req.query?.number || '').replace(/\D/g, '')
  if (!number) {
    res.status(400).json({ error: 'number is required' })
    return
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  })
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  const logger = pino({ level: 'silent' })

  let finished = false
  const timer = setTimeout(() => {
    if (finished) return
    finished = true
    send('error', { message: 'Timed out waiting for pairing. Try again.' })
    res.end()
  }, 55000)

  try {
    const sessionId = await pair(number, logger, (code) => send('code', { code }))
    if (finished) return
    finished = true
    clearTimeout(timer)
    send('done', { sessionId })
    res.end()
  } catch (e) {
    if (finished) return
    finished = true
    clearTimeout(timer)
    send('error', { message: e.message })
    res.end()
  }
}
