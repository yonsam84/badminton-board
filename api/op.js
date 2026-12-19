import { redis, json, pinOk, mutate, members, validLoc, CAP, MAXN, MAX_PLAYERS } from '../lib/board.js';

const okId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id);
const cleanName = (n) => (typeof n === 'string' ? n.trim() : '');

const ops = {
  add(b, { people }) {
    if (!Array.isArray(people) || !people.length || people.length > 50) return 'name';
    if (Object.keys(b.players).length + people.length > MAX_PLAYERS) return 'too_many';
    const t = Date.now();
    for (const [i, p] of people.entries()) {
      const name = cleanName(p?.name);
      if (!okId(p?.id) || !name || name.length > MAXN) return 'name';
      if (!b.players[p.id]) b.players[p.id] = { name, loc: 'u', ord: t + i };
    }
  },
  del(b, { id }) {
    if (!b.players[id]) return 'gone';
    delete b.players[id];
  },
  rename(b, { id, name }) {
    const n = cleanName(name);
    if (!b.players[id]) return 'gone';
    if (!n || n.length > MAXN) return 'name';
    b.players[id].name = n;
  },
  move(b, { ids, to }) {
    if (!validLoc(to) || !Array.isArray(ids)) return 'bad';
    const live = ids.filter((id) => b.players[id] && b.players[id].loc !== to);
    if (!live.length) return ids.some((id) => b.players[id]) ? undefined : 'gone';
    if (to !== 'u' && members(b, to).length + live.length > CAP) return 'full';
    const t = Date.now();
    live.forEach((id, i) => Object.assign(b.players[id], { loc: to, ord: t + i }));
  },
  swap(b, { q, to }) {
    if (!/^q[1-5]$/.test(q) || !/^c[1-5]$/.test(to)) return 'bad';
    const qm = members(b, q);
    if (qm.length < CAP) return 'short';
    const t = Date.now();
    members(b, to).forEach((id, i) => Object.assign(b.players[id], { loc: 'u', ord: t + i }));
    qm.slice(0, CAP).forEach((id, i) => Object.assign(b.players[id], { loc: to, ord: t + 10 + i }));
  },
  swapPos(b, { a, b: c }) {
    const A = b.players[a], C = b.players[c];
    if (!A || !C) return 'gone';
    if (A.loc !== C.loc || A.loc[0] !== 'c') return 'bad';
    [A.ord, C.ord] = [C.ord, A.ord];
  },
  // 대기열 순서 바꾸기: from 대기열을 to 자리로 옮기고 나머지는 한 칸씩 밀림 (인원 무관)
  qorder(b, { from, to }) {
    if (!/^q[1-5]$/.test(from) || !/^q[1-5]$/.test(to)) return 'bad';
    if (from === to) return;
    const g = [1, 2, 3, 4, 5].map((i) => members(b, 'q' + i));
    const [moved] = g.splice(+from[1] - 1, 1);
    if (!moved.length) return 'gone';
    g.splice(+to[1] - 1, 0, moved);
    g.forEach((ids, k) => ids.forEach((id) => (b.players[id].loc = 'q' + (k + 1))));
  },
  clear(b, { court }) {
    if (!/^c[1-5]$/.test(court)) return 'bad';
    const t = Date.now();
    members(b, court).forEach((id, i) => Object.assign(b.players[id], { loc: 'u', ord: t + i }));
  },
};

// 완전히 빈 대기열이 생기면 아래 대기열을 위로 당겨 중간에 빈 줄이 없게 함
function compactQueues(b) {
  const g = [1, 2, 3, 4, 5].map((i) => members(b, 'q' + i)).filter((ids) => ids.length);
  g.forEach((ids, k) => ids.forEach((id) => (b.players[id].loc = 'q' + (k + 1))));
}

export async function POST(req) {
  if (!pinOk(req)) return json({ error: 'pin' }, 401);
  if (!redis) return json({ error: 'no_db' }, 503);
  const body = await req.json().catch(() => null);
  const fn = body && Object.hasOwn(ops, body.op) && ops[body.op];
  if (!fn) return json({ error: 'bad' }, 400);
  const r = await mutate((b) => fn(b, body) || compactQueues(b));
  return json(r, r.error ? 409 : 200);
}
