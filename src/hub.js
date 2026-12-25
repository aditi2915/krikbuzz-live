// WebSocket fan-out. With REDIS_URL, messages go through Redis pub/sub so every instance delivers them.
import { WebSocketServer } from 'ws';

const CHANNEL = 'krikbuzz';
const MAX_BUFFERED = 1_000_000; // drop a client this far behind; it reconnects and replays

export async function createHub(server, { redisUrl, loadMissed, onRemote }) {
  const rooms = new Map(); // matchId -> Set<ws>
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  let pub = null, sub = null;

  const send = (ws, text) => {
    if (ws.readyState !== ws.OPEN) return;
    if (ws.bufferedAmount > MAX_BUFFERED) return ws.terminate();
    ws.send(text);
  };

  function deliver(matchId, message) {
    const text = JSON.stringify(message); // serialise once, not once per client
    for (const ws of rooms.get(matchId) ?? []) {
      if (ws.queue) ws.queue.push({ seq: message.type === 'ball' ? message.seq : null, text });
      else send(ws, text);
    }
  }

  if (redisUrl) {
    const { default: Redis } = await import('ioredis');
    pub = new Redis(redisUrl);
    sub = new Redis(redisUrl);
    for (const r of [pub, sub]) r.on('error', (e) => console.error('redis', e.message));
    await sub.subscribe(CHANNEL);
    sub.on('message', (_, raw) => {
      const { matchId, message } = JSON.parse(raw);
      onRemote?.(matchId, message);
      deliver(matchId, message);
    });
  }

  wss.on('connection', async (ws, req) => {
    const params = new URL(req.url, 'http://x').searchParams;
    const matchId = params.get('matchId') || 'demo';
    const since = Math.max(0, Number.parseInt(params.get('since') ?? '0', 10) || 0);
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});

    // 1. Join the room first and queue live messages. 2. Send what was missed. 3. Flush the queue.
    // Nothing can fall in the gap, and nothing is sent twice or out of order.
    ws.queue = [];
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(ws);
    ws.on('close', () => rooms.get(matchId)?.delete(ws));
    try {
      let last = since;
      for (const ball of await loadMissed(matchId, since)) {
        send(ws, JSON.stringify(ball));
        last = ball.seq;
      }
      for (const m of ws.queue) if (m.seq === null || m.seq > last) send(ws, m.text);
      ws.queue = null;
    } catch (e) {
      console.error('replay failed', e.message);
      ws.close(1011);
    }
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 30000);

  return {
    redis: pub,
    viewers: (matchId) => rooms.get(matchId)?.size ?? 0,
    publish(matchId, message) {
      if (pub) pub.publish(CHANNEL, JSON.stringify({ matchId, message })).catch((e) => console.error('publish', e.message));
      else deliver(matchId, message);
    },
    close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      pub?.disconnect();
      sub?.disconnect();
    },
  };
}
