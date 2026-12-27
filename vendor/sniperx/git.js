'use strict'
// The bot library expects a git folder; a zip download has none.
const { execSync } = require('child_process')
const { existsSync } = require('fs')
const path = require('path')

module.exports = () => {
  const cwd = path.join(__dirname, '..')
  if (existsSync(path.join(cwd, '.git'))) return
  try {
    execSync(
      'git init -q -b master && git -c user.name=sniperx -c user.email=bot@sniperx.local commit -q --allow-empty -m SNIPER-X && git update-ref refs/remotes/origin/master HEAD',
      { cwd, stdio: 'ignore' }
    )
  } catch {
    // No git binary here (e.g. Vercel's serverless runtime) — nothing we can
    // do about that from inside Node, so carry on without it.
  }
}
