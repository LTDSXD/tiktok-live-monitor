import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

type Counter = { day: string; count: number };

export function createQuota(limit: number, path?: string) {
  let counter: Counter = { day: '', count: 0 };
  if (path) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    try {
      const saved = JSON.parse(readFileSync(path, 'utf8')) as Counter;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(saved.day) || !Number.isSafeInteger(saved.count) || saved.count < 0) {
        throw new Error('Invalid quota state');
      }
      counter = saved;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  return {
    reserve(now = Date.now()) {
      const day = new Date(now).toISOString().slice(0, 10);
      const count = counter.day === day ? counter.count : 0;
      if (count >= limit) return false;
      const next = { day, count: count + 1 };
      if (path) {
        const temp = path + '.tmp';
        writeFileSync(temp, JSON.stringify(next) + '\n', { mode: 0o600, flush: true });
        renameSync(temp, path);
      }
      counter = next;
      return true;
    },
  };
}
