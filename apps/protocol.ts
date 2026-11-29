export type Status = 'connecting' | 'live' | 'offline' | 'ended' | 'reconnecting' | 'unavailable' | 'capacity';

export type Snapshot = {
  handle: string;
  status: Status;
  title?: string;
  name?: string;
  avatar?: string;
  avatarAlternates?: string[];
  roomId?: string;
  startedAt?: number;
  observedAt: number;
  connectionMs?: number;
  metrics: {
    viewers?: number;
    peakViewers?: number;
    observedSeconds?: number;
    likes?: number;
    comments: number;
    gifts: number;
    diamonds?: number;
    follows?: number;
    shares?: number;
    joins: number;
    subscriptions?: number;
  };
  history: { at: number; viewers: number | null }[];
  chat: { id: string; at: number; user: string; text: string; avatar?: string }[];
  events: { id: string; at: number; label: string; detail?: string; image?: string }[];
  supporters?: { user: string; gifts: number; diamonds?: number }[];
  battle?: { participants: { user: string; score?: number; avatar?: string }[]; endsAt?: number; status?: string; result?: string };
  message?: string;
};
