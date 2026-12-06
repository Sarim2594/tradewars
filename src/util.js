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
    return { key: 'finished', label: 'Competition finished', open: false, remaining: 0 };
  if (game.status === 'not_started')
    return { key: 'waiting', label: 'Waiting for Round 1 to start', open: false, remaining: 0 };
  if (game.status === 'open' && now < end + grace)
    return { key: 'open', label: remaining > 0 ? `${tag}: trading open` : `${tag}: final seconds`, open: true, remaining };
  return { key: 'closed', label: `${tag}: trading closed`, open: false, remaining: 0 };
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
