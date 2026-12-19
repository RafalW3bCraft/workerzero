import type { Store } from './store.js';
import type { Tool } from './config.js';
import { limitReason, readContext } from './decisions.js';

export function evaluate(db: Store, agent: string, tool: Tool | undefined, now: number): string | null {
  return limitReason(agent, tool, readContext(db, agent, tool?.name ?? '', now));
}
export function reserve(db: Store, agent: string, tool: string, now: number) {
  db.prepare(`INSERT INTO usage VALUES(?,?,?,1,1) ON CONFLICT(agent,tool) DO UPDATE SET
    calls=CASE WHEN ?-started>=60000 THEN 1 ELSE calls+1 END,
    started=CASE WHEN ?-started>=60000 THEN ? ELSE started END, total=total+1`).run(agent, tool, now, now, now, now);
}
