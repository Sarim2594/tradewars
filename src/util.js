export const fmt = (n) =>
  n == null ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

export const mmss = (s) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// Works out what the game is doing right now.
// `now` is the server-corrected time in milliseconds.
export function phase(game, now) {
  const end = game.ends_at ? new Date(game.ends_at).getTime() : 0;
  const grace = (game.grace_seconds ?? 5) * 1000; // late orders are still accepted for this long
  const remaining = Math.max(0, Math.ceil((end - now) / 1000));
  const tag = `Round ${game.round} of ${game.total_rounds}`;
  if (game.status === 'finished')
    return { key: 'finished', label: 'Competition Finished', open: false, remaining: 0 };
  if (game.status === 'not_started')
    return { key: 'waiting', label: 'Waiting for Round 1 to Start', open: false, remaining: 0 };
  if (game.status === 'open' && now < end + grace)
    return { key: 'open', label: remaining > 0 ? `${tag}: Trading Open` : `${tag}: Final Seconds`, open: true, remaining };
  return { key: 'closed', label: `${tag}: Trading Closed`, open: false, remaining: 0 };
}

export function sectorIcon(sector = '') {
  const s = sector.toLowerCase();
  if (/(^|\W)it\b|tech|software|digital/.test(s)) return '💻';
  if (/electric|ev|vehicle|auto/.test(s)) return '⚡';
  if (/oil|gas|energy|petrol/.test(s)) return '🛢️';
  if (/agri|farm|fertil/.test(s)) return '🌾';
  if (/food|snack|bever/.test(s)) return '🍔';
  if (/bank|financ/.test(s)) return '🏦';
  if (/pharma|health|medic/.test(s)) return '💊';
  return '📈';
}

// Short money for chart labels: 1,062,000 -> 1.06M.
export const fmtShort = (n) =>
  n == null ? '–' : Number(n).toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 });

// Keeps only what a number box should hold: digits, one decimal point and (if allowed) a leading minus.
export function numericOnly(text, { negative = false, decimals = true } = {}) {
  let s = String(text).replace(negative ? /[^0-9.-]/g : /[^0-9.]/g, '');
  if (negative) s = (s.startsWith('-') ? '-' : '') + s.replace(/-/g, '');
  const dot = s.indexOf('.');
  if (dot >= 0) s = decimals ? s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '') : s.slice(0, dot);
  return s;
}
