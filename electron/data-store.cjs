const { DatabaseSync } = require('node:sqlite')

function validateSnapshot(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.people) || typeof snapshot.profiles !== 'object') {
    throw new Error('The Talent Compass data snapshot is invalid.')
  }
  snapshot.people.forEach(person => {
    if (!Number.isInteger(person.id) || !snapshot.profiles[person.id]) {
      throw new Error('Every employee must have a valid ID and profile.')
    }
  })
  return snapshot
}

class TalentCompassStore {
  constructor(config) {
    this.database = new DatabaseSync(config.databasePath)
    this.database.exec(`
      PRAGMA journal_mode = ${config.journalMode};
      PRAGMA synchronous = ${config.synchronous};
      PRAGMA busy_timeout = ${config.busyTimeoutMs};
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS app_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        snapshot TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS employee_records (
        employee_id INTEGER PRIMARY KEY,
        person_json TEXT NOT NULL,
        profile_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `)
  }

  loadSnapshot() {
    const records = this.database.prepare(`
      SELECT employee_id, person_json, profile_json
      FROM employee_records
      ORDER BY employee_id
    `).all()
    if (records.length) {
      return {
        people: records.map(record => JSON.parse(record.person_json)),
        profiles: Object.fromEntries(records.map(record =>
          [record.employee_id, JSON.parse(record.profile_json)])),
      }
    }
    const legacy = this.database.prepare('SELECT snapshot FROM app_state WHERE id = 1').get()
    return legacy ? JSON.parse(legacy.snapshot) : null
  }

  saveSnapshot(snapshot) {
    const validated = validateSnapshot(snapshot)
    const insert = this.database.prepare(`
      INSERT INTO employee_records (employee_id, person_json, profile_json, updated_at)
      VALUES (?, ?, ?, ?)
    `)
    this.database.exec('BEGIN IMMEDIATE')
    try {
      this.database.exec('DELETE FROM employee_records')
      const updatedAt = new Date().toISOString()
      validated.people.forEach(person => {
        insert.run(
          person.id,
          JSON.stringify(person),
          JSON.stringify(validated.profiles[person.id]),
          updatedAt,
        )
      })
      this.database.exec('DELETE FROM app_state')
      this.database.exec('COMMIT')
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
  }

  checkpoint() {
    this.database.exec('PRAGMA wal_checkpoint(FULL)')
  }

  close() {
    this.database.close()
  }
}

module.exports = { TalentCompassStore }
