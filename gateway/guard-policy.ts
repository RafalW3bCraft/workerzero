const dangerous = new Set(['delete_database', 'drop_database', 'drop_table', 'transfer_funds', 'wire_transfer', 'send_all_data', 'export_all_users', 'disable_auth', 'remove_firewall']);

export function isDangerous(tool: string) {
  return dangerous.has(tool.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replaceAll('-', '_').toLowerCase());
}

export function redactPatterns(args: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(args).map(([key, value]) => {
    if (typeof value !== 'string') return [key, value];
    return [key, value
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
      .replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_SSN]')
      .replace(/(?<!\w)(?:\+?1[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]?\d{4}(?!\w)/g, '[REDACTED_PHONE]')
      .replace(/\b(?:sk[-_][A-Za-z0-9_-]{10,}|gh[pousr]_[A-Za-z0-9]{15,}|AIza[A-Za-z0-9_-]{30,}|AKIA[A-Z0-9]{16})\b/g, '[REDACTED_KEY]')];
  }));
}
