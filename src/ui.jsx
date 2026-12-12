import { useEffect, useRef, useState } from 'react';
import { mmss, fmtShort } from './util';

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

// Up / down triangle drawn as an icon, so both are exactly the same size whatever the font.
export const Arrow = ({ dir }) => (
  <svg className="arr" viewBox="0 0 10 10" aria-hidden="true">
    <path d={dir === 'up' ? 'M5 1.5 9.5 8.5H.5Z' : 'M5 8.5 9.5 1.5H.5Z'} fill="currentColor" />
  </svg>
);

// Portfolio value after each round, with axis values, round names and the value at every point.
// points: [{ label, value, live }]; the first point is the starting value.
export function ValueChart({ points }) {
  if (points.length < 2) return null;
  const W = 720, H = 260, L = 64, R = 44, T = 30, B = 40;
  const vals = points.map((p) => p.value);
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals);
  const pad = (hi0 - lo0) * 0.15 || hi0 * 0.05 || 1;
  const lo = lo0 - pad, hi = hi0 + pad;
  const x = (i) => L + (i * (W - L - R)) / (points.length - 1);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
  const start = points[0].value;
  const line = points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ');
  return (
    <figure className="chart">
      <figcaption className="muted small">Portfolio value after each round (dashed line: starting value)</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Portfolio value by round">
        {ticks.map((t, i) => (
          <g key={i}>
            <line className="grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} />
            <text className="ax" x={L - 8} y={y(t) + 4} textAnchor="end">{fmtShort(t)}</text>
          </g>
        ))}
        <line className="base" x1={L} x2={W - R} y1={y(start)} y2={y(start)} />
        <polyline points={line} fill="none" stroke="#ffb800" strokeWidth="2.5" strokeLinejoin="round" />
        {points.map((p, i) => {
          const up = i === 0 || p.value >= points[i - 1].value;
          return (
            <g key={i}>
              <circle cx={x(i)} cy={y(p.value)} r="5" className={i === 0 ? 'pt' : up ? 'pt up' : 'pt down'} />
              <text className="val" x={x(i)} y={y(p.value) - 11} textAnchor="middle">{fmtShort(p.value)}</text>
              <text className="ax" x={x(i)} y={H - B + 20} textAnchor="middle">{p.label}{p.live ? ' (live)' : ''}</text>
            </g>
          );
        })}
        <text className="ax title" x={(L + W - R) / 2} y={H - 4} textAnchor="middle">Round</text>
      </svg>
    </figure>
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
