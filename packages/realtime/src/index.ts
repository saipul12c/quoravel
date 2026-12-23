/**
 * @quoravel/realtime
 *
 * Transport-agnostic realtime primitives: named channels, presence tracking
 * and a WebSocket adapter contract. No WebSocket library is bundled; wire
 * your server (`ws`, Bun, uWebSockets, ...) through `attachSocket()`.
 */

export interface RealtimeMessage<T = unknown> {
  event: string;
  data: T;
  channel?: string;
  timestamp?: number;
}

export type RealtimeHandler<T = unknown> = (message: RealtimeMessage<T>) => void;

export interface Subscription {
  unsubscribe(): void;
}

export class Channel {
  private readonly handlers = new Set<RealtimeHandler>();

  constructor(readonly name: string) {}

  subscribe(handler: RealtimeHandler): Subscription {
    this.handlers.add(handler);
    return { unsubscribe: () => { this.handlers.delete(handler); } };
  }

  /** Delivers a message to every subscriber. Returns the delivery count. */
  publish(message: RealtimeMessage): number {
    let delivered = 0;
    for (const handler of [...this.handlers]) {
      handler(message);
      delivered++;
    }
    return delivered;
  }

  get subscriberCount(): number {
    return this.handlers.size;
  }

  clear(): void {
    this.handlers.clear();
  }
}

/** Channel that tracks members and emits join/leave events. */
export class PresenceChannel extends Channel {
  private readonly members = new Map<string, number>();

  join(memberId: string): void {
    if (this.members.has(memberId)) return;
    this.members.set(memberId, Date.now());
    this.publish({
      event: 'presence.join',
      data: { memberId },
      channel: this.name,
      timestamp: Date.now(),
    });
  }

  leave(memberId: string): void {
    if (!this.members.delete(memberId)) return;
    this.publish({
      event: 'presence.leave',
      data: { memberId },
      channel: this.name,
      timestamp: Date.now(),
    });
  }

  get memberIds(): string[] {
    return [...this.members.keys()];
  }
}

export class RealtimeHub {
  private readonly channelMap = new Map<string, Channel>();
  private readonly anyHandlers = new Set<RealtimeHandler>();
  private factory: (name: string) => Channel = (name) => new Channel(name);

  /** Allows `presence` or other channel subclasses. */
  setChannelFactory(factory: (name: string) => Channel): this {
    this.factory = factory;
    return this;
  }

  channel(name: string): Channel {
    const existing = this.channelMap.get(name);
    if (existing) return existing;
    const channel = this.factory(name);
    this.channelMap.set(name, channel);
    return channel;
  }

  subscribe(channelName: string, handler: RealtimeHandler): Subscription {
    return this.channel(channelName).subscribe(handler);
  }

  /** Publishes to a channel and to `onAny` listeners. */
  publish(channelName: string, event: string, data: unknown): number {
    const message: RealtimeMessage = {
      event,
      data,
      channel: channelName,
      timestamp: Date.now(),
    };
    const delivered = this.channel(channelName).publish(message);
    for (const handler of [...this.anyHandlers]) handler(message);
    return delivered;
  }

  /** Publishes to every known channel. */
  broadcast(event: string, data: unknown): number {
    const message: RealtimeMessage = { event, data, timestamp: Date.now() };
    let delivered = 0;
    for (const channel of this.channelMap.values()) delivered += channel.publish(message);
    for (const handler of [...this.anyHandlers]) handler(message);
    return delivered;
  }

  onAny(handler: RealtimeHandler): Subscription {
    this.anyHandlers.add(handler);
    return { unsubscribe: () => { this.anyHandlers.delete(handler); } };
  }

  get channelNames(): string[] {
    return [...this.channelMap.keys()];
  }

  clear(): void {
    for (const channel of this.channelMap.values()) channel.clear();
    this.channelMap.clear();
    this.anyHandlers.clear();
  }
}

/** Minimal socket shape accepted by `attachSocket` (works with `ws` and browser WebSocket). */
export interface SocketLike {
  send(data: string): void;
  onmessage?: ((event: { data: unknown }) => void) | null;
}

export interface AttachSocketOptions {
  channel?: string;
  decode?: (raw: string) => RealtimeMessage | null;
}

function defaultDecode(raw: string): RealtimeMessage | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      'event' in parsed &&
      typeof parsed.event === 'string' &&
      parsed.event.length > 0 &&
      'data' in parsed
    ) {
      return parsed as RealtimeMessage;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Bridges a socket to a hub channel. Messages received from this socket are
 * published to other subscribers but are not echoed back to their sender.
 */
export function attachSocket(
  hub: RealtimeHub,
  socket: SocketLike,
  options: AttachSocketOptions = {},
): Subscription {
  const channelName = options.channel ?? 'default';
  const decode = options.decode ?? defaultDecode;
  let handlingInboundMessage = false;

  const subscription = hub.subscribe(channelName, (message) => {
    if (!handlingInboundMessage) socket.send(JSON.stringify(message));
  });

  const previous = socket.onmessage;
  const handler = (event: { data: unknown }): void => {
    if (typeof event.data === 'string') {
      const message = decode(event.data);
      if (message && typeof message.event === 'string' && message.event.length > 0) {
        handlingInboundMessage = true;
        try {
          hub.publish(channelName, message.event, message.data);
        } finally {
          handlingInboundMessage = false;
        }
      }
    }
    previous?.(event);
  };
  socket.onmessage = handler;

  return {
    unsubscribe: () => {
      subscription.unsubscribe();
      if (socket.onmessage === handler) socket.onmessage = previous ?? null;
    },
  };
}

export function createRealtime(): RealtimeHub {
  return new RealtimeHub();
}
