import { useState } from 'react';
import { rpc, useLeaderboard } from './backend';
import { useGame, useNow, useRingTotal } from './useGame';
import { phase, fmt, numericOnly } from './util';
import { DEFAULT_IMPACT_PCT, IMPACT_STEP } from '../convex/market';
import { Ring, Logo, Confirm, Toast } from './ui';
import { Pct, pct } from './History';
import Teams from './Teams.jsx';

export default function Admin({ onLogout }) {
  const { data, error, reload, offset } = useGame(false);
  const now = useNow(offset);
  const [minutes, setMinutes] = useState(15);
  const [headline, setHeadline] = useState('');
  const [edits, setEdits] = useState({});
  const [nc, setNc] = useState({ name: '', sector: '', price: '' });
  const board = useLeaderboard(); // live: updates by itself after every trade or price change
  const [msg, setMsg] = useState(null);
  const [ask, setAsk] = useState(null);
  const [impactText, setImpactText] = useState(null); // null: show the saved value

  const ph = data ? phase(data.game, now) : { remaining: 0 };
  const ringTotal = useRingTotal(data ? data.game.round : 0, ph.remaining);
  if (!data) return <div className="center">{error ? `Connection problem: ${error}` : 'Loading…'}</div>;
  const { game, companies } = data;
  const unpriced = companies.filter((c) => !(Number(c.price) > 0));
  const needPrices = game.round === 0 && (unpriced.length > 0 || companies.length === 0);
  const sectors = [...new Set(companies.map((c) => c.sector))];
  const nextRound = Math.min(game.round + 1, game.total_rounds);
  const allDone = game.round >= game.total_rounds && !ph.open;
  const needNews = !game.news_ready;
  const impact = game.impact_pct ?? DEFAULT_IMPACT_PCT;

  // okText may be a function of what the server sent back.
  async function call(fn, args, okText) {
    const { data: res, error } = await rpc(fn, args);
    if (error) setMsg({ type: 'err', text: error.message });
    else {
      setMsg({ type: 'ok', text: typeof okText === 'function' ? okText(res) : okText }); reload();
    }
    return !error;
  }

  async function saveImpact() {
    const pctValue = Number(impactText);
    if (impactText === null || impactText === '' || !Number.isFinite(pctValue)) return;
    if (await call('admin_set_impact', { p_pct: pctValue },
      pctValue > 0 ? `Trades now move prices by ${pctValue}% per ${fmt(IMPACT_STEP)} traded.` : 'Prices now change only when you set them.')) {
      setImpactText(null);
    }
  }

  const patch = (c, p) => setEdits((e) => ({ ...e, [c.id]: { ...e[c.id], ...p } }));
  const onPrice = (c, v) => patch(c, { price: v, pct: c.price > 0 && v !== '' && Number(v) > 0 ? ((Number(v) / c.price - 1) * 100).toFixed(1) : '' });
  const onPct = (c, raw) => {
    const v = numericOnly(raw, { negative: true });
    patch(c, { pct: v, price: c.price > 0 && v !== '' && !isNaN(v) ? (c.price * (1 + Number(v) / 100)).toFixed(2) : '' });
  };

  async function applyAll() {
    for (const c of companies) {
      const e = edits[c.id];
      if (e && (e.name !== undefined || e.sector !== undefined)) {
        const { error } = await rpc('admin_update_company', { p_id: c.id, p_name: e.name ?? c.name, p_sector: e.sector ?? c.sector });
        if (error) { setMsg({ type: 'err', text: `${c.name}: ${error.message}` }); return; }
      }
    }
    const payload = [];
    for (const c of companies) {
      const typed = edits[c.id]?.price;
      const hasTyped = typed !== undefined && typed !== '';
      const price = hasTyped ? Number(typed) : Number(c.price);
      if (hasTyped && !(price > 0)) { setMsg({ type: 'err', text: 'Every price must be above zero.' }); return; }
      if (price > 0) payload.push({ id: c.id, price });
    }
    if (payload.length === 0) { setMsg({ type: 'err', text: 'Enter at least one price.' }); return; }
    if (await call('admin_set_prices', { p: payload }, 'Changes applied for all teams.')) setEdits({});
  }

  async function addCompany() {
    const ok = await call('admin_add_company', { p_name: nc.name, p_sector: nc.sector, p_price: Number(nc.price) }, `${nc.name} added to the market.`);
    if (ok) setNc({ name: '', sector: '', price: '' });
  }

  function remove(c) {
    setAsk({ title: `Remove ${c.name}?`, cta: 'Remove', danger: true,
      body: 'Every team is refunded the current value of its shares in this company and gets a notice. Their past trades in it stay in their history. This cannot be undone.',
      action: () => call('admin_delete_company', { p_id: c.id }, (r) => r && r.teams > 0
        ? `${c.name} removed. ${r.teams} team${r.teams === 1 ? '' : 's'} refunded ${fmt(r.amount)} in total; each sees a notice.`
        : `${c.name} removed. No team held shares in it.`) });
  }

  function reset() {
    setAsk({ title: 'Reset the Whole Game?', cta: 'Reset Everything', danger: true, word: 'RESET',
      body: 'Use this after a practice run. It clears all prices, rounds, headlines, trades, shares and round history, and gives every team its starting cash back. Teams, their logins and passwords, and the company names and sectors stay. Enter the prices again before Round 1 can start. Export the results first if you need them.',
      action: () => call('admin_reset_game', {}, 'Game reset: every team is back to its starting cash and all prices are cleared. Enter the prices, then start Round 1.') });
  }

  async function exportCsv() {
    const { data: rr, error } = await rpc('admin_round_results');
    if (error) { setMsg({ type: 'err', text: error.message }); return; }
    const rounds = [...new Set(rr.map((r) => r.round_no))].sort((a, b) => a - b);
    const by = {};
    rr.forEach((r) => { (by[r.team_name] ??= {})[r.round_no] = r.total; });
    const start = Number(game.starting_cash);
    const lines = [['Rank', 'Team', 'Cash', 'Shares value', 'Total', '% vs start', ...rounds.map((n) => `Round ${n} total`)],
      ...board.map((b, i) => [i + 1, b.team_name, b.cash, b.holdings_value, b.total, ((b.total / start - 1) * 100).toFixed(2),
        ...rounds.map((n) => by[b.team_name]?.[n] ?? '')])];
    const csv = lines.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'tradewars-results.csv'; a.click();
  }

  return (
    <div className="app wide">
      <header className="bar">
        <div className="brand"><Logo /> Trade<span>Wars</span> <em className="muted">Admin</em></div>
        <button className="btn ghost sm" onClick={onLogout}>Log Out</button>
      </header>
      <Confirm key={ask?.title} ask={ask} onClose={() => setAsk(null)} />
      <Toast msg={msg} onDone={() => setMsg(null)} />

      <div className="admin-grid2">
        <div className="stack">
          <section className="card">
            <h2 className="h">Round Control</h2>
            <div className={`hero mini ${ph.key}`}>
              <div className="phase">{ph.label}</div>
              {ph.key === 'open' ? <Ring remaining={ph.remaining} total={ringTotal} size="sm" /> : null}
            </div>
            <div className="row">
              <label className="inline">Minutes
                <input type="number" min="1" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
              </label>
              <button className="btn gold grow" disabled={ph.open || game.round >= game.total_rounds || needPrices || needNews}
                      onClick={() => call('admin_start_round', { p_minutes: minutes }, `Round ${game.round + 1} started.`)}>
                Start Round {nextRound}
              </button>
            </div>
            <div className="row">
              <button className="btn ghost" disabled={game.status !== 'open'} onClick={() => call('admin_extend_round', { p_minutes: 1 }, 'Added 1 minute.')}>+1 Min</button>
              <button className="btn ghost grow" disabled={game.status !== 'open'} onClick={() => call('admin_close_round', {}, 'Round closed.')}>Close Round Now</button>
            </div>
            {needPrices && <p className="toast err">{companies.length === 0 ? 'Add at least one company' : `Set a price for ${unpriced.length === 1 ? 'the 1 company' : `all ${unpriced.length} companies`} without one`} before Round 1 can start.</p>}
            {!ph.open && !allDone && needNews && <p className="toast err">Publish the headline for Round {nextRound} before starting it.</p>}
            {ph.key === 'closed' && game.status === 'open' && <p className="muted small">The round time is up. Press Start Round to move on, or Close Round Now to finish it.</p>}
            <p className="muted small">Order: close the round, publish the headline, apply prices, start the next round.</p>

            <h2 className="h">Supply and Demand</h2>
            <p className="muted small">Every trade moves its company's price: buys push it up, sells push it down, and many small trades add up. 0 turns this off, so prices change only when you set them.</p>
            <div className="row">
              <label className="inline wide-l">% per {fmt(IMPACT_STEP)} traded
                <input type="text" inputMode="decimal" value={impactText ?? String(impact)}
                       onChange={(e) => setImpactText(numericOnly(e.target.value))} />
              </label>
              <button className="btn ghost grow" disabled={impactText === null || impactText === '' || Number(impactText) === impact} onClick={saveImpact}>Save</button>
            </div>
            <p className="muted small">Now: {impact > 0 ? `a trade of ${fmt(IMPACT_STEP)} moves the price by about ${impact}%.` : 'off.'}</p>
          </section>

          <section className="card">
            <h2 className="h">Headline</h2>
            <p className="muted small">Showing now: {game.headline || '(none)'}</p>
            {ph.open ? <p className="muted small">Round {game.round} is running. The next headline can be published once it ends.</p>
              : allDone ? <p className="muted small">All rounds are finished.</p>
              : <p className={`small ${needNews ? 'down' : 'up'}`}>{needNews ? `Not published yet for Round ${nextRound}.` : `Published for Round ${nextRound}.`}</p>}
            <textarea rows="3" value={headline} disabled={ph.open} onChange={(e) => setHeadline(e.target.value)} placeholder="Type the headline teams will see…" />
            <div className="row">
              <button className="btn gold grow" disabled={ph.open || !headline.trim()}
                      onClick={async () => { if (await call('admin_set_headline', { p_text: headline.trim() }, `Headline published for Round ${nextRound}.`)) setHeadline(''); }}>Publish</button>
              <button className="btn ghost" disabled={ph.open} onClick={() => call('admin_set_headline', { p_text: '' }, 'Headline cleared.')}>Clear</button>
            </div>
            <h2 className="h">Danger Zone</h2>
            <button className="btn red" onClick={reset}>Reset Whole Game</button>
          </section>
        </div>

        <section className="card">
          <h2 className="h">Companies and Prices</h2>
          <p className="muted small">Edit a name, sector, price or % change, then press Apply. A blank price keeps the current one. A company with no price (shown as –) must be given one before Round 1.</p>
          <div className="scroll">
            <table>
              <thead><tr><th>Company</th><th>Now</th><th>New Price</th><th>% Chg</th><th /></tr></thead>
              <tbody>
                {companies.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <input className="in-s" value={edits[c.id]?.name ?? c.name} onChange={(e) => patch(c, { name: e.target.value })} />
                      <input className="in-s sec" list="sectors" value={edits[c.id]?.sector ?? c.sector} onChange={(e) => patch(c, { sector: e.target.value })} />
                    </td>
                    <td className="num">{fmt(c.price)}</td>
                    <td><input className="in-s num-in" type="number" min="0" step="0.01" value={edits[c.id]?.price ?? ''} onChange={(e) => onPrice(c, e.target.value)} /></td>
                    <td><input className="in-s num-in" type="text" inputMode="decimal" value={edits[c.id]?.pct ?? ''} onChange={(e) => onPct(c, e.target.value)} /></td>
                    <td><button className="btn ghost sm" onClick={() => remove(c)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <datalist id="sectors">{sectors.map((s) => <option key={s} value={s} />)}</datalist>
          <div className="row"><button className="btn gold grow" onClick={applyAll}>Apply Changes</button>
            <button className="btn ghost" onClick={() => setEdits({})}>Clear Inputs</button></div>

          <h2 className="h">Add a Company</h2>
          <div className="row add">
            <input placeholder="Company name" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} />
            <input placeholder="Sector" list="sectors" value={nc.sector} onChange={(e) => setNc({ ...nc, sector: e.target.value })} />
            <input placeholder="Price" type="number" min="0" value={nc.price} onChange={(e) => setNc({ ...nc, price: e.target.value })} />
            <button className="btn teal" disabled={!nc.name.trim() || !(Number(nc.price) > 0)} onClick={addCompany}>Add Company</button>
          </div>
        </section>

      </div>

      <Teams onMsg={setMsg} onAsk={setAsk} />

      <section className="card rank">
          <h2 className="h">Rankings <span className="muted small">Admin Only · {board.length} {board.length === 1 ? 'Team' : 'Teams'}</span></h2>
          <p className="muted small">Cash plus the current value of shares held.</p>
          <button className="btn ghost sm" onClick={exportCsv}>Export Results (CSV)</button>
          <div className="scroll tall">
            <table>
              <thead><tr><th>#</th><th>Team</th><th>Cash</th><th>Shares</th><th>Total</th><th>% vs Start</th></tr></thead>
              <tbody>
                {board.map((b, i) => (
                  <tr key={b.team_name} className={i < 3 ? 'podium' : ''}>
                    <td><span className={`rk r${i}`}>{i + 1}</span></td><td>{b.team_name}</td>
                    <td className="num">{fmt(b.cash)}</td><td className="num">{fmt(b.holdings_value)}</td>
                    <td className="num"><b>{fmt(b.total)}</b></td>
                    <td className="num"><Pct v={pct(b.total, Number(game.starting_cash))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
      </section>
    </div>
  );
}
