// Run with `bun scripts/verify-online.mjs` while the API is up.
// Checks the room protocol: two seats, hand exchange, chances in state, resolve.
const base = 'http://127.0.0.1:5099';
const wsBase = 'ws://127.0.0.1:5099';

const created = await (await fetch(`${base}/api/rooms`, { method: 'POST' })).json();
const code = created.code;
await fetch(`${base}/api/rooms/${code}/join`, { method: 'POST' });
console.log('room', code);

const open = (name) => new Promise((resolve, reject) => {
  const ws = new WebSocket(`${wsBase}/api/rooms/${code}/socket`);
  const seen = { welcome: null, states: [], hands: null, resolves: [] };
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hand', hand: name }));
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.t === 'welcome') { seen.welcome = msg; resolve({ ws, seen }); }
    if (msg.t === 'state') seen.states.push(msg.state);
    if (msg.t === 'hands') seen.hands = msg.hands;
    if (msg.t === 'resolve') seen.resolves.push(msg);
  };
  ws.onerror = (e) => reject(e);
});

const a = await open('boxer');
const b = await open('cat');
await new Promise((r) => setTimeout(r, 700));

const last = a.seen.states.at(-1);
console.log('seat A', a.seen.welcome.seat, 'seat B', b.seen.welcome.seat);
console.log('state chances', last?.chances0, last?.chances1, 'hands', JSON.stringify(last?.hands));

// A holds a 400 ms charge, then commits. The palm should land on B.
a.ws.send(JSON.stringify({ t: 'input', a: 1, tick: last.tick }));
await new Promise((r) => setTimeout(r, 400));
const mid = a.seen.states.at(-1).tick;
a.ws.send(JSON.stringify({ t: 'input', a: 2, tick: mid }));
await new Promise((r) => setTimeout(r, 1200));

const after = a.seen.states.at(-1);
console.log('resolve frames', JSON.stringify(a.seen.resolves.slice(-1)));
console.log('after chances', after.chances0, after.chances1, 'phase', after.phase);
console.log('hand broadcast', JSON.stringify(a.seen.hands));
console.log('ticks/s', Math.round((after.tick - last.tick) / 1.9));

const ok = a.seen.hands?.[0] === 'boxer' && a.seen.hands?.[1] === 'cat'
  && Number.isInteger(after.chances0) && Number.isInteger(after.chances1)
  && (after.chances0 + after.chances1 < 6);
a.ws.close();
b.ws.close();
if (!ok) { console.error('FAIL'); process.exit(1); }
console.log('OK');
