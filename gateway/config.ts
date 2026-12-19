import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { validConnectorArgs, validateConnector } from './connectors.js';

export type Field = { type: 'string' | 'number' | 'boolean'; required?: boolean; maxLength?: number };
export type Tool = {
  name: string; url: string; method: 'POST' | 'PUT'; agents: string[]; denied?: boolean;
  connector?: 'github-merge' | 'stripe-test-refund';
  approval?: boolean; redact: string[]; fields: Record<string, Field>;
  callsPerMinute: number; quota: number; credentialEnv?: string; resultFields: string[];
};
export type Config = { version: 1; retentionDays: number; tools: Tool[] };
export const canonical = (value: any): string => JSON.stringify(value, function (_key, v) {
  return v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v;
});
export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const ident = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
export function validateConfig(input: unknown): Config {
  const c = input as Config;
  if (!c || c.version !== 1 || !Number.isInteger(c.retentionDays) || c.retentionDays < 1 || c.retentionDays > 3650 || !Array.isArray(c.tools) || !c.tools.length) throw Error('Invalid policy configuration');
  const names = new Set<string>();
  for (const t of c.tools) {
    if (!t || typeof t.name !== 'string' || !ident.test(t.name) || names.has(t.name) || t.method !== (t.connector === 'github-merge' ? 'PUT' : 'POST')) throw Error('Invalid or duplicate tool');
    names.add(t.name);
    const u = new URL(t.url);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.hash || u.search) throw Error('Tool URL must be a fixed HTTP(S) URL without credentials, query, or fragment');
    if (!Array.isArray(t.agents) || !t.agents.length || !t.agents.every(a => typeof a === 'string' && ident.test(a))) throw Error('Invalid agent permissions');
    if (!Number.isSafeInteger(t.callsPerMinute) || t.callsPerMinute < 1 || !Number.isSafeInteger(t.quota) || t.quota < 1) throw Error('Invalid call limits');
    if (!t.fields || typeof t.fields !== 'object' || Array.isArray(t.fields) || !Array.isArray(t.redact)) throw Error('Invalid fields');
    for (const [name, f] of Object.entries(t.fields)) {
      if (!ident.test(name) || ['__proto__', 'constructor', 'prototype'].includes(name) || !f || !['string', 'number', 'boolean'].includes(f.type)) throw Error('Invalid field');
      if (f.required !== undefined && typeof f.required !== 'boolean') throw Error('Invalid required flag');
      if (f.maxLength !== undefined && (!Number.isInteger(f.maxLength) || f.maxLength < 1 || f.maxLength > 16000)) throw Error('Invalid length');
    }
    if (!t.redact.every(f => Object.hasOwn(t.fields, f) && t.fields[f].type === 'string')) throw Error('Only declared string fields can be redacted');
    if (!Array.isArray(t.resultFields) || !t.resultFields.every(f => ident.test(f) && !['__proto__','constructor','prototype'].includes(f))) throw Error('Invalid result fields');
    if ([t.denied, t.approval].some(v => v !== undefined && typeof v !== 'boolean')) throw Error('Invalid policy flag');
    if (t.credentialEnv !== undefined && !/^[A-Z][A-Z0-9_]{0,80}$/.test(t.credentialEnv)) throw Error('Invalid credential variable');
    validateConnector(t);
  }
  return c;
}
export function loadConfig(file: string) { return validateConfig(JSON.parse(readFileSync(file, 'utf8'))); }
export function validateArgs(tool: Tool, args: unknown): args is Record<string, string | number | boolean> {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return false;
  const a = args as Record<string, unknown>;
  if (!validConnectorArgs(tool, a)) return false;
  if (Object.keys(a).some(k => !Object.hasOwn(tool.fields, k))) return false;
  return Object.entries(tool.fields).every(([k, f]) => {
    const v = a[k];
    if (v === undefined) return !f.required;
    return typeof v === f.type && (typeof v !== 'number' || Number.isFinite(v)) && (typeof v !== 'string' || v.length <= (f.maxLength ?? 4000));
  });
}
export function sanitize(tool: Tool, args: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(args).map(([k, v]) => [k, tool.redact.includes(k) ? '[REDACTED]' : v]));
}
