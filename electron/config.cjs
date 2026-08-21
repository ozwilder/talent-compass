const { copyFileSync, existsSync, readFileSync } = require('node:fs')
const path = require('node:path')

const allowedJournalModes = new Set(['DELETE', 'TRUNCATE', 'PERSIST', 'MEMORY', 'WAL', 'OFF'])
const allowedSynchronousModes = new Set(['OFF', 'NORMAL', 'FULL', 'EXTRA'])

function loadConfig(app) {
  const configPath = path.join(app.getPath('userData'), 'talent-compass.config.json')
  if (!existsSync(configPath)) {
    const defaultConfig = path.join(__dirname, '..', 'config', 'talent-compass.config.json')
    copyFileSync(defaultConfig, configPath)
  }

  let config
  try {
    config = JSON.parse(readFileSync(configPath, 'utf8'))
  } catch (error) {
    throw new Error(`Invalid Talent Compass configuration at ${configPath}: ${error.message}`)
  }

  const database = config.database ?? {}
  const configuredPath = database.path
  if (typeof configuredPath !== 'string' || !configuredPath.trim()) {
    throw new Error(`database.path must be a non-empty string in ${configPath}.`)
  }

  const journalMode = String(database.journalMode ?? 'WAL').toUpperCase()
  if (!allowedJournalModes.has(journalMode)) {
    throw new Error(`database.journalMode is invalid in ${configPath}.`)
  }

  const synchronous = String(database.synchronous ?? 'FULL').toUpperCase()
  if (!allowedSynchronousModes.has(synchronous)) {
    throw new Error(`database.synchronous is invalid in ${configPath}.`)
  }

  const busyTimeoutMs = Number(database.busyTimeoutMs ?? 5000)
  if (!Number.isInteger(busyTimeoutMs) || busyTimeoutMs < 0 || busyTimeoutMs > 60000) {
    throw new Error(`database.busyTimeoutMs must be an integer from 0 to 60000 in ${configPath}.`)
  }

  return {
    configPath,
    databasePath: path.isAbsolute(configuredPath)
      ? configuredPath
      : path.join(app.getPath('userData'), configuredPath),
    journalMode,
    synchronous,
    busyTimeoutMs,
  }
}

module.exports = { loadConfig }
