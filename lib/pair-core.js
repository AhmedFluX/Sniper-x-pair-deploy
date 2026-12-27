'use strict'
// Fully self-contained WhatsApp pairing — no database, no Sequelize, and no
// SNIPER-X/Levanter library files at all. Produces a SESSION_ID in exactly
// the format the bot's sniperx/session-blob.js expects — verified by
// round-tripping sample data through the bot's own session reader — using
// baileys directly with a plain in-memory key store (the same get/set
// contract baileys' own useMultiFileAuthState helper uses).
const { makeWASocket, initAuthCreds, makeCacheableSignalKeyStore, DisconnectReason, delay } = require('baileys')

const buildSessionId = (creds, rawStore) => {
  const wacreds = [{ type: 'wacreds', value: JSON.stringify(creds) }]
  const wakeys = Object.entries(rawStore).map(([type, value]) => ({ type, value: JSON.stringify(value) }))
  return Buffer.from(JSON.stringify({ wacreds, wakeys })).toString('base64')
}

const pair = (number, logger, onCode) => {
  const creds = initAuthCreds()
  const rawStore = {}
  const keys = makeCacheableSignalKeyStore(
    {
      get: async (type, ids) => {
        const data = {}
        for (const id of ids) {
          const value = rawStore[type + id]
          if (value !== undefined) data[id] = value
        }
        return data
      },
      set: async (data) => {
        for (const type in data) {
          for (const id in data[type]) {
            const value = data[type][id]
            if (value) rawStore[type + id] = value
            else delete rawStore[type + id]
          }
        }
      },
    },
    logger
  )

  const sock = makeWASocket({ auth: { creds, keys }, logger, browser: ['Ubuntu', 'Chrome', '22.04.4'] })
  let asked = false
  return new Promise((resolve, reject) => {
    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      try {
        if (qr && !asked && !creds.registered) {
          asked = true
          const code = await sock.requestPairingCode(number, 'SNIPERXD')
          onCode(code)
        }
        if (connection === 'open') {
          await delay(4000)
          sock.end()
          resolve(buildSessionId(creds, rawStore))
        }
        if (connection === 'close') {
          const status = lastDisconnect?.error?.output?.statusCode
          if (status !== DisconnectReason.restartRequired) reject(new Error(`Pairing closed (${status}).`))
        }
      } catch (e) {
        reject(e)
      }
    })
  })
}

module.exports = { pair }
