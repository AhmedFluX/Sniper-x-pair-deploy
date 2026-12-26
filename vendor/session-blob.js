'use strict'
// Packs/unpacks the WhatsApp login as one portable string (a "session blob"),
// by copying the raw rows the bot already keeps in its own database
// (table wacreds = login keys, wakeys = signal keys). This never has to
// understand what is inside those rows, so it can't corrupt them.
const TABLES = ['wacreds', 'wakeys']

const exportSessionBlob = async (DATABASE, session = '0') => {
  const dump = {}
  for (const table of TABLES) {
    const [rows] = await DATABASE.query(
      `SELECT type, value FROM \`${table}\` WHERE session = ?`,
      { replacements: [session] }
    )
    dump[table] = rows
  }
  return Buffer.from(JSON.stringify(dump)).toString('base64')
}

const importSessionBlob = async (DATABASE, session, blob) => {
  const dump = JSON.parse(Buffer.from(blob, 'base64').toString('utf8'))
  for (const table of TABLES) {
    for (const row of dump[table] || []) {
      await DATABASE.query(
        `INSERT INTO \`${table}\` (type, value, session, createdAt, updatedAt)
         VALUES (?, ?, ?, datetime('now'), datetime('now'))
         ON CONFLICT(type, session) DO UPDATE SET value = excluded.value, updatedAt = datetime('now')`,
        { replacements: [row.type, row.value, session] }
      )
    }
  }
}

// Heuristic: is this env value one of our own blobs (and not the old-style
// remote pointer SESSION_ID Levanter itself understands)?
const looksLikeBlob = (value) => {
  if (!value || /^https?:\/\//.test(value) || /^levanter_/.test(value)) return false
  try {
    const d = JSON.parse(Buffer.from(value, 'base64').toString('utf8'))
    return !!(d.wacreds || d.wakeys)
  } catch {
    return false
  }
}

module.exports = { exportSessionBlob, importSessionBlob, looksLikeBlob }
 
