// Supabase Edge Function: receives forwarded emails and keeps their PDF attachments as invoices.
//
// How it works: an inbound-email service (written for Postmark's inbound webhook) gives you an address such as
// abc123@inbound.postmarkapp.com. Each professional forwards invoice emails to abc123+<their inbox token>@inbound.postmarkapp.com
// (a Gmail filter does it automatically). Postmark posts every email here as JSON; MailboxHash carries the token.
//
// Deploy:  supabase functions deploy invoices-inbound --no-verify-jwt
// Secret:  supabase secrets set INBOUND_KEY=<long random text>
// Webhook URL in Postmark:  https://<project>.supabase.co/functions/v1/invoices-inbound?key=<INBOUND_KEY>
//
// TO VERIFY with your inbound provider: the JSON field names used below (MailboxHash, ToFull, FromName, From,
// Subject, Date, Attachments[].Name/Content/ContentType) are Postmark's. Another provider needs this mapping changed.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ok = (msg: string, status = 200) => new Response(msg, { status });

Deno.serve(async req => {
  const url = new URL(req.url);
  if (req.method !== 'POST' || url.searchParams.get('key') !== Deno.env.get('INBOUND_KEY')) return ok('forbidden', 403);
  const mail = await req.json();
  const token = String(mail.MailboxHash || (mail.ToFull?.[0]?.MailboxHash ?? '')).trim();
  if (!token) return ok('no token');  // 200, so the provider does not retry
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: owner } = await db.from('profiles').select('id').eq('inbox_token', token).maybeSingle();
  if (!owner) return ok('unknown address');

  const pdfs = (mail.Attachments || []).filter((a: any) => /pdf/i.test(a.ContentType || '') || /\.pdf$/i.test(a.Name || '')).slice(0, 10);
  const sent = new Date(mail.Date || Date.now());
  const day = isNaN(+sent) ? new Date().toISOString().slice(0, 10) : sent.toISOString().slice(0, 10);
  for (const a of pdfs) {
    const bytes = Uint8Array.from(atob(a.Content), c => c.charCodeAt(0));
    if (bytes.length > 20 * 1024 * 1024) continue;
    const path = `${owner.id}/${crypto.randomUUID()}.pdf`;
    const up = await db.storage.from('invoices').upload(path, bytes, { contentType: 'application/pdf' });
    if (up.error) continue;
    // The date is the email's date for now; the app reads the real invoice date from the PDF the first time it opens.
    await db.from('invoices').insert({ owner: owner.id, invoice_date: day, supplier: String(mail.FromName || mail.From || '').slice(0, 80),
      subject: String(mail.Subject || '').slice(0, 160), file_path: path, file_name: String(a.Name || 'invoice.pdf').slice(0, 120), source: 'email' });
  }
  return ok(`saved ${pdfs.length}`);
});
