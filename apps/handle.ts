export function normalizeHandle(value: string) {
  return value.trim().replace(/^@/, '').toLowerCase();
}

export function validHandle(value: string) {
  return /^[a-z0-9_](?:[a-z0-9_.]{0,22}[a-z0-9_])?$/.test(value);
}
