import { useEffect, useRef, useState } from 'react';
import { mmss } from './util';

export function Ring({ remaining, total, size = 'lg' }) {
  const r = 46, c = 2 * Math.PI * r, p = total > 0 ? Math.min(1, remaining / total) : 0;
  return (
    <div className={`ring ${size} ${remaining <= 60 ? 'low' : ''}`}>
      <svg viewBox="0 0 108 108">
        <circle className="ring-bg" cx="54" cy="54" r={r} />
        <circle className="ring-fg" cx="54" cy="54" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - p)} />
      </svg>
      <div className="ring-t">{mmss(remaining)}</div>
    </div>
  );
}

export function Pips({ game }) {
  return (
    <div className="pips">
      {Array.from({ length: game.total_rounds }, (_, i) => {
        const n = i + 1;
        const cls = n < game.round || (n === game.round && game.status !== 'open') ? 'done'
          : n === game.round ? 'now' : '';
        return <span key={n} className={`pip ${cls}`}>{n}</span>;
      })}
    </div>
  );
}

export function useCountUp(target) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current, t0 = performance.now();
    let raf;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / 700);
      setV(start + (target - start) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step); else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

export function useFlash(rows) {
  const prev = useRef({});
  const [fl, setFl] = useState({});
  useEffect(() => {
    const next = {};
    rows.forEach((r) => {
      const p = prev.current[r.id];
      if (p !== undefined && p !== r.price) next[r.id] = r.price > p ? 'up' : 'down';
      prev.current[r.id] = r.price;
    });
    if (Object.keys(next).length) {
      setFl(next);
      const t = setTimeout(() => setFl({}), 1500);
      return () => clearTimeout(t);
    }
  }, [rows]);
  return fl;
}

export const Logo = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ flex: 'none' }}>
    <rect x="1" y="1" width="30" height="30" rx="8" fill="#740a08" stroke="#ffb800" strokeWidth="2" />
    <path d="M6 21l6-6 4 4 9-10" fill="none" stroke="#ffb800" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M20 9h6v6" fill="none" stroke="#ffb800" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function Spark({ points }) {
  if (points.length < 2) return null;
  const W = 320, H = 96, P = 12;
  const min = Math.min(...points), max = Math.max(...points), span = max - min || 1;
  const xy = points.map((v, i) => [P + (i * (W - 2 * P)) / (points.length - 1), H - P - ((v - min) / span) * (H - 2 * P)]);
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Portfolio value by round">
      <polyline points={xy.map((p) => p.join(',')).join(' ')} fill="none" stroke="#ffb800" strokeWidth="2.5" strokeLinejoin="round" />
      {xy.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3.5" fill="#ffb800" />)}
    </svg>
  );
}

// In-page confirmation (window.confirm is blocked in some embedded pages).
export function Confirm({ ask, onClose }) {
  const [typed, setTyped] = useState('');
  if (!ask) return null;
  const ok = !ask.word || typed.trim().toUpperCase() === ask.word;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="card dialog" onClick={(e) => e.stopPropagation()}>
        <h2 className="h">{ask.title}</h2>
        <p className="muted">{ask.body}</p>
        {ask.word && <label>Type {ask.word} to confirm
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus /></label>}
        <div className="row">
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className={`btn ${ask.danger ? 'red' : 'gold'} grow`} disabled={!ok}
                  onClick={() => { onClose(); ask.action(); }}>{ask.cta || 'Confirm'}</button>
        </div>
      </div>
    </div>
  );
}

// Floating message that disappears by itself. It is created once per message,
// so it never flickers when the page re-renders.
export function Toast({ msg, onDone }) {
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(onDone, 4500);
    return () => clearTimeout(t);
  }, [msg]);
  if (!msg) return null;
  return <div className={`toast float ${msg.type}`} role="status">{msg.text}</div>;
}

// A password box with an eye button to show or hide what is typed.
export function PasswordInput({ value, onChange, autoFocus, autoComplete = 'off', onKeyDown, id }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="pw">
      <input id={id} type={shown ? 'text' : 'password'} value={value} onChange={onChange} autoFocus={autoFocus}
             autoComplete={autoComplete} onKeyDown={onKeyDown} autoCapitalize="none" autoCorrect="off" spellCheck="false" />
      <button type="button" className="eye" onClick={() => setShown((x) => !x)}
              aria-label={shown ? 'Hide password' : 'Show password'} title={shown ? 'Hide password' : 'Show password'}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" /><circle cx="12" cy="12" r="3" />
          {shown && <path d="M3 3l18 18" />}
        </svg>
      </button>
    </div>
  );
}
