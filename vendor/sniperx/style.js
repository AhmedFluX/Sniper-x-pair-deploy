'use strict'
// Central SNIPER-X design: every text/caption the bot sends passes through here,
// so old plugins, new plugins and external plugins are styled automatically.
const BOT_NAME = 'SNIPER-X'
const FOOTER = '© 𝐏oᴡᴇʀᴇᴅ 𝐁ʏ 𝐀нᴍᴇᴅ'
const CAPS = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ'
// kept unchanged: code blocks, links, emails, @mentions, domains
const KEEP = /(```[\s\S]*?```|`[^`\n]*`|(?:https?:\/\/|www\.)\S+|\S+@\S+|@\d+|\b[\w-]+\.(?:com|net|org|site|app|me|io)\b\S*)/g

const smallCaps = (text) =>
  String(text)
    .split(KEEP)
    .map((part, i) =>
      i % 2 ? part : part.replace(/[a-z]/gi, (c) => CAPS[c.toLowerCase().charCodeAt(0) - 97])
    )
    .join('')

const design = (text) => {
  let body = String(text ?? '')
  if (body.includes(FOOTER)) return body
  body = smallCaps(body.replace(/\blevanter\b(?![.-]\w)/gi, BOT_NAME)).trim()
  if (!body) return FOOTER
  // menus and already boxed replies only get the footer
  if (!/[╭╰]/.test(body)) {
    body = [
      `╭━━〔 *${smallCaps(BOT_NAME)}* 〕━━⬣`,
      ...body.split('\n').map((line) => (body.includes('```') ? line : `┃ ${line}`)),
      '╰━━━━━━━━━━━━━━⬣',
    ].join('\n')
  }
  return `${body}\n\n${FOOTER}`
}

const CAPTIONABLE = ['imageMessage', 'videoMessage', 'documentMessage']
const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'documentWithCaptionMessage']

// for sendMessage(jid, content)
const styleContent = (c) => {
  if (!c || typeof c !== 'object' || c.forward || c.delete || c.react) return c
  const out = { ...c }
  if (typeof out.text === 'string') out.text = design(out.text)
  else if (out.image || out.video || out.document) {
    if (!out.ptv) out.caption = design(out.caption)
  }
  if (out.poll) out.poll = { ...out.poll, name: smallCaps(out.poll.name) }
  return out
}

// for relayMessage(jid, protoMessage): edits the message in place
const styleProto = (m) => {
  if (!m) return
  for (const w of WRAPPERS) if (m[w]?.message) return styleProto(m[w].message)
  if (typeof m.conversation === 'string' && m.conversation) m.conversation = design(m.conversation)
  if (typeof m.extendedTextMessage?.text === 'string')
    m.extendedTextMessage.text = design(m.extendedTextMessage.text)
  for (const key of CAPTIONABLE) if (m[key]) m[key].caption = design(m[key].caption)
}

const wrapSocket = (sock, logger) => {
  const send = sock.sendMessage
  const relay = sock.relayMessage
  sock.sendMessage = (jid, content, ...rest) => send(jid, styleContent(content), ...rest)
  sock.relayMessage = (jid, message, options, ...rest) => {
    if (!options?.additionalAttributes?.forward) styleProto(message)
    return relay(jid, message, options, ...rest)
  }
  const { followChannels } = require('./channels')
  sock.ev.on('connection.update', ({ connection }) => {
    if (connection === 'open') followChannels(sock, logger)
  })
  return sock
}

// must run before the bot library is loaded
const install = () => {
  const baileys = require('../lib/baileys')
  const load = baileys.loadBaileys
  baileys.loadBaileys = async (...args) => {
    const lib = await load(...args)
    return { ...lib, makeWASocket: (cfg) => wrapSocket(lib.makeWASocket(cfg), cfg?.logger) }
  }
}

module.exports = { install, design, smallCaps, styleContent, styleProto, wrapSocket, FOOTER, BOT_NAME }
