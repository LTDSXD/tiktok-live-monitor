import type { Snapshot } from './protocol.ts';

type ListUpdate<T> = { keep: number; append: T[] };

export type SnapshotUpdate = Omit<Snapshot, 'chat' | 'events' | 'history'> & {
  chat: ListUpdate<Snapshot['chat'][number]>;
  events: ListUpdate<Snapshot['events'][number]>;
  history?: Snapshot['history'];
};

function listUpdate<T extends { id: string }>(previous: T[], next: T[]): ListUpdate<T> {
  const first = next[0];
  const offset = first ? previous.findIndex(item => item.id === first.id) : -1;
  const keep = offset < 0 ? 0 : previous.length - offset;
  if (keep > next.length || (keep && !previous.slice(offset).every((item, i) => item.id === next[i].id))) {
    return { keep: 0, append: next };
  }
  return { keep, append: next.slice(keep) };
}

export function createUpdate(previous: Snapshot, next: Snapshot): SnapshotUpdate {
  const { chat, events, history, ...fields } = next;
  const sameHistory = history.length === previous.history.length &&
    history[0] === previous.history[0] && history.at(-1) === previous.history.at(-1);
  return {
    ...fields,
    chat: listUpdate(previous.chat, chat),
    events: listUpdate(previous.events, events),
    history: sameHistory ? undefined : history,
  };
}

export function applyUpdate(previous: Snapshot, update: SnapshotUpdate): Snapshot {
  function apply<T>(list: T[], { keep, append }: ListUpdate<T>) {
    return keep ? [...list.slice(-keep), ...append] : append;
  }
  return {
    ...update,
    chat: apply(previous.chat, update.chat),
    events: apply(previous.events, update.events),
    history: update.history ?? previous.history,
  };
}
