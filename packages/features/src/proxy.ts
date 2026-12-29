/** /api على نفس دومين الموقع → الـAPI، عشان الكوكيز تشتغل سليم. بيمرر SSE من غير تخزين */
const FORWARD = ['cookie', 'content-type', 'x-requested-with', 'idempotency-key', 'origin', 'x-forwarded-for', 'accept'];
const BACK = ['content-type', 'content-disposition', 'cache-control', 'x-content-type-options'];

export async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (path.some((p) => p === '..' || p === '.' || /[\\/]/.test(p)) || path[0] === 'webhooks') return new Response(null, { status: 404 });
  const base = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
  const headers = new Headers();
  for (const h of FORWARD) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  const url = `${base}/${path.map(encodeURIComponent).join('/')}${new URL(req.url).search}`;
  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: req.method, headers, redirect: 'manual', cache: 'no-store', signal: req.signal,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer(),
    });
  } catch {
    return Response.json({ message: 'السيرفر مش متاح' }, { status: 502 });
  }
  const out = new Headers();
  for (const h of BACK) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  for (const c of upstream.headers.getSetCookie()) out.append('set-cookie', c);
  return new Response(upstream.body, { status: upstream.status, headers: out });
}
