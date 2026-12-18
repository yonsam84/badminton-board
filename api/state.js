import { redis, json, pinOk, load } from '../lib/board.js';

// 배포가 바뀌면 열려 있는 화면이 스스로 새로고침하도록 빌드 식별자를 내려준다.
const BUILD = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || 'dev';
const withBuild = (res) => (res.headers.set('x-build', BUILD), res);

export async function GET(req) {
  if (!pinOk(req)) return json({ error: 'pin' }, 401);
  if (!redis) return json({ error: 'no_db' }, 503);
  const b = await load();
  const v = new URL(req.url).searchParams.get('v');
  if (v !== null && Number(v) === b.ver) return withBuild(new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } }));
  return withBuild(json({ board: b }));
}
