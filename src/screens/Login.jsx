import { useState } from 'react';
import * as store from '../store.js';

export default function Login() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const run = fn => async e => { e.preventDefault(); setErr(''); setBusy(true); try { await fn(); } catch (x) { setErr(x.message || 'משהו השתבש, נסו שוב'); } setBusy(false); };
  return (
    <div className="center">
      <img src="./icon.svg" alt="" className="logo" />
      <h1 style={{ fontSize: 34 }}>היומן שלך</h1>
      <p className="muted">יומן עבודות ותורים לבעלי מקצוע עצמאיים.</p>
      {!sent ? (
        <form onSubmit={run(async () => { await store.sendCode(email.trim()); setSent(true); })}>
          <label htmlFor="l-email">אימייל</label>
          <input id="l-email" type="email" dir="ltr" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
          <p className="err" role="alert">{err}</p>
          <button className="pri wide" disabled={busy}>שליחת קוד כניסה</button>
        </form>
      ) : (
        <form onSubmit={run(() => store.verifyCode(email.trim(), code.trim()))}>
          <p>שלחנו קוד ל־<b dir="ltr">{email}</b></p>
          <label htmlFor="l-code">הקוד מהמייל</label>
          <input id="l-code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" required value={code} onChange={e => setCode(e.target.value)} />
          <p className="err" role="alert">{err}</p>
          <button className="pri wide" disabled={busy}>כניסה</button>
          <button type="button" className="ghost wide" onClick={() => setSent(false)}>שינוי אימייל</button>
        </form>
      )}
    </div>
  );
}
