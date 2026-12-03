/**
 * CyberBattleBoard — Zero-Backend P2P Multiplayer via PeerJS (WebRTC)
 * Adapted directly from Forty-Five's PeerTableClient so friends can play
 * head-to-head on GitHub Pages using a 5-character Room Code or Invite Link.
 */

const ROOM_PREFIX = 'cyberbattleboard-cbb-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 5) {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export class PeerBattleClient {
  constructor() {
    this.peer = null;
    this.conn = null;
    this.role = null; // 'host' | 'guest'
    this.roomCode = null;
    this.handlers = {
      onReady: () => {},
      onConnected: () => {},
      onMessage: () => {},
      onDisconnected: () => {},
      onError: () => {},
    };
  }

  on(event, fn) {
    if (this.handlers[event]) {
      this.handlers[event] = fn;
    }
  }

  isConnected() {
    return Boolean(this.conn && this.conn.open);
  }

  _checkPeerJs() {
    if (typeof window.Peer === 'undefined') {
      throw new Error(
        'Multiplayer library (PeerJS) failed to load. Check your connection and reload.'
      );
    }
  }

  hostRoom(requestedCode = null) {
    this.destroy();
    this._checkPeerJs();
    this.role = 'host';
    this.roomCode = (requestedCode || generateRoomCode()).toUpperCase();
    const peerId = `${ROOM_PREFIX}${this.roomCode}`;

    this.peer = new window.Peer(peerId, { debug: 0 });

    this.peer.on('open', () => {
      this.handlers.onReady(this.roomCode);
    });

    this.peer.on('connection', (conn) => {
      if (this.conn && this.conn.open) {
        conn.on('open', () => {
          conn.send({ type: 'room-full' });
          setTimeout(() => conn.close(), 150);
        });
        return;
      }
      this._attachConnection(conn);
    });

    this.peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        this.hostRoom(generateRoomCode());
        return;
      }
      this.handlers.onError(err.message || 'Connection error.');
    });
  }

  joinRoom(code) {
    this.destroy();
    this._checkPeerJs();
    const clean = String(code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (clean.length < 4) {
      this.handlers.onError('Please enter a valid 5-character room code.');
      return;
    }

    this.role = 'guest';
    this.roomCode = clean;
    this.peer = new window.Peer(undefined, { debug: 0 });

    this.peer.on('open', () => {
      const targetId = `${ROOM_PREFIX}${this.roomCode}`;
      const conn = this.peer.connect(targetId, { reliable: true });
      this._attachConnection(conn);
    });

    this.peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') {
        this.handlers.onError(
          `Room "${this.roomCode}" was not found. Check the code or ask the host to create a new room.`
        );
        return;
      }
      this.handlers.onError(err.message || 'Could not join room.');
    });
  }

  _attachConnection(conn) {
    this.conn = conn;

    conn.on('open', () => {
      this.handlers.onConnected();
    });

    conn.on('data', (data) => {
      if (data && data.type === 'room-full') {
        this.handlers.onError('That room already has two commanders.');
        this.destroy();
        return;
      }
      this.handlers.onMessage(data);
    });

    conn.on('close', () => {
      this.handlers.onDisconnected();
    });

    conn.on('error', (err) => {
      this.handlers.onError(err.message || 'Peer connection lost.');
    });
  }

  send(payload) {
    if (this.conn && this.conn.open) {
      this.conn.send(payload);
    }
  }

  destroy() {
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.role = null;
    this.roomCode = null;
  }
}
