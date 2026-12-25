const $ = (id) => document.getElementById(id);
const API = '/api/matches/demo';
const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
let session = store.get('session');
let balls = [];
let lastSeq = 0;
let open = null;
let retry = 0;

// textContent only, never innerHTML: chat and names are untrusted.
const el = (tag, text, attrs = {}) => Object.assign(document.createElement(tag), { textContent: text ?? '', ...attrs });

async function api(path, body) {
  const headers = { 'content-type': 'application/json' };
  if (session) headers.authorization = `Bearer ${session.token}`;
  let res;
  try {
    res = await fetch(path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers });
  } catch {
    throw new Error('No connection. Try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && session && !path.includes('/auth/')) { setSession(null); showAuth(); }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// ---------- live connection ----------
function connect() {
  // Ask a little before lastSeq so late AI commentary is picked up too; duplicates are merged.
  const since = Math.max(0, lastSeq - 20);
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=demo&since=${since}`);
  ws.onopen = () => { retry = 0; $('status').textContent = '● Live'; loadCard(); loadLeaders(); loadChat(); };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = () => {
    $('status').textContent = navigator.onLine ? 'Reconnecting…' : 'Offline';
    setTimeout(connect, Math.min(10000, 500 * 2 ** retry++) + Math.random() * 500); // jitter avoids a stampede
  };
}

function onMessage(m) {
  if (m.type === 'ball') {
    const i = balls.findIndex((b) => b.seq === m.seq);
    if (i >= 0) balls[i] = m;
    else balls = [...balls, m].sort((a, b) => a.seq - b.seq).slice(-60);
    lastSeq = Math.max(lastSeq, m.seq);
    scheduleRender();
  } else if (m.type === 'commentary') {
    const ball = balls.find((b) => b.seq === m.seq);
    if (ball) { ball.commentary = m.text; scheduleRender(); }
  } else if (m.type === 'chat') addChat(m);
  else if (m.type === 'leaderboard') loadLeaders();
  else if (m.type === 'summary') showSummary(m);
}

let queued = false;
function scheduleRender() {
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; render(); }, 50); // one repaint for a whole replay burst
}

const symbol = (b) => (b.wicket ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : String(b.runsBat));

function render() {
  const b = balls.at(-1);
  if (!b) return;
  store.set('balls', balls);
  $('teams').textContent = `${b.battingTeam} batting vs ${b.bowlingTeam}`;
  $('total').textContent = `${b.total}/${b.wickets}`;
  const chase = b.target ? (b.result ?? `Need ${b.target - b.total} off ${120 - b.legalBalls}`) : '';
  $('meta').textContent = `${b.overs} overs · RR ${b.runRate.toFixed(2)}${chase ? ` · ${chase}` : ''}`;
  $('players').textContent = `${b.bowler} to ${b.batter}`;
  $('thisover').replaceChildren(...balls.filter((x) => x.game === b.game && x.innings === b.innings && x.over === b.over)
    .map((x) => el('li', symbol(x))));
  $('feed-empty').hidden = true;
  $('balls').replaceChildren(...balls.slice(-30).reverse().map((x) => {
    const li = el('li');
    li.append(el('b', `${x.over - 1}.${x.ball}`), el('span', x.commentary), el('em', symbol(x)));
    return li;
  }));
  if (b.overComplete || b.inningsEnd || b.wicket || !open) loadCard();
}

// ---------- scorecard ----------
function table(head, rows) {
  const t = el('table');
  const tr = (cells, tag) => { const r = el('tr'); r.append(...cells.map((c) => el(tag, String(c)))); return r; };
  t.append(tr(head, 'th'), ...rows.map((r) => tr(r, 'td')));
  return t;
}

function renderCard(data) {
  if (!data) return;
  open = data.open;
  $('open-over').textContent = `Predict: innings ${open.innings}, over ${open.over}`;
  if (data.summary) showSummary(data.summary);
  if (!data.innings.length) return $('cards').replaceChildren(el('p', 'No balls yet.', { className: 'empty' }));
  $('cards').replaceChildren(...data.innings.flatMap((c) => [
    el('h2', `${c.team} ${c.total}/${c.wickets} (${c.overs})`),
    table(['Batter', 'R', 'B', '4s', '6s'], c.batting.map((p) => [p.name + (p.out ? '' : ' *'), p.runs, p.balls, p.fours, p.sixes])),
    table(['Bowler', 'O', 'R', 'W'], c.bowling.map((p) => [p.name, p.overs, p.runs, p.wickets])),
  ]));
}

async function loadCard() {
  try {
    const data = await api(`${API}/scorecard`);
    store.set('card', data);
    renderCard(data);
  } catch { renderCard(store.get('card')); }
}

function showSummary(s) {
  const list = el('ul');
  list.append(...s.highlights.map((h) => el('li', `★ ${h}`)));
  $('summary').replaceChildren(el('h2', `Innings ${s.innings} summary`), el('p', s.text), list);
  $('summary').hidden = false;
}

// ---------- predictions, leaderboard, chat ----------
async function loadLeaders() {
  try {
    const { leaderboard } = await api(`${API}/leaderboard`);
    $('leaders').replaceChildren(...(leaderboard.length
      ? leaderboard.map((r) => el('li', `${r.name}: ${r.points} pts`))
      : [el('p', 'No predictions yet. Be the first!', { className: 'empty' })]));
  } catch { $('leaders').replaceChildren(el('p', 'Could not load the leaderboard.', { className: 'empty' })); }
}

for (const button of document.querySelectorAll('.bucket')) {
  button.onclick = async () => {
    if (!session) return showAuth();
    if (!open) return;
    try {
      await api(`${API}/predictions`, { innings: open.innings, over: open.over, bucket: button.dataset.bucket });
      $('predict-msg').textContent = `Saved: ${button.dataset.bucket} for over ${open.over}.`;
    } catch (e) { $('predict-msg').textContent = e.message; }
    loadCard();
  };
}

const seenChat = new Set();
function addChat(m) {
  if (seenChat.has(m.id)) return;
  seenChat.add(m.id);
  $('messages').querySelector('.empty')?.remove();
  const li = el('li');
  li.append(el('b', `${m.name}: `), el('span', m.text));
  $('messages').append(li);
  $('messages').scrollTop = $('messages').scrollHeight;
}

async function loadChat() {
  try {
    const { messages } = await api(`${API}/chat`);
    messages.forEach(addChat);
    if (!seenChat.size) $('messages').replaceChildren(el('li', 'No messages yet.', { className: 'empty' }));
  } catch { $('chat-msg').textContent = 'Could not load chat.'; }
}

$('chat-form').onsubmit = async (e) => {
  e.preventDefault();
  if (!session) return showAuth();
  try {
    await api(`${API}/chat`, { text: $('chat-text').value });
    $('chat-text').value = '';
    $('chat-msg').textContent = '';
  } catch (err) { $('chat-msg').textContent = err.message; }
};

// ---------- ask (with voice) ----------
async function askMatch(speak) {
  if (!session) return showAuth();
  $('answer').textContent = 'Checking the scorebook…';
  try {
    const { answer } = await api(`${API}/ask`, { question: $('ask-text').value });
    $('answer').textContent = answer;
    if (speak) speechSynthesis.speak(new SpeechSynthesisUtterance(answer));
  } catch (e) { $('answer').textContent = e.message; }
}
$('ask-form').onsubmit = (e) => { e.preventDefault(); askMatch(false); };

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Recognition) {
  $('mic').hidden = false;
  $('mic').onclick = () => {
    const rec = new Recognition();
    rec.lang = 'en-IN';
    rec.onresult = (e) => { $('ask-text').value = e.results[0][0].transcript; askMatch(true); };
    rec.onerror = () => { $('answer').textContent = 'Could not hear that. Check microphone permission.'; };
    rec.start();
    $('answer').textContent = 'Listening…';
  };
}

// ---------- accounts and tabs ----------
let signup = false;
function setSession(s) {
  session = s;
  store.set('session', s);
  $('account').textContent = s ? `Log out ${s.user.name}` : 'Log in';
}
function showAuth() { if (!$('auth').open) $('auth').showModal(); }
$('account').onclick = () => (session ? setSession(null) : showAuth());
$('auth-close').onclick = () => $('auth').close();
$('auth-switch').onclick = () => {
  signup = !signup;
  $('auth-title').textContent = signup ? 'Sign up' : 'Log in';
  $('name-row').hidden = !signup;
  $('auth-switch').textContent = signup ? 'Have an account? Log in' : 'New here? Sign up';
};
$('auth-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    setSession(await api(`/api/auth/${signup ? 'signup' : 'login'}`, Object.fromEntries(new FormData(e.target))));
    $('auth-msg').textContent = '';
    $('auth').close();
  } catch (err) { $('auth-msg').textContent = err.message; }
};

for (const tab of document.querySelectorAll('nav button')) {
  tab.onclick = () => {
    for (const other of document.querySelectorAll('nav button')) {
      other.removeAttribute('aria-current');
      $(other.dataset.tab).hidden = true;
    }
    tab.setAttribute('aria-current', 'page');
    $(tab.dataset.tab).hidden = false;
    if (tab.dataset.tab === 'card' || tab.dataset.tab === 'predict') loadCard();
  };
}

// ---------- start ----------
setSession(session);
balls = store.get('balls') ?? [];      // last known score shows instantly, even offline
render();
renderCard(store.get('card'));
try {
  const { matches } = await api('/api/matches');
  const serverSeq = matches[0].lastSeq;
  if (balls.length && (balls.at(-1).seq > serverSeq || serverSeq - balls.at(-1).seq > 60)) balls = [];
  lastSeq = balls.at(-1)?.seq ?? Math.max(0, serverSeq - 40);
} catch { $('status').textContent = 'Offline'; lastSeq = balls.at(-1)?.seq ?? 0; }
connect();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
