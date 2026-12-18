import { redis, json, pinOk, load } from '../lib/board.js';

export async function GET(req) {
  if (!pinOk(req)) return json({ error: 'pin' }, 401);
  if (!redis) return json({ error: 'no_db' }, 503);
  const b = await load();
  const v = new URL(req.url).searchParams.get('v');
  if (v !== null && Number(v) === b.ver) return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  return json({ board: b });
}
