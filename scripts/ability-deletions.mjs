import Database from 'better-sqlite3';
import { readFileSync, writeFileSync, renameSync, existsSync, realpathSync, statSync } from 'node:fs';
import { resolve, dirname, basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';

// The ledger is security-sensitive operational data, never a public site asset.
const [command, dbArg, ledgerArg, ...extra] = process.argv.slice(2);
function fail(message) { throw new Error(message); }
function validate(value) {
  if (!value || value.format !== 'aidapass-deletions-v1' || !Array.isArray(value.deletions) || Object.keys(value).some(k => !['format','deletions'].includes(k))) fail('Invalid deletion ledger format.');
  const rows = new Map();
  for (const row of value.deletions) {
    if (!row || Object.keys(row).sort().join(',') !== 'deleted_at,id' || typeof row.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id) || typeof row.deleted_at !== 'string' || !Number.isFinite(Date.parse(row.deleted_at)) || new Date(row.deleted_at).toISOString() !== row.deleted_at) fail('Invalid tombstone; no changes applied.');
    const previous = rows.get(row.id);
    if (!previous || previous.deleted_at > row.deleted_at) rows.set(row.id, row);
  }
  return [...rows.values()].sort((a,b) => a.id.localeCompare(b.id));
}
function readLedger(path) { return validate(JSON.parse(readFileSync(path, 'utf8'))); }
try {
  if (!['export','replay'].includes(command) || !dbArg || !ledgerArg || extra.length) fail('Usage: node scripts/ability-deletions.mjs export|replay DB_PATH LEDGER_PATH');
  const dbPath = realpathSync(resolve(dbArg));
  const ledgerPath = existsSync(resolve(ledgerArg)) ? realpathSync(resolve(ledgerArg)) : join(realpathSync(dirname(resolve(ledgerArg))), basename(ledgerArg));
  if (dbPath.toLowerCase() === ledgerPath.toLowerCase() || [dbPath+'-wal',dbPath+'-shm'].some(p=>p.toLowerCase()===ledgerPath.toLowerCase())) fail('Database and ledger must be separate files.');
  if (existsSync(ledgerPath)) { const a=statSync(dbPath),b=statSync(ledgerPath); if(a.dev===b.dev&&a.ino===b.ino) fail('Ledger aliases database.'); }
  // Parse the entire input before opening a writable database or replacing a ledger.
  const existing = existsSync(ledgerPath) ? readLedger(ledgerPath) : command==='export' ? [] : fail('Ledger does not exist.');
  const db = new Database(dbPath, { readonly: command==='export', fileMustExist: true });
  try {
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');
    if (command === 'export') {
      const rows = validate({format:'aidapass-deletions-v1',deletions:[...existing,...db.prepare('SELECT id,deleted_at FROM ability_deletions').all()]});
      const tmp = ledgerPath + '.' + randomUUID() + '.tmp';
      writeFileSync(tmp, JSON.stringify({format:'aidapass-deletions-v1',deletions:rows},null,2)+'\n', {flag:'wx',mode:0o600});
      renameSync(tmp,ledgerPath);
      console.log(JSON.stringify({command,entries:rows.length}));
    } else {
      const account = db.prepare('DELETE FROM ability_accounts WHERE id=?');
      const attempt = db.prepare('DELETE FROM ability_attempts WHERE id=?');
      const tombstone = db.prepare('INSERT INTO ability_deletions(id,deleted_at) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET deleted_at=min(deleted_at,excluded.deleted_at)');
      let deletedAccounts=0, deletedAttempts=0;
      db.transaction(()=>{ for (const row of existing) { deletedAttempts+=attempt.run(row.id).changes;deletedAccounts+=account.run(row.id).changes;tombstone.run(row.id,row.deleted_at); } })();
      console.log(JSON.stringify({command,entries:existing.length,deletedAccounts,deletedAttempts}));
    }
  } finally { db.close(); }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Deletion ledger operation failed.');
  process.exitCode=1;
}
