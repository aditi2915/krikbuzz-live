// 50 WebSocket fans for 20s. Usage: npm run loadtest -- https://your-app.onrender.com
import WebSocket from 'ws';

const url = (process.argv[2] || 'http://localhost:3000').replace(/^http/, 'ws').replace(/\/$/, '');
const CLIENTS = 50;
const { matches } = await (await fetch(`${url.replace(/^ws/, 'http')}/api/matches`)).json();
const since = matches[0].lastSeq;

const arrivals = new Map(); // seq -> arrival time at each client
const sockets = Array.from({ length: CLIENTS }, () => {
  const ws = new WebSocket(`${url}/ws?matchId=demo&since=${since}`);
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.type !== 'ball') return;
    if (!arrivals.has(m.seq)) arrivals.set(m.seq, []);
    arrivals.get(m.seq).push(Date.now());
  });
  ws.on('error', (e) => console.error(e.message));
  return ws;
});

setTimeout(() => {
  const full = [...arrivals.values()].slice(1, -1); // skip the edges of the window
  const complete = full.filter((t) => t.length === CLIENTS).length;
  const spread = Math.max(...full.map((t) => Math.max(...t) - Math.min(...t)));
  console.log(`balls: ${full.length}, delivered to all ${CLIENTS} clients: ${complete}, worst gap between first and last client: ${spread} ms`);
  sockets.forEach((ws) => ws.close());
  process.exit(full.length && complete === full.length && spread < 1000 ? 0 : 1);
}, 20000);
