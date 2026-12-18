import { createHash } from 'node:crypto';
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

// 명단은 저장소가 아니라 Vercel 환경변수 BOARD_MEMBERS(쉼표 구분)에 둔다. 공개 저장소에 회원 이름이 남지 않게.
// 명단 값이 바뀌면 다음 조회 때 보드를 새 명단으로 초기화한다 (모두 미배정). 값이 없으면 테스트 인원 사람1~40.
const roster = () => {
  const names = (process.env.BOARD_MEMBERS || '').split(/[,\n]/).map((n) => n.trim()).filter((n) => n && n.length <= MAXN);
  return names.length ? names : Array.from({ length: 40 }, (_, i) => '사람' + (i + 1));
};
const rosterTag = () => createHash('sha1').update(roster().join(',')).digest('hex').slice(0, 12);

function seed(ver = 0) {
  const players = {};
  const t = Date.now();
  roster().forEach((name, i) => (players['m' + String(i + 1).padStart(3, '0')] = { name, loc: 'u', ord: t + i }));
  return { ver: ver + 1, seed: rosterTag(), players };
}

export async function load() {
  let b = await redis.get(KEY);
  if (!b || b.seed !== rosterTag()) {
    const fresh = seed(b?.ver || 0);
    if (!b) await redis.set(KEY, fresh, { nx: true });
    else await redis.set(KEY, fresh);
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
