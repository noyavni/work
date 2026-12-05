// Supabase Edge Function: the bridge to Morning (Green Invoice).
// The browser never sees the Morning API secret: it is saved here, in a table the browser cannot read,
// and every call to Morning is made from this function.
//
// Deploy:  supabase functions deploy morning
// Actions (POST JSON with the user's login token):
//   { action: 'status' }                         -> { connected, sandbox }
//   { action: 'save_keys', id, secret, sandbox } -> checks the keys with Morning, then saves them
//   { action: 'preview', doc }                   -> { file }  base64 PDF of the quote, nothing is created
//   { action: 'create', doc }                    -> { id, number, url }  the quote is created (and emailed if the client has an email)
//
// TO VERIFY against Morning's API reference before going live (not checked from here):
//   base URLs, POST /account/token -> { token }, POST /documents/preview -> { file },
//   POST /documents -> { id, number, url }, document type 10 = price quote, and the vatType codes.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const API = { live: 'https://api.greeninvoice.co.il/api/v1', sandbox: 'https://sandbox.d.greeninvoice.co.il/api/v1' };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function morningToken(base: string, id: string, secret: string) {
  const r = await fetch(`${base}/account/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, secret }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.token) throw new Error(d.errorMessage || 'מורנינג לא אישר את המפתחות');
  return d.token as string;
}

// Only the fields the app sends; anything else in the request is dropped.
function cleanDoc(doc: any) {
  const s = (v: unknown, n = 300) => String(v ?? '').slice(0, n);
  return {
    type: 10, lang: 'he', currency: 'ILS',
    vatType: doc.vatIncluded ? 1 : 0,
    description: s(doc.description, 120),
    remarks: s(doc.remarks, 1500),
    client: { name: s(doc.client?.name, 80), phone: s(doc.client?.phone, 20), address: s(doc.client?.address, 160), city: s(doc.client?.city, 60),
      emails: doc.client?.email ? [s(doc.client.email, 120)] : [], add: true },
    income: (doc.rows || []).slice(0, 20).map((r: any) => ({ description: s(r.description, 200), quantity: Number(r.quantity) || 1, price: Number(r.price) || 0,
      currency: 'ILS', vatType: doc.vatIncluded ? 1 : 0 })),
  };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return json({ error: 'צריך להתחבר' }, 401);
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const body = await req.json();

    if (body.action === 'save_keys') {
      const base = body.sandbox ? API.sandbox : API.live;
      await morningToken(base, body.id, body.secret);
      const { error } = await admin.from('morning_keys').upsert({ owner: user.id, key_id: body.id, key_secret: body.secret, sandbox: !!body.sandbox });
      if (error) throw error;
      return json({ connected: true, sandbox: !!body.sandbox });
    }
    const { data: keys } = await admin.from('morning_keys').select('*').eq('owner', user.id).maybeSingle();
    if (body.action === 'status') return json({ connected: !!keys, sandbox: !!keys?.sandbox });
    if (body.action === 'disconnect') { await admin.from('morning_keys').delete().eq('owner', user.id); return json({ connected: false }); }
    if (!keys) return json({ error: 'מורנינג לא מחובר. מחברים בהגדרות.' }, 400);

    const base = keys.sandbox ? API.sandbox : API.live;
    const token = await morningToken(base, keys.key_id, keys.key_secret);
    const path = body.action === 'preview' ? '/documents/preview' : body.action === 'create' ? '/documents' : null;
    if (!path) return json({ error: 'unknown action' }, 400);
    const r = await fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(cleanDoc(body.doc)) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return json({ error: d.errorMessage || `מורנינג החזיר שגיאה (${r.status})` }, 502);
    return json(body.action === 'preview' ? { file: d.file } : { id: d.id, number: d.number, url: d.url?.he || d.url?.origin || '' });
  } catch (e) {
    return json({ error: (e as Error).message || 'שגיאה' }, 500);
  }
});
