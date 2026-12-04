// Data layer. Two backends with one API:
//  - Supabase, when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set (real accounts, shared data)
//  - local demo, otherwise (everything in this browser's localStorage)
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_HOURS, addDays, today, overlaps, uid, freeHours } from './util.js';

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const sb = URL && KEY ? createClient(URL, KEY) : null;
export const mode = sb ? 'supabase' : 'local';

// ---------- mapping between app objects and database rows ----------
// The database keeps a day plus start and end times within it ('08:00:00'); the app works in hours (8, 9.5).
const toTime = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round(h % 1 * 60)).padStart(2, '0')}:00`;
const fromTime = t => { const [a, b] = String(t).split(':').map(Number); return a + (b || 0) / 60; };
const fromTimes = (day, s, e) => ({ day, start: fromTime(s), duration: fromTime(e) - fromTime(s) });
const fromRow = r => ({
  id: r.id, ...fromTimes(r.day, r.start_time, r.end_time), kind: r.kind, status: r.status, allDay: !!r.all_day,
  title: r.title || '', clientName: r.client_name || '', phone: r.phone || '', address: r.address || '', note: r.note || '',
  transferTo: r.transferred_to || null,
  price: r.price != null ? +r.price : null, priceNote: r.price_note || '', quoteStatus: r.quote_status || null, quoteToken: r.quote_token || null,
});
const toRow = j => ({
  id: j.id, day: j.day, start_time: toTime(j.start), end_time: toTime(j.start + j.duration), kind: j.kind, status: j.status, all_day: !!j.allDay,
  title: j.title || null, client_name: j.clientName || null, phone: j.phone || null, address: j.address || null, note: j.note || null,
  transferred_to: j.transferTo || null,
  price: j.price ?? null, price_note: j.priceNote || null, quote_status: j.quoteStatus || null,
});

// ---------- local demo backend ----------
const LS = 'yoman.app.v1';
const listeners = new Set();
// Random client requests for the demo, each in a free working hour within the next two weeks.
const FIRST = ['נועה', 'איתי', 'מיכל', 'עומר', 'שרה', 'דוד', 'ליאת', 'אורי', 'תמר', 'רועי', 'הילה', 'משה', 'ענבל', 'גיא', 'רחל', 'אבי', 'שני', 'יעל', 'עידו', 'מאיה'];
const LAST = ['כהן', 'לוי', 'מזרחי', 'פרץ', 'ביטון', 'אזולאי', 'פרידמן', 'שפירא', 'גולן', 'בן דוד', 'אוחיון', 'קפלן', 'רוזן', 'חדד'];
const STREETS = ['הרצל', 'ויצמן', 'בן גוריון', 'רוטשילד', 'הנשיא', 'ז׳בוטינסקי', 'הדקל', 'האלה', 'הגפן', 'יעקב', 'סירקין', 'מוסקוביץ'];
const CITIES = ['רחובות', 'נס ציונה', 'יבנה', 'ראשון לציון', 'גדרה', 'מזכרת בתיה'];
const NOTES = ['המפסק בלוח קופץ כל כמה ימים', 'שקע במטבח לא עובד', 'התקנת גוף תאורה בסלון', 'הוספת שקע במרפסת', 'החלפת לוח חשמל ישן', 'נקודה למזגן בחדר שינה',
  'תאורה בחצר שלא נדלקת', 'בדיקת חשמל לפני כניסה לדירה', 'התקנת מאוורר תקרה', 'ריח שרוף מאחד השקעים', 'הארקה לדוד שמש', 'החלפת מפסק פחת', 'עמדת טעינה לרכב חשמלי', 'נורות שמהבהבות בכל הבית'];
const pickOne = a => a[Math.floor(Math.random() * a.length)];
function addSamples(data, n) {
  for (let i = 0, tries = 0; i < n && tries < 200; tries++) {
    const day = addDays(today(), 1 + Math.floor(Math.random() * 14));
    const free = freeHours(data.profile, data.jobs, day); if (!free.length) continue;
    const name = `${pickOne(FIRST)} ${pickOne(LAST)}`;
    data.jobs.push({ id: uid(), day, start: pickOne(free), duration: 1, kind: 'request', status: 'pending', title: '', clientName: name,
      phone: `05${pickOne([0, 2, 3, 4, 8])}-555${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`,
      address: `${pickOne(STREETS)} ${1 + Math.floor(Math.random() * 60)}, ${pickOne(CITIES)}`, note: pickOne(NOTES) });
    i++;
  }
  return data;
}
function loadLocal() {
  try {
    const v = JSON.parse(localStorage.getItem(LS));
    if (v && v.profile && Array.isArray(v.jobs)) {
      // One-time: send every upcoming approved client job back to the requests screen for approval again.
      if (!v.reapprove1) { const t = today(); v.jobs = v.jobs.map(j => j.kind !== 'block' && j.status === 'approved' && j.day >= t ? { ...j, status: 'pending' } : j); v.reapprove1 = true; localStorage.setItem(LS, JSON.stringify(v)); }
      // One-time: ten random client requests to try the requests screen with.
      if (!v.sample10) { addSamples(v, 10); v.sample10 = true; localStorage.setItem(LS, JSON.stringify(v)); }
      return v;
    }
  } catch { /* fall through */ }
  const t = today(), work = n => { let k = t; while (n > 0) { k = addDays(k, 1); if (new Date(k + 'T12:00').getDay() !== 6) n--; } return k; }, d1 = work(1), d2 = work(2);
  return addSamples({
    profile: { name: 'מור חשמל', trade: 'חשמלאי', phone: '050-5550100', slug: 'mor', hours: DEFAULT_HOURS, colleagues: [
      { id: 'c1', name: 'אלון לוי', trade: 'חשמלאי', phone: '054-5550188' },
      { id: 'c2', name: 'שירן דהן', trade: 'חשמלאית', phone: '052-5550145' },
    ] },
    jobs: [
      { id: 'ex1', day: d1, start: 8, duration: 2, kind: 'job', status: 'pending', title: 'בדיקת מערכת חשמל', clientName: 'רונית כהן', phone: '052-5550134', address: 'הרצל 12, רחובות', note: '' },
      { id: 'ex2', day: d1, start: 12, duration: 1, kind: 'block', status: 'approved', title: 'איסוף ציוד מהספק' },
      { id: 'ex3', day: d1, start: 14, duration: 1, kind: 'request', status: 'pending', clientName: 'דנה אברהם', phone: '050-5550172', address: 'ויצמן 30, רחובות', note: 'המפסק בלוח קופץ כל ערב' },
      { id: 'ex4', day: d2, start: 9, duration: 3, kind: 'job', status: 'pending', title: 'החלפת לוח חשמל', clientName: 'יוסי מזרחי', phone: '053-5550121', address: 'הדקל 7, יבנה', note: '' },
      { id: 'ex5', day: addDays(t, -6), start: 10, duration: 1, kind: 'job', status: 'approved', title: 'התקנת שקע במטבח', clientName: 'רונית כהן', phone: '052-5550134', address: 'הרצל 12, רחובות', note: '' },
    ],
    reapprove1: true, sample10: true,
  }, 10);
}
let local = mode === 'local' ? loadLocal() : null;
const saveLocal = () => { try { localStorage.setItem(LS, JSON.stringify(local)); } catch { /* storage full or blocked */ } listeners.forEach(f => f()); };
// Keep the first seed, so random sample requests don't change on every reload.
if (local) { try { if (!localStorage.getItem(LS)) localStorage.setItem(LS, JSON.stringify(local)); } catch { /* blocked */ } }
window.addEventListener?.('storage', e => { if (e.key === LS && mode === 'local') { local = loadLocal(); listeners.forEach(f => f()); } });

// ---------- auth ----------
export async function getUser() {
  if (!sb) return { id: 'local', email: 'demo' };
  const { data } = await sb.auth.getSession();
  return data.session?.user || null;
}
export function onAuth(cb) {
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((_e, s) => cb(s?.user || null));
  return () => data.subscription.unsubscribe();
}
export async function sendCode(email) {
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw error;
}
export async function verifyCode(email, token) {
  const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
}
export async function signOut() { if (sb) await sb.auth.signOut(); }

// ---------- owner: profile ----------
export async function getProfile() {
  if (!sb) return { colleagues: [], ...local.profile };
  const user = await getUser();
  const { data, error } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (error) throw error;
  return data ? { name: data.name, trade: data.trade, phone: data.phone, slug: data.slug, hours: data.hours || DEFAULT_HOURS, colleagues: data.colleagues || [] } : null;
}
export async function saveProfile(p) {
  if (!sb) { local.profile = { ...local.profile, ...p }; saveLocal(); return; }
  const user = await getUser();
  const { error } = await sb.from('profiles').upsert({ id: user.id, name: p.name, trade: p.trade, phone: p.phone, slug: p.slug, hours: p.hours, colleagues: p.colleagues || [] });
  if (error) throw error.code === '23505' ? new Error('הכתובת הזו כבר תפוסה. נסו כתובת אחרת.') : error;
}

// ---------- owner: jobs ----------
export async function listJobs() {
  if (!sb) return local.jobs.slice();
  const { data, error } = await sb.from('jobs').select('*').gte('day', addDays(today(), -90)).order('day').order('start_time');
  if (error) throw error;
  return data.map(fromRow);
}
export async function saveJob(j) {
  const job = { id: j.id || uid(), ...j };
  if (!sb) { const i = local.jobs.findIndex(x => x.id === job.id); if (i < 0) local.jobs.push(job); else local.jobs[i] = job; saveLocal(); return job; }
  const user = await getUser();
  const row = toRow(job); if (!j.id) delete row.id;
  const { data, error } = await sb.from('jobs').upsert({ ...row, owner: user.id }).select().single();
  if (error) throw error;
  return fromRow(data);
}
export async function deleteJob(id) {
  if (!sb) { local.jobs = local.jobs.filter(j => j.id !== id); saveLocal(); return; }
  const { error } = await sb.from('jobs').delete().eq('id', id);
  if (error) throw error;
}
// Calls cb whenever the owner's jobs change (another device, or a client's request). Returns unsubscribe.
export function watchJobs(cb) {
  if (!sb) { listeners.add(cb); return () => listeners.delete(cb); }
  const ch = sb.channel('jobs').on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, () => cb()).subscribe();
  return () => sb.removeChannel(ch);
}

// ---------- public booking page (no login) ----------
export async function publicProfile(slug) {
  if (!sb) return local.profile.slug === slug ? { name: local.profile.name, trade: local.profile.trade, hours: local.profile.hours } : null;
  const { data, error } = await sb.rpc('public_profile', { p_slug: slug });
  if (error) throw error;
  return data?.[0] || null;
}
// Only times, never who: [{day,start,duration}]
export async function publicBusy(slug) {
  if (!sb) return local.jobs.filter(j => j.status !== 'declined' && j.status !== 'transferred').map(({ day, start, duration }) => ({ day, start, duration, status: 'approved' }));
  const { data, error } = await sb.rpc('public_busy', { p_slug: slug, p_from: today(), p_to: addDays(today(), 31) });
  if (error) throw error;
  return data.map(r => ({ ...fromTimes(r.day, r.start_time, r.end_time), status: 'approved' }));
}
export async function bookRequest(slug, r) {
  if (!sb) {
    if (overlaps(local.jobs, r.day, r.start, 1)) throw new Error('taken');
    local.jobs.push({ id: uid(), day: r.day, start: r.start, duration: 1, kind: 'request', status: 'pending', clientName: r.name, phone: r.phone, address: r.address, note: r.note, title: '' });
    saveLocal(); return;
  }
  const { error } = await sb.rpc('book_request', { p_slug: slug, p_day: r.day, p_start: toTime(r.start), p_end: toTime(r.start + 1), p_name: r.name, p_phone: r.phone, p_address: r.address, p_note: r.note || '' });
  if (error) throw new Error(/taken|closed/.test(error.message) ? 'taken' : error.message);
}
// ---------- public quote page (no login): the client approves or declines a price ----------
export async function publicQuote(token) {
  if (!sb) {
    const j = local.jobs.find(x => x.quoteToken === token && x.quoteStatus); if (!j) return null;
    const p = local.profile;
    return { business: p.name, trade: p.trade, phone: p.phone, day: j.day, start: j.start, duration: j.duration, clientName: (j.clientName || '').split(' ')[0],
      address: j.address, price: j.price, priceNote: j.priceNote, quoteStatus: j.quoteStatus, status: j.status };
  }
  const { data, error } = await sb.rpc('public_quote', { p_token: token });
  if (error) throw error;
  const r = data?.[0]; if (!r) return null;
  return { business: r.business, trade: r.trade, phone: r.phone, ...fromTimes(r.day, r.start_time, r.end_time), clientName: r.client_name, address: r.address,
    price: r.price != null ? +r.price : null, priceNote: r.price_note || '', quoteStatus: r.quote_status, status: r.status };
}
export async function quoteRespond(token, accept) {
  if (!sb) {
    const j = local.jobs.find(x => x.quoteToken === token);
    if (!j || j.quoteStatus !== 'sent' || !['pending', 'approved'].includes(j.status)) throw new Error('not open');
    j.quoteStatus = accept ? 'accepted' : 'declined'; saveLocal(); return j.quoteStatus;
  }
  const { data, error } = await sb.rpc('quote_respond', { p_token: token, p_accept: accept });
  if (error) throw new Error(/not open/.test(error.message) ? 'not open' : error.message);
  return data;
}
export function addDemoRequests(n = 10) { if (!sb) { addSamples(local, n); saveLocal(); } }
export function resetDemo() { if (!sb) { localStorage.removeItem(LS); local = loadLocal(); saveLocal(); } }

// Block whole days: fills every free working hour of each day with a block. Booked jobs stay as they are.
export async function blockDays(blocks) {
  if (!sb) { local.jobs.push(...blocks.map(b => ({ id: uid(), ...b }))); saveLocal(); return; }
  const user = await getUser();
  const { error } = await sb.from('jobs').insert(blocks.map(b => { const r = toRow(b); delete r.id; return { ...r, owner: user.id }; }));
  if (error) throw error;
}
export async function deleteJobs(ids) {
  if (!sb) { local.jobs = local.jobs.filter(j => !ids.includes(j.id)); saveLocal(); return; }
  const { error } = await sb.from('jobs').delete().in('id', ids);
  if (error) throw error;
}
