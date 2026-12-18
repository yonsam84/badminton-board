import { Redis } from '@upstash/redis';

// Vercel Marketplace의 Upstash Redis를 연결하면 아래 환경변수가 자동으로 들어온다.
const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
export const redis = url && token ? new Redis({ url, token }) : null;

export const CAP = 4;
export const MAXN = 12;
export const MAX_PLAYERS = 300;
const KEY = 'bdm:board';
const LOCK = 'bdm:lock';
const PIN = process.env.BOARD_PIN || '0000';

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export const pinOk = (req) => req.headers.get('x-pin') === PIN;
export const validLoc = (l) => l === 'u' || /^[cq][1-5]$/.test(l);

// 처음 한 번만: 테스트 인원 사람1~40을 미배정에 넣는다.
function seed() {
  const players = {};
  const t = Date.now();
  for (let i = 1; i <= 40; i++) players['seed' + String(i).padStart(2, '0')] = { name: '사람' + i, loc: 'u', ord: t + i };
  return { ver: 1, players };
}

export async function load() {
  let b = await redis.get(KEY);
  if (!b) {
    await redis.set(KEY, seed(), { nx: true });
    b = await redis.get(KEY);
  }
  return b;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RELEASE = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

// 모든 변경은 잠금 안에서 한 번에 하나씩 처리한다. 동시에 같은 코트에 넣어도 정원 검사가 겹치지 않는다.
export async function mutate(fn) {
  const tok = Math.random().toString(36).slice(2);
  let got = false;
  for (let i = 0; i < 30 && !got; i++) {
    got = (await redis.set(LOCK, tok, { nx: true, px: 3000 })) === 'OK';
    if (!got) await sleep(80 + Math.random() * 80);
  }
  if (!got) return { error: 'busy', board: await load() };
  try {
    const b = await load();
    const error = fn(b);
    if (error) return { error, board: b };
    b.ver = (b.ver || 0) + 1;
    await redis.set(KEY, b);
    return { board: b };
  } finally {
    await redis.eval(RELEASE, [LOCK], [tok]).catch(() => {});
  }
}

export const members = (b, loc) =>
  Object.entries(b.players)
    .filter(([, p]) => p.loc === loc)
    .sort((a, c) => a[1].ord - c[1].ord || (a[0] < c[0] ? -1 : 1))
    .map(([id]) => id);
