import { describe, expect, it, vi } from 'vitest';
import { attachSocket, createRealtime, type SocketLike } from './index.js';

function createSocket() {
  const sent: string[] = [];
  const socket: SocketLike = { send: (value) => sent.push(value) };
  return { socket, sent };
}

describe('attachSocket', () => {
  it('does not echo an inbound message to its sender but forwards it to peers', () => {
    const hub = createRealtime();
    const sender = createSocket();
    const peer = createSocket();
    attachSocket(hub, sender.socket);
    attachSocket(hub, peer.socket);

    sender.socket.onmessage?.({ data: JSON.stringify({ event: 'chat.message', data: { text: 'hi' } }) });

    expect(sender.sent).toHaveLength(0);
    expect(peer.sent).toHaveLength(1);
    expect(JSON.parse(peer.sent[0] ?? '{}')).toMatchObject({
      event: 'chat.message',
      data: { text: 'hi' },
      channel: 'default',
    });
  });

  it('ignores malformed messages and preserves the previous message handler', () => {
    const hub = createRealtime();
    const socket = createSocket();
    const previous = vi.fn();
    socket.socket.onmessage = previous;
    attachSocket(hub, socket.socket);

    socket.socket.onmessage?.({ data: '{"event":42,"data":null}' });
    expect(socket.sent).toHaveLength(0);
    expect(previous).toHaveBeenCalledOnce();
  });

  it('restores the previous handler when unsubscribed', () => {
    const hub = createRealtime();
    const socket = createSocket();
    const previous = vi.fn();
    socket.socket.onmessage = previous;
    const subscription = attachSocket(hub, socket.socket);

    subscription.unsubscribe();
    expect(socket.socket.onmessage).toBe(previous);
  });
});
