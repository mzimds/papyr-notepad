import { randomId } from '../utils/id';

export interface Participant {
  id: string;
  name: string;
  color: string;
  /** Epoch ms of the last keystroke, used for the "editing" indicator. */
  typingAt: number;
  lastSeen: number;
  isDemo?: boolean;
}

type PresenceMessage =
  | { type: 'heartbeat'; noteId: string; participant: Participant }
  | { type: 'leave'; noteId: string; participantId: string }
  | { type: 'hello'; noteId: string };

const CHANNEL_NAME = 'papyr:presence';
const HEARTBEAT_MS = 2_000;
const STALE_MS = 6_000;

const ADJECTIVES = ['Amber', 'Quiet', 'Swift', 'Calm', 'Bright', 'Gentle', 'Lucky', 'Brave'];
const ANIMALS = ['Heron', 'Otter', 'Fox', 'Lynx', 'Finch', 'Panda', 'Koala', 'Wren'];
const PARTICIPANT_COLORS = ['#0F766E', '#7C3AED', '#B45309', '#BE185D', '#1D4ED8', '#4D7C0F'];

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] as T;
}

/** A per-tab identity. Kept in memory so duplicated tabs get distinct identities. */
export function createLocalParticipant(): Participant {
  return {
    id: randomId(8),
    name: `${pick(ADJECTIVES)} ${pick(ANIMALS)}`,
    color: pick(PARTICIPANT_COLORS),
    typingAt: 0,
    lastSeen: Date.now(),
  };
}

/**
 * Same-browser presence via BroadcastChannel. Each tab announces itself with heartbeats;
 * peers that stop sending heartbeats are dropped. This does not work across devices.
 */
export class PresenceChannel {
  private readonly channel: BroadcastChannel | null;
  private readonly peers = new Map<string, Participant>();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly noteId: string,
    private self: Participant,
    private readonly onChange: (peers: Participant[]) => void,
  ) {
    this.channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL_NAME) : null;
  }

  get supported(): boolean {
    return this.channel !== null;
  }

  start(): void {
    if (!this.channel) return;
    this.channel.onmessage = (event: MessageEvent<PresenceMessage>) => this.handle(event.data);
    this.post({ type: 'hello', noteId: this.noteId });
    this.beat();
    this.timer = setInterval(() => {
      this.beat();
      this.prune();
    }, HEARTBEAT_MS);
  }

  update(self: Participant): void {
    this.self = self;
    this.beat();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.post({ type: 'leave', noteId: this.noteId, participantId: this.self.id });
    this.channel?.close();
  }

  private beat(): void {
    this.post({ type: 'heartbeat', noteId: this.noteId, participant: { ...this.self, lastSeen: Date.now() } });
  }

  private post(message: PresenceMessage): void {
    this.channel?.postMessage(message);
  }

  private handle(message: PresenceMessage): void {
    if (message.noteId !== this.noteId) return;
    if (message.type === 'hello') this.beat();
    else if (message.type === 'heartbeat') {
      this.peers.set(message.participant.id, { ...message.participant, lastSeen: Date.now() });
      this.emit();
    } else if (this.peers.delete(message.participantId)) this.emit();
  }

  private prune(): void {
    const cutoff = Date.now() - STALE_MS;
    let changed = false;
    for (const [id, peer] of this.peers) {
      if (peer.lastSeen < cutoff) changed = this.peers.delete(id) || changed;
    }
    if (changed) this.emit();
  }

  private emit(): void {
    this.onChange([...this.peers.values()]);
  }
}
