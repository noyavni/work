export const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// Dates are kept as local 'YYYY-MM-DD' strings; never toISOString (it shifts to UTC).
export const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseDay = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k, n) => { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d); };
export const today = () => dayKey(new Date());
export const hh = h => `${Math.floor(h)}:${h % 1 ? '30' : '00'}`;
export const dayLabel = k => { const d = parseDay(k); return `יום ${DAY_NAMES[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}`; };
export const shortDay = k => { const d = parseDay(k); return `${d.getDate()}.${d.getMonth() + 1}`; };
export const durText = n => (n === 1 ? 'שעה' : n === 2 ? 'שעתיים' : `${n} שעות`);

export const DEFAULT_HOURS = { 0: [8, 18], 1: [8, 18], 2: [8, 18], 3: [8, 18], 4: [8, 18], 5: [8, 13], 6: null };
export const hoursFor = (profile, k) => (profile?.hours || DEFAULT_HOURS)[parseDay(k).getDay()] || null;

// Jobs that hold time: everything except declined requests.
// Declined requests and jobs handed to a colleague no longer take up the owner's time.
export const holding = jobs => jobs.filter(j => j.status !== 'declined' && j.status !== 'transferred');
export const overlaps = (jobs, day, start, dur, skipId) =>
  holding(jobs).some(j => (skipId == null || j.id !== skipId) && j.day === day && start < j.start + j.duration && j.start < start + dur);
export const isPast = (day, h) => { const n = new Date(); return day < today() || (day === today() && h <= n.getHours()); };

export function freeHours(profile, jobs, day, skipId) {
  const span = hoursFor(profile, day); if (!span) return [];
  const out = [];
  for (let h = span[0]; h < span[1]; h++) if (!isPast(day, h) && !overlaps(jobs, day, h, 1, skipId)) out.push(h);
  return out;
}
// How many whole hours fit from `start` before the next taken hour or the end of the day.
export function room(profile, jobs, day, start, skipId) {
  const span = hoursFor(profile, day); if (!span) return 0;
  let n = 0; while (start + n < span[1] && !overlaps(jobs, day, start + n, 1, skipId)) n++;
  return n;
}

export const waLink = (phone, text) => `https://wa.me/972${String(phone || '').replace(/\D/g, '').replace(/^0/, '')}?text=${encodeURIComponent(text)}`;
export const telLink = phone => `tel:${String(phone || '').replace(/[^\d+]/g, '')}`;

// Messages to clients: short, warm, first names, the way you'd text someone yourself.
const firstName = n => (n || '').trim().split(/\s+/)[0] || '';
const hi = j => (firstName(j.clientName) ? `היי ${firstName(j.clientName)}` : 'היי');
const sign = p => firstName(p.name);
const at = j => (j.address ? ` ב${j.address}` : '');
const whenWord = k => (k === today() ? 'היום' : k === addDays(today(), 1) ? 'מחר' : `ב${dayLabel(k)}`);
export const money = n => `₪${Number(n).toLocaleString('he-IL', { maximumFractionDigits: 2 })}`;
const agreed = j => (j.price != null && j.quoteStatus === 'accepted' ? `\nהמחיר כמו שסיכמנו: ${money(j.price)}` : '');
export const confirmText = (p, j) => `${hi(j)}, קבענו! נתראה ${whenWord(j.day)} ב-${hh(j.start)}${at(j)}.${agreed(j)}\nאם משהו משתנה, פשוט לכתוב לי כאן.\n${sign(p)}`;
// Price offer sent with a private link where the client approves it.
export const quoteText = (p, j, url) => `${hi(j)}, תודה על הפנייה!\nלגבי ${j.title || j.note || 'העבודה'} ${whenWord(j.day)} ב-${hh(j.start)}:\nהמחיר: ${money(j.price)}${j.priceNote ? `\n${j.priceNote}` : ''}\nלאישור ההצעה: ${url}\n${sign(p)}`;
// Handing a job to a colleague: one message to the colleague with the job, one to the client with the colleague.
const until = j => `${hh(j.start)} עד ${hh(j.start + j.duration)}`;
export const colleagueText = (p, j, c) => [
  `היי ${firstName(c.name)}, יש לי עבודה בשבילך:`,
  `${whenWord(j.day)}, ${until(j)}`.replace(/^ב/, ''),
  j.title || j.note ? `מה צריך: ${j.title || j.note}` : '',
  j.clientName || j.phone ? `לקוח: ${[j.clientName, j.phone].filter(Boolean).join(' · ')}` : '',
  j.address ? `כתובת: ${j.address}` : '',
  j.title && j.note ? `הערה של הלקוח: ${j.note}` : '',
  `תודה רבה!\n${sign(p)}`,
].filter(Boolean).join('\n');
export const transferClientText = (p, j, c) => `${hi(j)}, עדכון קטן: העבודה ${whenWord(j.day)} ב-${hh(j.start)}${at(j)} תתבצע על ידי ${c.name}${c.trade ? ` (${c.trade})` : ''}. המועד נשאר כמו שקבענו.\nהטלפון: ${c.phone}\nאם יש שאלות, אפשר לכתוב לי או ישירות ל${firstName(c.name)}.\n${sign(p)}`;
export const reminderText = (p, j) => `${hi(j)}, רק תזכורת קטנה: נתראה מחר ב-${hh(j.start)}${at(j)}.\nאם משהו השתנה, לכתוב לי ונסתדר.\n${sign(p)}`;

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const slugify = s => (s || '').trim().toLowerCase().replace(/[^a-z0-9֐-׿]+/g, '-').replace(/^-|-$/g, '') || uid();
