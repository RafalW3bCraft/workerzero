import { existsSync } from 'node:fs';
import path from 'node:path';

export function dbPath() {
  if (process.env.DB_PATH) return path.resolve(process.env.DB_PATH);
  const legacy = path.resolve(process.env.WZ_DATA_DIR || 'data', 'workerzero.sqlite');
  // Existing alpha installs keep using their database until explicitly migrated.
  if (existsSync(legacy)) return legacy;
  return path.resolve('workerzero.db');
}
