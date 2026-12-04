import { useState } from 'react';
import { dayLabel, hh, today, waLink, telLink } from '../util.js';

// Clients are derived from the calendar: everyone with a phone number, grouped by number.
export default function Clients({ jobs }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const map = new Map();
  for (const j of jobs) {
    if (!j.phone || j.kind === 'block' || j.status === 'declined') continue;
    const k = j.phone.replace(/\D/g, '');
    const c = map.get(k) || { key: k, name: j.clientName, phone: j.phone, address: j.address, jobs: [] };
    c.jobs.push(j); if (j.clientName) c.name = j.clientName; if (j.address) c.address = j.address;
    map.set(k, c);
  }
  const all = [...map.values()].map(c => ({ ...c, jobs: c.jobs.sort((a, b) => b.day.localeCompare(a.day) || b.start - a.start) }))
    .sort((a, b) => b.jobs[0].day.localeCompare(a.jobs[0].day));
  const s = q.trim();
  const list = s ? all.filter(c => (c.name || '').includes(s) || c.phone.replace(/\D/g, '').includes(s.replace(/\D/g, '') || '§') || (c.address || '').includes(s)) : all;
  return (
    <>
      <header className="top"><div className="bar"><div><h1>לקוחות</h1><p>{all.length} לקוחות ביומן</p></div></div></header>
      <main>
        <label htmlFor="cq" className="muted" style={{ marginTop: 0 }}>חיפוש לפי שם, טלפון או כתובת</label>
        <input id="cq" type="search" value={q} onChange={e => setQ(e.target.value)} style={{ marginBottom: 14 }} />
        <div className="list">
          {list.map(c => {
            const next = c.jobs.filter(j => j.day >= today()).at(-1);
            return (
              <div className="client" key={c.key}>
                <button className="ghost" style={{ justifyContent: 'flex-start', textAlign: 'start', padding: 0, display: 'block', minHeight: 44 }} onClick={() => setOpen(open === c.key ? null : c.key)} aria-expanded={open === c.key}>
                  <h3>{c.name || 'ללא שם'}</h3>
                  <span className="muted small">{c.jobs.length} {c.jobs.length === 1 ? 'עבודה' : 'עבודות'}{next ? ` · הבאה: ${dayLabel(next.day)}` : ` · אחרונה: ${dayLabel(c.jobs[0].day)}`}</span>
                </button>
                <div style={{ display: 'flex', gap: 6 }}>
                  <a className="btn" href={telLink(c.phone)} aria-label={`חיוג ל${c.name}`}>חיוג</a>
                  <a className="btn" href={waLink(c.phone, `שלום ${c.name || ''}, `)} target="_blank" rel="noopener">וואטסאפ</a>
                </div>
                {open === c.key && (
                  <div className="hist">
                    <p className="muted small" style={{ margin: '0 0 4px' }} dir="ltr">{c.phone}{c.address ? ` · ${c.address}` : ''}</p>
                    {c.jobs.map(j => <div key={j.id}><span>{j.title || j.note || 'פנייה'}</span><span className="muted" style={{ whiteSpace: 'nowrap' }}>{dayLabel(j.day)}, {hh(j.start)}{j.status === 'pending' ? ' · ממתין' : ''}{j.status === 'transferred' ? ` · הועבר ל${j.transferTo?.name || 'קולגה'}` : ''}</span></div>)}
                  </div>
                )}
              </div>
            );
          })}
          {!list.length && <div className="empty">{s ? 'לא נמצאו לקוחות' : 'לקוחות יופיעו כאן אחרי העבודה הראשונה'}</div>}
        </div>
      </main>
    </>
  );
}
