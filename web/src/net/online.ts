import { applySnapshot, snapshotOf, type SimSnapshot } from '../sim/snapshot';
import { Sim } from '../sim/sim';
import type { InputAction } from '../sim/sim';

export type NetStatus = 'idle' | 'connecting' | 'waiting' | 'playing' | 'lost' | 'error' | 'closed';

export interface NetEvents {
  onStatus(status: NetStatus, detail?: string): void;
  onSeat(seat: number): void;
  onPeer(joined: boolean): void;
  onState(snapshot: SimSnapshot): void;
  onResolve(outcome: number, chances0: number, chances1: number): void;
  onHands?(hands: [string, string]): void;
}

/** `ws://host/api/rooms/CODE/socket` — derived from the page origin so it works behind a proxy. */
export const socketUrl = (code: string): string => {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/api/rooms/${code}/socket`;
};

export class OnlineClient {
  private ws: WebSocket | null = null;
  private closedByUser = false;
  private retry = 0;
  private reconnectTimer: number | undefined;
  private hand = '';
  seat = -1;
  code = '';

  constructor(private readonly events: NetEvents) {}

  async create(name: string): Promise<string> {
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error(`Could not create a room (${res.status})`);
    const body = (await res.json()) as { code: string };
    return body.code;
  }

  async join(code: string, name: string): Promise<void> {
    this.code = code.trim().toUpperCase();
    this.events.onStatus('connecting');
    const res = await fetch(`/api/rooms/${encodeURIComponent(this.code)}/join`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (res.status === 404) throw new Error('No room with that code. Check the four characters.');
    if (res.status === 409) throw new Error('That room is already full.');
    if (!res.ok) throw new Error(`Could not join the room (${res.status})`);
    this.connect();
  }

  connect(): void {
    this.closedByUser = false;
    const ws = new WebSocket(socketUrl(this.code));
    this.ws = ws;

    ws.onopen = () => { this.retry = 0; this.events.onStatus('waiting'); };
    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try { msg = JSON.parse(String(event.data)) as Record<string, unknown>; } catch { return; }
      this.handle(msg);
    };
    ws.onclose = () => {
      if (this.closedByUser) { this.events.onStatus('closed'); return; }
      this.events.onStatus('lost');
      this.scheduleReconnect();
    };
    ws.onerror = () => this.events.onStatus('error', 'Connection failed. Is the game server running?');
  }

  private scheduleReconnect(): void {
    if (this.retry >= 5) return;
    const wait = Math.min(1200 * 2 ** this.retry, 8000);
    this.retry += 1;
    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = window.setTimeout(() => this.connect(), wait);
  }

  private handle(msg: Record<string, unknown>): void {
    switch (msg.t) {
      case 'welcome': {
        this.seat = Number(msg.seat ?? -1);
        this.events.onSeat(this.seat);
        this.events.onStatus(msg.started ? 'playing' : 'waiting');
        if (this.hand) this.sendHand(this.hand);
        if (msg.state) this.events.onState(msg.state as SimSnapshot);
        break;
      }
      case 'peer':
        this.events.onPeer(Boolean(msg.joined));
        this.events.onStatus(msg.joined ? 'playing' : 'waiting');
        break;
      case 'state':
        this.events.onState(msg.state as SimSnapshot);
        break;
      case 'resolve':
        this.events.onResolve(Number(msg.outcome), Number(msg.chances0), Number(msg.chances1));
        break;
      case 'hands': {
        const hands = msg.hands;
        if (Array.isArray(hands) && hands.length === 2) {
          this.events.onHands?.([String(hands[0]), String(hands[1])]);
        }
        break;
      }
      case 'error':
        this.events.onStatus('error', String(msg.message ?? 'Server error'));
        break;
      default:
        break;
    }
  }

  sendInput(action: InputAction, tick: number): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ t: 'input', a: action, tick }));
  }

  /** Cosmetics only; the server fans this out so both tables see the same skins. */
  sendHand(hand: string): void {
    this.hand = hand;
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: 'hand', hand }));
  }

  rematch(): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: 'rematch' }));
  }

  close(): void {
    this.closedByUser = true;
    window.clearTimeout(this.reconnectTimer);
    this.ws?.close();
    this.ws = null;
  }
}

/** Local helper so the match screen can render remote state without owning a socket. */
export const mirror = (target: Sim, snap: SimSnapshot): void => applySnapshot(target, snap);

export { snapshotOf };
