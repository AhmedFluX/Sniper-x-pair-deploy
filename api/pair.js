'use strict'
// Streams a WhatsApp pairing code, then the resulting SESSION_ID, over SSE.
// Reuses SNIPER-X's own login code (vendor/) so the result is exactly what
// the bot itself would store — see vendor/README-IMPORTANT.md for the one
// real risk this carries on Vercel specifically.
const crypto = require('crypto')
const pino = require('pino')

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

  // This website shares your bot's own Postgres (DATABASE_URL below) rather
  // than a file, since Vercel's filesystem is thrown away between requests.
  // Each pairing gets its own throwaway "session" row, cleaned up after.
  const session = crypto.randomBytes(8).toString('hex')
  process.env.DATABASE_URL = process.env.DATABASE_URL || ''
  const { DATABASE } = require('../vendor/config')
  const { initAuthSys } = require('../vendor/lib/auth')
  const { loadBaileys } = require('../vendor/lib/baileys')
  const { exportSessionBlob } = require('../vendor/session-blob')
  const logger = pino({ level: 'silent' })

  const cleanup = async () => {
    try {
      await DATABASE.query('DELETE FROM wacreds WHERE session = ?', { replacements: [session] })
      await DATABASE.query('DELETE FROM wakeys WHERE session = ?', { replacements: [session] })
    } catch (e) {
      logger.error(e)
    }
  }

  try {
    await DATABASE.sync()
    const { state, saveState } = await initAuthSys('local', logger, session)
    const { makeWASocket, DisconnectReason, delay } = await loadBaileys()
    const sock = makeWASocket({ auth: state, logger, browser: ['Ubuntu', 'Chrome', '22.04.4'] })
    sock.ev.on('creds.update', saveState)

    let asked = false
    let finished = false
    const timer = setTimeout(async () => {
      if (finished) return
      finished = true
      send('error', { message: 'Timed out waiting for pairing. Try again.' })
      await cleanup()
      res.end()
    }, 50000)

    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      if (finished) return
      try {
        if (qr && !asked && !state.creds.registered) {
          asked = true
          const code = await sock.requestPairingCode(number, 'SNIPERXD')
          send('code', { code })
        }
        if (connection === 'open') {
          await delay(4000)
          await saveState()
          const blob = await exportSessionBlob(DATABASE, session)
          finished = true
          clearTimeout(timer)
          send('done', { sessionId: blob })
          sock.end()
          await cleanup()
          res.end()
        }
        if (connection === 'close') {
          const status = lastDisconnect?.error?.output?.statusCode
          if (status !== DisconnectReason.restartRequired && !finished) {
            finished = true
            clearTimeout(timer)
            send('error', { message: `Pairing closed (${status}). Try again.` })
            await cleanup()
            res.end()
          }
        }
      } catch (e) {
        if (!finished) {
          finished = true
          clearTimeout(timer)
          send('error', { message: e.message })
          await cleanup()
          res.end()
        }
      }
    })
  } catch (e) {
    send('error', { message: e.message })
    await cleanup()
    res.end()
  }
}
 
