// Consume a count-only receipt from a read-only database inspection.
export function checkSessionMigrationPreflight(receipt) {
  if (!receipt || !Number.isSafeInteger(receipt.incompatibleSessions) || receipt.incompatibleSessions !== 0) {
    throw new Error('SESSION_MIGRATION_PREFLIGHT_BLOCKED');
  }
  return 'PASS';
}

// CLI accepts only a sanitized count receipt; never connects to a database.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('invalid arguments');
    console.log(checkSessionMigrationPreflight(JSON.parse(readFileSync(process.argv[2], 'utf8'))));
  } catch {
    console.error('SESSION_MIGRATION_PREFLIGHT_BLOCKED');
    process.exitCode = 1;
  }
}
