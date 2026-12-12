import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getSharedBill, getSharedSplit } from './api.js';

/**
 * Loads a shared bill and keeps it up to date live.
 *
 *  - Loads the bill over HTTP first.
 *  - Joins the bill's Socket.io room; every 'bill:updated' replaces our copy.
 *  - After a reconnect (phone slept, Wi-Fi dropped) it loads the bill again,
 *    so no change is missed.
 *  - Every time the bill changes, it reloads the split (amounts, UPI links).
 *    If two answers arrive out of order, the older one is ignored.
 */
export function useLiveBill(shareId) {
  const [bill, setBill] = useState(null);
  const [split, setSplit] = useState(null);
  const [error, setError] = useState(null);
  const [connected, setConnected] = useState(false);
  const splitRequest = useRef(0);

  const reload = useCallback(() => {
    getSharedBill(shareId)
      .then((d) => {
        setBill(d.bill);
        setError(null);
      })
      .catch((e) => setError(e));
  }, [shareId]);

  // initial load + live updates
  useEffect(() => {
    reload();
    const socket = io({ transports: ['websocket', 'polling'] });
    socket.on('connect', () => {
      setConnected(true);
      socket.emit('join', shareId);
      reload(); // catch anything we missed while disconnected
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('bill:updated', (b) => {
      if (b?.shareId === shareId) setBill(b);
    });
    return () => {
      socket.emit('leave', shareId);
      socket.disconnect();
    };
  }, [shareId, reload]);

  // recompute amounts whenever the bill changes
  useEffect(() => {
    if (!bill) return;
    const n = ++splitRequest.current;
    getSharedSplit(shareId)
      .then((s) => n === splitRequest.current && setSplit(s))
      .catch(() => n === splitRequest.current && setSplit(null));
  }, [bill, shareId]);

  return { bill, setBill, split, error, connected, reload };
}
