import { useCallback, useEffect, useRef, useState } from 'react';
import { zipSync } from 'fflate';
import * as store from '../store.js';
import { Sheet, copy, useToast } from '../components.jsx';
import { readInvoicePdf } from '../pdf.js';
import { today, parseDay, money, waLink, framed } from '../util.js';

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const monthName = m => { const [y, n] = m.split('-'); return `${MONTHS[+n - 1]} ${y}`; };
const shortDate = k => { const d = parseDay(k); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`; };
const prevMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const safe = s => String(s || '').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
// Numbered by invoice date within its month: 01, 02, ...
const numbered = list => list.slice().sort((a, b) => a.date.localeCompare(b.date) || (a.receivedAt || '').localeCompare(b.receivedAt || '')).map((x, i) => ({ ...x, no: String(i + 1).padStart(2, '0') }));

export default function Invoices({ profile }) {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [sent, setSent] = useState([]);
  const [open, setOpen] = useState(null);       // month shown open
  const [view, setView] = useState(null);       // { inv, url }
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState('');
  const [howTo, setHowTo] = useState(false);
  const [wa, setWa] = useState(''); // WhatsApp link after the ZIP was downloaded
  const fileRef = useRef();
  const load = useCallback(() => Promise.all([store.listInvoices(), store.sentMonths()]).then(([l, s]) => { setList(l); setSent(s); }).catch(e => toast(e.message)), []); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  // Read the real invoice date (and total) from PDFs that still carry the email's date.
  useEffect(() => {
    if (!list) return;
    const todo = list.filter(x => !x.dateChecked).slice(0, 10);
    if (!todo.length) return;
    let off = false;
    (async () => {
      for (const inv of todo) {
        try {
          const r = await readInvoicePdf(await store.invoiceBlob(inv));
          await store.saveInvoice({ id: inv.id, date: r.date || inv.date, dateChecked: true, ...(inv.amount == null && r.amount ? { amount: r.amount } : {}) });
        } catch { await store.saveInvoice({ id: inv.id, dateChecked: true }).catch(() => {}); }
      }
      if (!off) load();
    })();
    return () => { off = true; };
  }, [list?.filter(x => !x.dateChecked).length]); // eslint-disable-line

  if (!list) return <><Head n={0} /><main><div className="center muted">טוען…</div></main></>;
  const months = [...new Set(list.map(x => x.date.slice(0, 7)))].sort().reverse();
  const byMonth = m => numbered(list.filter(x => x.date.startsWith(m)));
  const addr = store.inboxAddress(profile);
  // End of month (from the 25th) asks for this month; early next month (until the 10th) for last month.
  const d = new Date(), cur = today().slice(0, 7);
  const due = d.getDate() >= 25 ? cur : d.getDate() <= 10 ? prevMonth() : null;
  const dueOpen = due && !sent.includes(due) && byMonth(due).length > 0;

  const upload = async e => {
    const files = [...e.target.files].filter(f => /pdf/i.test(f.type) || /\.pdf$/i.test(f.name)); e.target.value = '';
    if (!files.length) { toast('רק קבצי PDF'); return; }
    setBusy('מעלה…');
    for (const f of files) {
      let meta = { date: today(), dateChecked: false };
      try { const r = await readInvoicePdf(f); meta = { date: r.date || today(), dateChecked: !!r.date, amount: r.amount }; } catch { /* keep today */ }
      try { await store.uploadInvoice(f, { ...meta, supplier: f.name.replace(/\.pdf$/i, '') }); } catch (x) { toast(x.message || 'ההעלאה נכשלה'); }
    }
    setBusy(''); load(); toast(files.length === 1 ? 'החשבונית נוספה' : `${files.length} חשבוניות נוספו`);
  };
  const show = async inv => { try { const b = await store.invoiceBlob(inv); setView({ inv, url: URL.createObjectURL(b) }); } catch (x) { toast(x.message); } };
  const closeView = () => { if (view) URL.revokeObjectURL(view.url); setView(null); };

  // The month as one ZIP: files renamed by number and date, plus a list for the accountant. Shared to WhatsApp.
  const sendMonth = async m => {
    const items = byMonth(m);
    setBusy('מכין קובץ…');
    try {
      const files = {}, folder = `חשבוניות ${monthName(m)}`;
      const rows = [['מספר', 'תאריך', 'ספק', 'סכום', 'קובץ'].join(',')];
      for (const x of items) {
        const name = `${x.no}_${x.date}_${safe(x.supplier) || 'חשבונית'}.pdf`;
        files[`${folder}/${name}`] = new Uint8Array(await (await store.invoiceBlob(x)).arrayBuffer());
        rows.push([x.no, shortDate(x.date), `"${safe(x.supplier)}"`, x.amount ?? '', `"${name}"`].join(','));
      }
      files[`${folder}/רשימה.csv`] = new TextEncoder().encode('﻿' + rows.join('\n'));
      const zip = new File([zipSync(files, { level: 0 })], `חשבוניות-${m}.zip`, { type: 'application/zip' });
      const total = items.reduce((t, x) => t + (x.amount || 0), 0);
      const text = `חשבוניות ${monthName(m)}: ${items.length} קבצים${total ? `, סה״כ ${money(total)}` : ''}. ממוספרות לפי תאריך החשבונית.`;
      let shared = false;
      if (navigator.canShare?.({ files: [zip] })) {
        try { await navigator.share({ files: [zip], text }); shared = true; } catch (x) { if (x.name === 'AbortError') { setBusy(''); return; } }
      }
      if (!shared) {
        if (framed) { toast('בהדגמה בתוך Claude אי אפשר להוריד או לשתף קבצים. באתר עצמו הקובץ יישלח לוואטסאפ.'); setBusy(''); return; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(zip); a.download = zip.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        if (profile.phone) setWa(waLink(profile.phone, `${text}\nהקובץ ${zip.name} ירד למכשיר, מצרפים אותו כאן.`));
      }
      await store.setMonthSent(m, true); setSent(s => [...new Set([...s, m])]);
      toast(shared ? `${monthName(m)} נשלח` : 'הקובץ ירד. צרפו אותו בוואטסאפ.');
    } catch (x) { toast(x.message || 'ההכנה נכשלה'); }
    setBusy('');
  };
  const unsend = async m => { await store.setMonthSent(m, false); setSent(s => s.filter(x => x !== m)); };

  return (
    <>
      <Head n={byMonth(cur).length} />
      <main>
        {wa && <div className="due"><span>הקובץ ירד למכשיר. פותחים וואטסאפ ומצרפים אותו:</span><a className="btn pri" href={wa} target="_blank" rel="noopener" onClick={() => setWa('')}>פתיחת וואטסאפ</a></div>}
        {dueOpen && <div className="due">
          <span><b>סוף חודש:</b> {byMonth(due).length} חשבוניות של {monthName(due)} מחכות לרואה החשבון.</span>
          <button className="pri" disabled={!!busy} onClick={() => sendMonth(due)}>📲 שליחה אליי בוואטסאפ</button>
        </div>}
        <div className="card inbox">
          <h2 style={{ marginTop: 0 }}>📧 משיכה מהמייל</h2>
          {addr ? <>
            <p className="muted small" style={{ margin: '4px 0' }}>כל מייל עם חשבונית PDF שיגיע לכתובת הזו ייכנס לכאן לבד, ימוספר לפי תאריך החשבונית וישויך לחודש שלו:</p>
            <div className="linkbox"><code dir="ltr">{addr}</code></div>
            <div className="row-gap"><button onClick={() => copy(addr, toast)}>העתקת הכתובת</button><button className="ghost" onClick={() => setHowTo(!howTo)} aria-expanded={howTo}>איך מעבירים אוטומטית מג׳ימייל?</button></div>
          </> : <p className="muted small" style={{ margin: '4px 0' }}>
            {store.mode === 'local' ? 'במצב הדגמה אין כתובת אמיתית. החשבוניות כאן הן דוגמאות, כאילו הגיעו מהמייל.' : 'כתובת ההעברה עוד לא הוגדרה בשרת (ראו README).'}
            {' '}<button className="linklike" onClick={() => setHowTo(!howTo)} aria-expanded={howTo}>איך זה יעבוד?</button></p>}
          {howTo && <ol className="howto small">
            <li>בג׳ימייל: הגדרות ← העברה ו-POP/IMAP ← הוספת כתובת להעברה, ומדביקים את הכתובת. מאשרים את הקוד שיופיע כאן כחשבונית.</li>
            <li>יוצרים מסנן: בשדה "מכיל את המילים" כותבים <b>חשבונית</b> (או את הספקים), מסמנים "יש קובץ מצורף", ובוחרים "העברה אל" הכתובת.</li>
            <li>מעכשיו כל חשבונית מגיעה לכאן לבד. אפשר גם להעביר מייל ידנית.</li>
          </ol>}
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" multiple className="sr-only" id="inv-up" onChange={upload} />
          <label htmlFor="inv-up" className="btn file-btn" style={{ marginTop: 10 }}>{busy || '⬆ העלאת PDF ידנית'}</label>
        </div>

        {!months.length && <div className="empty">עוד אין חשבוניות. ברגע שיגיע מייל עם חשבונית, היא תופיע כאן.</div>}
        {months.map(m => {
          const items = byMonth(m), total = items.reduce((t, x) => t + (x.amount || 0), 0), isOpen = open === m || (open === null && m === months[0]);
          const wasSent = sent.includes(m);
          return (
            <section className="month" key={m}>
              <button className="month-head ghost" onClick={() => setOpen(isOpen ? '' : m)} aria-expanded={isOpen}>
                <span><b>{monthName(m)}</b> <span className="muted">· {items.length === 1 ? 'חשבונית אחת' : `${items.length} חשבוניות`}{total ? ` · ${money(total)}` : ''}</span></span>
                {wasSent ? <span className="qs ok">✓ נשלח</span> : m < cur ? <span className="qs wait">לא נשלח</span> : <span className="muted small">החודש</span>}
              </button>
              {isOpen && <>
                <ol className="inv-list">
                  {items.map(x => (
                    <li key={x.id}>
                      <span className="no">{x.no}</span>
                      <button className="ghost inv-main" onClick={() => show(x)}>
                        <b>{x.supplier || x.fileName}</b>
                        <span className="muted small">{shortDate(x.date)}{x.amount != null ? ` · ${money(x.amount)}` : ''}{!x.dateChecked ? ' · קורא תאריך…' : ''}{x.source === 'upload' ? ' · הועלה ידנית' : ''}</span>
                      </button>
                      <button className="ghost" onClick={() => setEdit(x)} aria-label={`עריכת חשבונית ${x.no}`}>✎</button>
                    </li>
                  ))}
                </ol>
                <div className="row-gap">
                  <button className={wasSent ? '' : 'pri'} disabled={!!busy} onClick={() => sendMonth(m)}>📲 {wasSent ? 'שליחה שוב' : 'שליחה אליי בוואטסאפ'}</button>
                  {wasSent && <button className="ghost" onClick={() => unsend(m)}>סימון כלא נשלח</button>}
                </div>
              </>}
            </section>
          );
        })}
      </main>
      <Sheet open={!!view} onClose={closeView} label="חשבונית">
        {view && <>
          <h3>{view.inv.supplier || view.inv.fileName}</h3>
          <iframe className="pdf" title="החשבונית" src={view.url} />
          <div className="row-gap"><a className="btn" href={view.url} download={view.inv.fileName || 'invoice.pdf'}>הורדה</a><button className="ghost" onClick={closeView}>סגירה</button></div>
        </>}
      </Sheet>
      <EditInvoice inv={edit} onClose={() => setEdit(null)} onDone={load} />
    </>
  );
}

const Head = ({ n }) => <header className="top"><div className="bar"><div><h1>חשבוניות</h1><p>{n ? (n === 1 ? 'חשבונית אחת החודש' : `${n} חשבוניות החודש`) : 'נאספות מהמייל ונשלחות לרואה החשבון כל חודש'}</p></div></div></header>;

function EditInvoice({ inv, onClose, onDone }) {
  const toast = useToast();
  const [f, setF] = useState(null);
  useEffect(() => { if (inv) setF({ date: inv.date, supplier: inv.supplier, amount: inv.amount ?? '' }); }, [inv]);
  if (!inv || !f) return <Sheet open={false} onClose={onClose} />;
  const save = async e => {
    e.preventDefault();
    try { await store.saveInvoice({ id: inv.id, date: f.date, dateChecked: true, supplier: f.supplier.trim(), amount: f.amount === '' ? null : Number(f.amount) }); onClose(); onDone(); toast('נשמר'); }
    catch (x) { toast(x.message || 'השמירה נכשלה'); }
  };
  const remove = async () => { try { await store.deleteInvoice(inv); onClose(); onDone(); toast('החשבונית נמחקה'); } catch (x) { toast(x.message); } };
  return (
    <Sheet open onClose={onClose} label="עריכת חשבונית">
      <form onSubmit={save}>
        <h3>עריכת חשבונית</h3>
        <label htmlFor="iv-date">תאריך החשבונית</label><input id="iv-date" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} required />
        <label htmlFor="iv-sup">ספק</label><input id="iv-sup" value={f.supplier} onChange={e => setF({ ...f, supplier: e.target.value })} />
        <label htmlFor="iv-amt">סכום (₪)</label><input id="iv-amt" inputMode="decimal" dir="ltr" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} />
        <p className="muted small">שינוי התאריך מעביר את החשבונית לחודש הנכון ומעדכן את המספור.</p>
        <div className="row-gap"><button className="pri">שמירה</button><button type="button" className="danger" onClick={remove}>מחיקה</button><button type="button" onClick={onClose}>ביטול</button></div>
      </form>
    </Sheet>
  );
}
