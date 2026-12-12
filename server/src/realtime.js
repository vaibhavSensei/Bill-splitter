import { Server } from 'socket.io';

/**
 * LIVE UPDATES (Socket.io)
 *
 * Everyone who opens a shared bill joins a "room" named after it. After
 * any change (someone joins, claims an item, marks paid...) the server
 * sends the updated bill to everyone in that room, so all phones show the
 * same thing without refreshing.
 *
 * All changes still go through the normal HTTP API (validated, saved in
 * MongoDB). The socket is only used to tell people that something changed.
 * So if a socket drops, nothing is lost: the client just fetches the bill
 * again when it reconnects.
 */

let io = null;
const room = (shareId) => `bill:${shareId}`;
export const SHARE_ID_REGEX = /^[\w-]{6,32}$/;

export function initRealtime(httpServer) {
  io = new Server(httpServer);
  io.on('connection', (socket) => {
    socket.on('join', (shareId) => {
      if (typeof shareId === 'string' && SHARE_ID_REGEX.test(shareId)) {
        socket.join(room(shareId));
      }
    });
    socket.on('leave', (shareId) => {
      if (typeof shareId === 'string') socket.leave(room(shareId));
    });
  });
  return io;
}

/** Sends the updated bill to everyone viewing it. Does nothing in tests without a socket server. */
export function broadcastBill(shareId, bill) {
  io?.to(room(shareId)).emit('bill:updated', bill);
}

export async function closeRealtime() {
  if (io) {
    await io.close();
    io = null;
  }
}
