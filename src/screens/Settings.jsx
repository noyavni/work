import { useState } from 'react';
import * as store from '../store.js';
import { copy, useToast } from '../components.jsx';
import { DAY_NAMES, DEFAULT_HOURS, hh, slugify, waLink, uid } from '../util.js';

const TRADES = ['חשמלאי', 'אינסטלטור', 'טכנאי מזגנים', 'הנדימן', 'צבעי', 'מנעולן', 'טכנאי מכשירי חשמל', 'אחר'];
const H = Array.from({ length: 17 }, (_, i) => i + 6); // 6:00 - 22:00

export const bookingUrl = slug => `${location.origin}${location.pathname}#/book/${encodeURIComponent(slug)}`;

export default function Settings({ profile, setProfile, onSaved, onboarding }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({ name: '', trade: 'חשמלאי', phone: '', slug: '', colleagues: [], ...(profile || {}), hours: { ...DEFAULT_HOURS, ...(profile?.hours || {}) } }));
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const setHour = (d, i, v) => { const cur = f.hours[d] || [8, 17]; const n = [...cur]; n[i] = +v; setF({ ...f, hours: { ...f.hours, [d]: n } }); };
  const toggle = d => setF({ ...f, hours: { ...f.hours, [d]: f.hours[d] ? null : [8, 17] } });

  const save = async e => {
    e.preventDefault();
    const slug = slugify(f.slug || f.name);
    if (!f.name.trim()) { setErr('צריך שם עסק'); return; }
    for (const d of Object.keys(f.hours)) { const s = f.hours[d]; if (s && s[0] >= s[1]) { setErr(`ביום ${DAY_NAMES[d]} שעת הסיום לפני ההתחלה`); return; } }
    setErr(''); setSaving(true);
    const p = { name: f.name.trim(), trade: f.trade, phone: f.phone.trim(), slug, hours: f.hours, colleagues: f.colleagues || [] };
    try { await store.saveProfile(p); setF({ ...f, slug }); (setProfile || onSaved)(p); toast('נשמר'); }
    catch (e2) { setErr(e2.message || 'השמירה נכשלה'); }
    setSaving(false);
  };
  const url = profile?.slug ? bookingUrl(profile.slug) : '';
  const share = `היי, כאן ${(profile?.name || '').split(' ')[0]}. אפשר לבחור פה יום ושעה שנוחים לך, ואני מאשר/ת: ${url}`;

  return (
    <>
      <header className="top"><div className="bar"><div><h1>{onboarding ? 'ברוכים הבאים' : 'הגדרות'}</h1>
        <p>{onboarding ? 'עוד רגע מתחילים. כמה פרטים על העסק:' : 'פרטי העסק, שעות עבודה והקישור ללקוחות'}</p></div></div></header>
      <main>
        <div className="cols">
          <form onSubmit={save}>
            <h2>העסק</h2>
            <label htmlFor="s-name">שם העסק, כמו שהלקוחות יראו אותו</label><input id="s-name" value={f.name} onChange={set('name')} placeholder="למשל: אבי חשמל" />
            <label htmlFor="s-trade">מקצוע</label>
            <select id="s-trade" value={f.trade} onChange={set('trade')}>{TRADES.map(t => <option key={t}>{t}</option>)}</select>
            <label htmlFor="s-phone">טלפון</label><input id="s-phone" type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} />
            <label htmlFor="s-slug">כתובת הקישור שלך</label>
            <input id="s-slug" dir="ltr" value={f.slug} onChange={set('slug')} placeholder={slugify(f.name) || 'avi-electric'} />
            <h2 style={{ marginTop: 28 }}>שעות עבודה</h2>
            <p className="muted small" style={{ margin: '4px 0 8px' }}>לקוחות יוכלו לבחור רק שעות בטווח הזה.</p>
            {[0, 1, 2, 3, 4, 5, 6].map(d => {
              const s = f.hours[d];
              return (
                <div className="hours-row" key={d}>
                  <label style={{ margin: 0 }} htmlFor={`on-${d}`}>{DAY_NAMES[d]}</label>
                  <input id={`on-${d}`} type="checkbox" checked={!!s} onChange={() => toggle(d)} aria-label={`עובד ביום ${DAY_NAMES[d]}`} />
                  {s ? <>
                    <select aria-label={`התחלה ביום ${DAY_NAMES[d]}`} value={s[0]} onChange={e => setHour(d, 0, e.target.value)}>{H.map(h => <option key={h} value={h}>{hh(h)}</option>)}</select>
                    <span className="muted">עד</span>
                    <select aria-label={`סיום ביום ${DAY_NAMES[d]}`} value={s[1]} onChange={e => setHour(d, 1, e.target.value)}>{H.map(h => <option key={h} value={h}>{hh(h)}</option>)}</select>
                  </> : <span className="muted" style={{ gridColumn: '3 / -1' }}>יום חופש</span>}
                </div>
              );
            })}
            {!onboarding && <>
              <h2 style={{ marginTop: 28 }}>קולגות</h2>
              <p className="muted small" style={{ margin: '4px 0 8px' }}>בעלי מקצוע שאפשר להעביר אליהם עבודה מהיומן.</p>
              <Colleagues list={f.colleagues || []} onChange={colleagues => setF({ ...f, colleagues })} />
            </>}
            <p className="err" role="alert">{err}</p>
            <button className="pri wide" type="submit" disabled={saving}>{onboarding ? 'שמירה והתחלה' : 'שמירה'}</button>
          </form>
          {!onboarding && <aside>
            <h2>הקישור ללקוחות</h2>
            <p className="muted">שלחו את הקישור ללקוחות. הם יראו רק שעות פנויות ותפוסות, ויוכלו לבקש תור.</p>
            <div className="linkbox"><code>{url}</code></div>
            <div className="row-gap">
              <button className="pri" onClick={() => copy(url, toast)}>העתקת הקישור</button>
              <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noopener">שיתוף בוואטסאפ</a>
              <a className="btn" href={url} target="_blank" rel="noopener">תצוגה מקדימה</a>
            </div>
            <h2 style={{ marginTop: 28 }}>חשבון</h2>
            {store.mode === 'local'
              ? <><p className="muted">מצב הדגמה. כדי שלקוחות מבחוץ יוכלו לקבוע תור, צריך לחבר שרת (Supabase).</p>
                <div className="row-gap"><button onClick={() => { store.addDemoRequests(10); toast('נוספו 10 בקשות לדוגמה'); }}>הוספת 10 בקשות לדוגמה</button>
                <button onClick={() => { store.resetDemo(); location.reload(); }}>איפוס נתוני הדגמה</button></div></>
              : <button onClick={() => store.signOut()}>התנתקות</button>}
            {profile?.phone && <p className="small muted" style={{ marginTop: 16 }}>בדיקה: <a href={waLink(profile.phone, 'בדיקה')} target="_blank" rel="noopener">שליחת הודעת וואטסאפ לעצמי</a></p>}
          </aside>}
        </div>
      </main>
    </>
  );
}

// List of colleagues with add and remove. Shared by Settings and the transfer sheet.
export function Colleagues({ list, onChange }) {
  const [n, setN] = useState({ name: '', trade: '', phone: '' });
  const [e, setE] = useState('');
  const add = () => {
    if (!n.name.trim() || n.phone.replace(/\D/g, '').length < 9) { setE('צריך שם וטלפון תקין'); return; }
    onChange([...list, { id: uid(), name: n.name.trim(), trade: n.trade.trim(), phone: n.phone.trim() }]);
    setN({ name: '', trade: '', phone: '' }); setE('');
  };
  return (
    <div className="colls">
      {list.map(c => (
        <div className="coll" key={c.id}>
          <div><b>{c.name}</b>{c.trade && <span className="muted"> · {c.trade}</span>}<div className="muted small" dir="ltr" style={{ textAlign: 'right' }}>{c.phone}</div></div>
          <button type="button" className="ghost" onClick={() => onChange(list.filter(x => x.id !== c.id))} aria-label={`הסרת ${c.name}`}>הסרה</button>
        </div>
      ))}
      <div className="coll-add">
        <input aria-label="שם הקולגה" placeholder="שם" value={n.name} onChange={x => setN({ ...n, name: x.target.value })} />
        <input aria-label="מקצוע" placeholder="מקצוע" value={n.trade} onChange={x => setN({ ...n, trade: x.target.value })} />
        <input aria-label="טלפון הקולגה" type="tel" inputMode="tel" placeholder="טלפון" value={n.phone} onChange={x => setN({ ...n, phone: x.target.value })} />
        <button type="button" onClick={add}>הוספה</button>
      </div>
      {e && <p className="err" role="alert">{e}</p>}
    </div>
  );
}
