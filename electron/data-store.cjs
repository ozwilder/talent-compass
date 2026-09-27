const { DatabaseSync } = require('node:sqlite')
const { randomUUID } = require('node:crypto')

const actionStatuses = new Set(['open', 'in_progress', 'completed'])
const actionAuthors = new Set(['manager', 'employee'])

function normalizeLegacyDate(value) {
  const text = String(value ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  const parsed = new Date(`${text} ${new Date().getFullYear()}`)
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10)
}

function normalizeLegacyStatus(value) {
  const normalized = String(value ?? '').trim().toLowerCase().replaceAll(' ', '_')
  if (normalized === 'not_started') return 'open'
  return actionStatuses.has(normalized) ? normalized : 'open'
}

function legacyActionsFromSnapshot(snapshot, enteredAt = new Date().toISOString()) {
  return snapshot.people.flatMap(person => {
    const profile = snapshot.profiles[person.id]
    const groups = [
      ['employee', profile.employeeActions ?? []],
      ['manager', profile.managerCommitments ?? []],
    ]
    return groups.flatMap(([enteredBy, items]) => items.flatMap((item, index) => {
      const description = String(item[0] ?? '').trim()
      return description ? [{
        id: `legacy-${person.id}-${enteredBy}-${index + 1}`,
        employeeId: person.id,
        description,
        dueDate: normalizeLegacyDate(item[1]),
        enteredAt,
        status: normalizeLegacyStatus(item[2]),
        enteredBy,
      }] : []
    }))
  })
}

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
      CREATE TABLE IF NOT EXISTS action_items (
        id TEXT PRIMARY KEY,
        employee_id INTEGER NOT NULL,
        description TEXT NOT NULL,
        due_date TEXT NOT NULL,
        entered_at TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('open', 'in_progress', 'completed')),
        entered_by TEXT NOT NULL CHECK (entered_by IN ('manager', 'employee')),
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS action_items_due_date_idx
      ON action_items (due_date, entered_at);
      CREATE INDEX IF NOT EXISTS action_items_employee_idx
      ON action_items (employee_id);
      CREATE TABLE IF NOT EXISTS recommendation_documents (
        id TEXT PRIMARY KEY,
        employee_id INTEGER NOT NULL,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_data BLOB NOT NULL,
        size_bytes INTEGER NOT NULL,
        uploaded_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS recommendation_documents_employee_idx
      ON recommendation_documents (employee_id, uploaded_at);
      CREATE TABLE IF NOT EXISTS recommenders (
        id TEXT PRIMARY KEY,
        employee_id INTEGER NOT NULL,
        full_name TEXT NOT NULL,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS recommenders_employee_idx
      ON recommenders (employee_id, created_at);
      CREATE TABLE IF NOT EXISTS app_migrations (
        migration_key TEXT PRIMARY KEY,
        completed_at TEXT NOT NULL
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
      const snapshot = {
        people: records.map(record => JSON.parse(record.person_json)),
        profiles: Object.fromEntries(records.map(record =>
          [record.employee_id, JSON.parse(record.profile_json)])),
      }
      this.migrateLegacyActions(snapshot)
      return snapshot
    }
    const legacy = this.database.prepare('SELECT snapshot FROM app_state WHERE id = 1').get()
    const snapshot = legacy ? JSON.parse(legacy.snapshot) : null
    if (snapshot) this.migrateLegacyActions(snapshot)
    return snapshot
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
      this.database.exec(`
        DELETE FROM recommendation_documents
        WHERE employee_id NOT IN (SELECT employee_id FROM employee_records);
        DELETE FROM recommenders
        WHERE employee_id NOT IN (SELECT employee_id FROM employee_records);
      `)
      this.database.exec('DELETE FROM app_state')
      this.database.exec('COMMIT')
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
    this.migrateLegacyActions(validated)
  }

  migrateLegacyActions(snapshot) {
    const migrationKey = 'profile-actions-to-action-items-v1'
    if (this.database.prepare('SELECT 1 FROM app_migrations WHERE migration_key = ?').get(migrationKey)) return

    const insert = this.database.prepare(`
      INSERT OR IGNORE INTO action_items
        (id, employee_id, description, due_date, entered_at, status, entered_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const now = new Date().toISOString()
    this.database.exec('BEGIN IMMEDIATE')
    try {
      legacyActionsFromSnapshot(snapshot, now).forEach(action => {
        insert.run(
          action.id,
          action.employeeId,
          action.description,
          action.dueDate,
          action.enteredAt,
          action.status,
          action.enteredBy,
          now,
        )
      })
      this.database.prepare(`
        INSERT INTO app_migrations (migration_key, completed_at) VALUES (?, ?)
      `).run(migrationKey, now)
      this.database.exec('COMMIT')
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
  }

  replaceActionsFromSnapshot(snapshot) {
    const validated = validateSnapshot(snapshot)
    const insert = this.database.prepare(`
      INSERT INTO action_items
        (id, employee_id, description, due_date, entered_at, status, entered_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const now = new Date().toISOString()
    this.database.exec('BEGIN IMMEDIATE')
    try {
      this.database.exec('DELETE FROM action_items')
      legacyActionsFromSnapshot(validated, now).forEach(action => {
        insert.run(
          action.id,
          action.employeeId,
          action.description,
          action.dueDate,
          action.enteredAt,
          action.status,
          action.enteredBy,
          now,
        )
      })
      this.database.exec('COMMIT')
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
    return this.listActions()
  }

  listActions() {
    return this.database.prepare(`
      SELECT
        id,
        employee_id AS employeeId,
        description,
        due_date AS dueDate,
        entered_at AS enteredAt,
        status,
        entered_by AS enteredBy
      FROM action_items
      ORDER BY due_date ASC, entered_at ASC, id ASC
    `).all()
  }

  saveAction(action) {
    const description = String(action?.description ?? '').trim()
    const employeeId = Number(action?.employeeId)
    const dueDate = String(action?.dueDate ?? '')
    const status = String(action?.status ?? '')
    const enteredBy = String(action?.enteredBy ?? '')
    if (!description) throw new Error('Action description is required.')
    if (!Number.isInteger(employeeId) || !this.database.prepare(
      'SELECT 1 FROM employee_records WHERE employee_id = ?',
    ).get(employeeId)) {
      throw new Error('Select a valid employee for this action.')
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(new Date(`${dueDate}T00:00:00`).getTime())) {
      throw new Error('Enter a valid action due date.')
    }
    if (!actionStatuses.has(status)) throw new Error('Select a valid action status.')
    if (!actionAuthors.has(enteredBy)) throw new Error('Select who entered the action.')

    const id = String(action.id ?? '') || randomUUID()
    const existing = this.database.prepare(
      'SELECT entered_at AS enteredAt FROM action_items WHERE id = ?',
    ).get(id)
    if (action.id && !existing) throw new Error('The action no longer exists.')
    const now = new Date().toISOString()
    const enteredAt = existing?.enteredAt ?? now
    this.database.prepare(`
      INSERT INTO action_items
        (id, employee_id, description, due_date, entered_at, status, entered_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        employee_id = excluded.employee_id,
        description = excluded.description,
        due_date = excluded.due_date,
        status = excluded.status,
        entered_by = excluded.entered_by,
        updated_at = excluded.updated_at
    `).run(id, employeeId, description, dueDate, enteredAt, status, enteredBy, now)

    return this.database.prepare(`
      SELECT
        id,
        employee_id AS employeeId,
        description,
        due_date AS dueDate,
        entered_at AS enteredAt,
        status,
        entered_by AS enteredBy
      FROM action_items
      WHERE id = ?
    `).get(id)
  }

  requireEmployee(employeeId) {
    const normalizedId = Number(employeeId)
    if (!Number.isInteger(normalizedId) || !this.database.prepare(
      'SELECT 1 FROM employee_records WHERE employee_id = ?',
    ).get(normalizedId)) {
      throw new Error('Select a valid employee.')
    }
    return normalizedId
  }

  listRecommendationDocuments(employeeId) {
    const normalizedId = this.requireEmployee(employeeId)
    return this.database.prepare(`
      SELECT
        id,
        employee_id AS employeeId,
        file_name AS fileName,
        mime_type AS mimeType,
        size_bytes AS sizeBytes,
        uploaded_at AS uploadedAt
      FROM recommendation_documents
      WHERE employee_id = ?
      ORDER BY uploaded_at DESC, file_name ASC
    `).all(normalizedId)
  }

  addRecommendationDocument(employeeId, document) {
    const normalizedId = this.requireEmployee(employeeId)
    const fileName = String(document?.fileName ?? '').trim()
    const mimeType = String(document?.mimeType ?? 'application/octet-stream')
    const fileData = document?.fileData
    if (!fileName || !Buffer.isBuffer(fileData) || !fileData.length) {
      throw new Error('Select a valid recommendation document.')
    }
    const id = randomUUID()
    const uploadedAt = new Date().toISOString()
    this.database.prepare(`
      INSERT INTO recommendation_documents
        (id, employee_id, file_name, mime_type, file_data, size_bytes, uploaded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, normalizedId, fileName, mimeType, fileData, fileData.length, uploadedAt)
    return this.listRecommendationDocuments(normalizedId).find(item => item.id === id)
  }

  getRecommendationDocument(documentId) {
    const document = this.database.prepare(`
      SELECT id, file_name AS fileName, mime_type AS mimeType, file_data AS fileData
      FROM recommendation_documents
      WHERE id = ?
    `).get(String(documentId))
    if (!document) throw new Error('The recommendation document no longer exists.')
    return document
  }

  deleteRecommendationDocument(documentId) {
    const result = this.database.prepare(
      'DELETE FROM recommendation_documents WHERE id = ?',
    ).run(String(documentId))
    if (!result.changes) throw new Error('The recommendation document no longer exists.')
  }

  listRecommenders(employeeId) {
    const normalizedId = this.requireEmployee(employeeId)
    return this.database.prepare(`
      SELECT
        id,
        employee_id AS employeeId,
        full_name AS fullName,
        title,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM recommenders
      WHERE employee_id = ?
      ORDER BY created_at ASC, full_name ASC
    `).all(normalizedId)
  }

  saveRecommender(recommender) {
    const employeeId = this.requireEmployee(recommender?.employeeId)
    const fullName = String(recommender?.fullName ?? '').trim()
    const title = String(recommender?.title ?? '').trim()
    if (!fullName) throw new Error('Recommender full name is required.')
    if (!title) throw new Error('Recommender title is required.')
    const id = String(recommender?.id ?? '') || randomUUID()
    const existing = this.database.prepare(
      'SELECT created_at AS createdAt FROM recommenders WHERE id = ?',
    ).get(id)
    if (recommender?.id && !existing) throw new Error('The recommender no longer exists.')
    const now = new Date().toISOString()
    const createdAt = existing?.createdAt ?? now
    this.database.prepare(`
      INSERT INTO recommenders
        (id, employee_id, full_name, title, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        employee_id = excluded.employee_id,
        full_name = excluded.full_name,
        title = excluded.title,
        updated_at = excluded.updated_at
    `).run(id, employeeId, fullName, title, createdAt, now)
    return this.database.prepare(`
      SELECT
        id,
        employee_id AS employeeId,
        full_name AS fullName,
        title,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM recommenders
      WHERE id = ?
    `).get(id)
  }

  deleteRecommender(recommenderId) {
    const result = this.database.prepare(
      'DELETE FROM recommenders WHERE id = ?',
    ).run(String(recommenderId))
    if (!result.changes) throw new Error('The recommender no longer exists.')
  }

  checkpoint() {
    this.database.exec('PRAGMA wal_checkpoint(FULL)')
  }

  close() {
    this.database.close()
  }
}

module.exports = { TalentCompassStore }
