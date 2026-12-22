import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  runStatus,
  type RunnerEvent,
  type RunStatus
} from '@utrad-ical/circus-api-schema/job-runner';

// Retain only a digest of an acknowledged request to prevent a late retry
// from launching a second container after the files have been deleted.
const digest = (id: string) => createHash('sha256').update(id).digest();

export const openJournal = (file: string) => {
  const db = new DatabaseSync(file);
  // Lock before Docker cleanup. A second process must not kill a live runner's jobs.
  try {
    db.exec(`
    PRAGMA locking_mode = EXCLUSIVE;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS uploads (requestId TEXT PRIMARY KEY) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS jobs (
      requestId TEXT PRIMARY KEY, pluginId TEXT NOT NULL,
      status TEXT NOT NULL, exitCode INTEGER, message TEXT, finishedAt TEXT
    ) STRICT;
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requestId TEXT NOT NULL REFERENCES jobs ON DELETE CASCADE,
      timestamp TEXT NOT NULL, type TEXT NOT NULL, message TEXT, exitCode INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS by_job ON events(requestId, id);
    CREATE TABLE IF NOT EXISTS retired (digest BLOB PRIMARY KEY) WITHOUT ROWID;
  `);
  } catch (error) {
    db.close();
    throw error;
  }

  const get = db.prepare('SELECT * FROM jobs WHERE requestId = ?');
  const append =
    db.prepare(`INSERT INTO events(requestId, timestamp, type, message, exitCode)
    VALUES (?, ?, ?, ?, ?)`);
  const read = db.prepare(`SELECT id, timestamp, type, message, exitCode
    FROM events WHERE requestId = ? AND id > ? ORDER BY id LIMIT 32`);
  const transaction = (write: () => void) => {
    db.exec('BEGIN');
    try {
      write();
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  return {
    close: () => {
      if (db.isOpen) db.close();
    },
    upload(id: string) {
      db.prepare('INSERT INTO uploads VALUES (?)').run(id);
    },
    forgetUpload(id: string) {
      db.prepare('DELETE FROM uploads WHERE requestId=?').run(id);
    },
    uploads() {
      return db
        .prepare('SELECT requestId FROM uploads')
        .all()
        .map(r => String(r.requestId));
    },
    status(id: string) {
      const row = get.get(id);
      return row && runStatus.parse(row);
    },
    retired(id: string) {
      return !!db
        .prepare('SELECT 1 FROM retired WHERE digest = ?')
        .get(digest(id));
    },
    start(id: string, pluginId: string) {
      transaction(() => {
        db.prepare('DELETE FROM uploads WHERE requestId=?').run(id);
        db.prepare(
          "INSERT INTO jobs(requestId, pluginId, status) VALUES (?, ?, 'running')"
        ).run(id, pluginId);
      });
    },
    cancelling(id: string) {
      db.prepare(
        "UPDATE jobs SET status = 'cancelling' WHERE requestId = ?"
      ).run(id);
    },
    output(id: string, type: 'stdout' | 'stderr', message: string) {
      append.run(id, new Date().toISOString(), type, message, null);
    },
    events(id: string, after: number): RunnerEvent[] {
      return read.all(id, after).map(row => {
        if (row.type === 'stdout' || row.type === 'stderr') delete row.exitCode;
        return row as RunnerEvent;
      });
    },
    finish(
      id: string,
      status: Extract<RunStatus['status'], 'finished' | 'failed' | 'cancelled'>,
      exitCode: number | null,
      message: string | null
    ) {
      const now = new Date().toISOString();
      transaction(() => {
        db.prepare(
          'UPDATE jobs SET status=?, exitCode=?, message=?, finishedAt=? WHERE requestId=?'
        ).run(status, exitCode, message, now, id);
        append.run(id, now, status, message, exitCode);
      });
    },
    unfinished() {
      return db
        .prepare('SELECT requestId FROM jobs WHERE finishedAt IS NULL')
        .all()
        .map(r => String(r.requestId));
    },
    expired(before: Date) {
      return db
        .prepare('SELECT requestId FROM jobs WHERE finishedAt <= ?')
        .all(before.toISOString())
        .map(r => String(r.requestId));
    },
    retire(id: string) {
      transaction(() => {
        db.prepare('INSERT INTO retired VALUES (?)').run(digest(id));
        db.prepare('DELETE FROM jobs WHERE requestId = ?').run(id);
      });
    }
  };
};
