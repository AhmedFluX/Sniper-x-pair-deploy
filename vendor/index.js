require('./sniperx/git')()
require('./sniperx/style').install()
const { Client, logger } = require('./lib/client')
const { DATABASE, VERSION } = require('./config')
const { stopInstance } = require('./lib/pm2')
const { importSessionBlob, looksLikeBlob } = require('./sniperx/session-blob')

// Lets a session paired on the SNIPER-X pairing website be used here just by
// setting SESSION_ID to the string it gave you (Levanter's own remote-pointer
// SESSION_ID format still works exactly as before, side by side with this).
const importPortableSession = async () => {
  const raw = (process.env.SESSION_ID || '').trim()
  if (!looksLikeBlob(raw)) return
  try {
    await importSessionBlob(DATABASE, '0', raw)
    logger.info('[SNIPER-X] Imported session from SESSION_ID')
  } catch (error) {
    logger.error({ msg: 'Could not import SESSION_ID blob', error: error.message })
  }
}

const start = async () => {
  logger.info(`SNIPER-X ${VERSION}`)

  try {
    await DATABASE.authenticate({ retry: { max: 3 } })
    await DATABASE.sync()
    await importPortableSession()
  } catch (error) {
    logger.error({
      msg: 'Database connection failed',
      error: error.message,
      url: process.env.DATABASE_URL,
    })
    return stopInstance()
  }

  const bot = new Client()

  try {
    await bot.connect()
  } catch (error) {
    logger.error({ msg: 'Bot client failed to start', error: error.message })
  }

  return bot
}

const shutdown = async (bot) => {
  try {
    if (bot) await bot.close()
    await DATABASE.close()
    process.exit(0)
  } catch (error) {
    logger.error({ msg: 'Error during shutdown', error: error.message })
    process.exit(1)
  }
}

const init = async () => {
  const bot = await start()

  process.on('SIGINT', () => shutdown(bot))
  process.on('SIGTERM', () => shutdown(bot))
}

init()
