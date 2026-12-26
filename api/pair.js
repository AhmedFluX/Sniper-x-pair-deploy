'use strict'
// Streams a WhatsApp pairing code, then the resulting SESSION_ID, over SSE —
// a Vercel-hosted equivalent of Levanter's own pairing site, for SNIPER-X.
// Spawns the bot's own, already-tested sniperx/pair.js in a throwaway
// database, so the result is exactly what the bot itself would store.
const crypto = require('crypto')
const os = require('os')
const path = require('path')
const fs = require('fs')
const { spawn } = require('child_process')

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

  const tmpDb = path.join(os.tmpdir(), `sniperx-pair-${crypto.randomBytes(8).toString('hex')}.db`)
  const child = spawn(
    process.execPath,
    [path.join(__dirname, '..', 'vendor', 'sniperx', 'pair.js')],
    {
      cwd: path.join(__dirname, '..', 'vendor'),
      env: { ...process.env, PHONE_NUMBER: number, DATABASE_URL: tmpDb, VPS: 'true', AUTO_UPDATE: 'false' },
    }
  )

  let finished = false
  const finish = () => {
    if (finished) return
    finished = true
    clearTimeout(timer)
    child.kill()
    fs.unlink(tmpDb, () => {})
    res.end()
  }
  const timer = setTimeout(() => {
    send('error', { message: 'Timed out waiting for pairing. Try again.' })
    finish()
  }, 55000)

  let buf = ''
  child.stdout.on('data', (chunk) => {
    buf += chunk.toString()
    const lines = buf.split('\n')
    buf = lines.pop()
    for (const line of lines) {
      const codeMatch = /^PAIRING CODE: (\w+)/.exec(line)
      const doneMatch = /^SESSION_ID.*?: (.+)$/.exec(line)
      if (codeMatch) send('code', { code: codeMatch[1] })
      if (doneMatch) {
        send('done', { sessionId: doneMatch[1] })
        finish()
      }
    }
  })
  child.stderr.on('data', (chunk) => {
    if (!finished) send('error', { message: chunk.toString().split('\n')[0] })
  })
  child.on('exit', (code) => {
    if (!finished && code !== 0) {
      send('error', { message: `Pairing process exited (${code}). Try again.` })
      finish()
    }
  })
}
