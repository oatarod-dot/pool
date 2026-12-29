// app/api/state/route.js — وضعیت قفل پُل برای UI
import { PASSWORD_SET, checkAuth } from '../../../lib/bridge';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  return Response.json({ locked: PASSWORD_SET, ok: checkAuth(req) });
}
