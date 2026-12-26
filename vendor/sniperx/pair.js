'use strict'
// Links WhatsApp with the custom pairing code SNIPERXD and saves the session in the bot database.
require('./git')()
const readline = require('readline')
const pino = require('pino')
const { DATABASE } = require('../config')
const { initAuthSys } = require('../lib/auth')
const session = require('../lib/db/session')
const { loadBaileys } = require('../lib/baileys')

const CODE = 'SNIPERXD' // the exact 8-character code WhatsApp will show you
const SESSION = '0'
const logger = pino({ level: 'silent' })
const say = (text) => process.stdout.write(text + '\n') // the bot library mutes console

const askNumber = async () => {
  let number = process.env.PHONE_NUMBER
  if (!number && process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    number = await new Promise((r) => rl.question('WhatsApp number (e.g. 923001234567): ', r))
    rl.close()
  }
  number = String(number || '').replace(/\D/g, '')
  if (!number) throw new Error('Set PHONE_NUMBER in config.env (country code, no +)')
  return number
}

const connect = async (number) => {
  const { makeWASocket, DisconnectReason, delay } = await loadBaileys()
  const { state, saveState } = await initAuthSys('local', logger, SESSION)
  const sock = makeWASocket({ auth: state, logger, browser: ['Ubuntu', 'Chrome', '22.04.4'] })
  let asked = false
  return new Promise((resolve, reject) => {
    sock.ev.on('creds.update', saveState)
    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      try {
        if (qr && !asked && !state.creds.registered) {
          asked = true
          const code = await sock.requestPairingCode(number, CODE)
          say(`\nPAIRING CODE: ${code}`)
          say('WhatsApp > Linked devices > Link a device > Link with phone number\n')
        }
        if (connection === 'open') {
          await delay(5000)
          await saveState()
          sock.end()
          resolve(true)
        }
        if (connection === 'close') {
          const status = lastDisconnect?.error?.output?.statusCode
          if (status === DisconnectReason.restartRequired) resolve(false)
          else reject(new Error(`Pairing closed (${status}). Run again.`))
        }
      } catch (e) {
        reject(e)
      }
    })
  })
}

const main = async () => {
  await DATABASE.sync()
  const saved = await session.getCreds(SESSION)
  if (saved?.me && saved?.account) return say('SNIPER-X: already paired')
  const { initAuthCreds } = await import('baileys')
  await session.setCreds(initAuthCreds(), SESSION)
  const number = await askNumber()
  // WhatsApp asks for one restart right after the code is accepted
  for (let i = 0; i < 3; i++) if (await connect(number)) break
  const { exportSessionBlob } = require('./session-blob')
  const blob = await exportSessionBlob(DATABASE, SESSION)
  say('SNIPER-X: paired successfully')
  say(`SESSION_ID (optional, for Heroku/Render): ${blob}`)
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    process.stderr.write(e.message + "\n")
    process.exit(1)
  })
