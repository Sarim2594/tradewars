import { useEffect, useMemo, useState } from 'react';
import { rpc } from './backend';
import { useGame, useNow, useRingTotal } from './useGame';
import { phase, fmt, mmss, numericOnly } from './util';
import { Ring, Pips, Logo, Toast, Arrow, useCountUp, useFlash } from './ui';
import History, { Pct, pct } from './History';
import { DEFAULT_IMPACT_PCT, quote } from '../convex/market';

// Refund notices the team has already closed, remembered on this device.
const SEEN_KEY = 'tradewars-refunds-seen';
const readSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch { return []; } };

export default function Dashboard({ onLogout }) {
  const { data, error, reload, offset } = useGame(true);
  const now = useNow(offset);
  const [companyId, setCompanyId] = useState('');
  const [side, setSide] = useState('buy');
  const [amount, setAmount] = useState('');
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [seen, setSeen] = useState(readSeen);
  const [showFinal, setShowFinal] = useState(true);
  const [jumpToResults, setJumpToResults] = useState(false);
  // After leaving the finish screen, scroll straight to the round-by-round results.
  useEffect(() => {
    if (!jumpToResults || showFinal) return;
    setJumpToResults(false);
    requestAnimationFrame(() => document.getElementById('results')?.scrollIntoView({ block: 'start' }));
  }, [jumpToResults, showFinal]);
  // Once the portfolio card scrolls out of view, a compact bar with the time, news and
  // portfolio value stays pinned to the top of the screen.
  const [headerEnd, setHeaderEnd] = useState(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    if (!headerEnd) return;
    const io = new IntersectionObserver(([e]) => setPinned(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(headerEnd);
    return () => io.disconnect();
  }, [headerEnd]);

  const v = useMemo(() => {
    if (!data) return null;
    const owned = Object.fromEntries(data.holdings.map((h) => [h.company_id, h.shares]));
    const rows = data.companies.map((c) => {
      const shares = owned[c.id] || 0;
      const change = c.prev_price > 0 ? (c.price / c.prev_price - 1) * 100 : 0;
      return { ...c, shares, value: shares * c.price, change };
    });
    const holdingsValue = rows.reduce((s, r) => s + r.value, 0);
    const cash = Number(data.team.cash);
    const rt = data.trades.filter((t) => t.round === data.game.round);
    return { rows, holdingsValue, cash, total: cash + holdingsValue, start: Number(data.game.starting_cash),
      bought: rt.some((t) => t.side === 'buy'), sold: rt.some((t) => t.side === 'sell'), roundTrades: rt };
  }, [data]);

  const flash = useFlash(v ? v.rows : []);
  const shown = useCountUp(v ? v.total : 0);
  const ph = data ? phase(data.game, now) : { remaining: 0 };
  const ringTotal = useRingTotal(data ? data.game.round : 0, ph.remaining);

  if (!data || !v) return <div className="center">{error ? `Connection problem: ${error}` : 'Loading…'}</div>;

  const { game, team, companies } = data;
  const company = v.rows.find((r) => String(r.id) === String(companyId));
  const amt = Number(amount);
  const priced = company && company.price > 0;
  const impact = game.impact_pct ?? DEFAULT_IMPACT_PCT;
  // The same quote the server will make: big orders move the price and fill after their own move.
  const q = priced && amt > 0 ? quote(Number(company.exact_price ?? company.price), side, amt, impact) : null;
  const n = q ? q.shares : 0;
  const cost = q ? q.totalCents / 100 : 0;
  const fill = q ? q.fillCents / 100 : 0;
  // A removed company is no longer in the market list: its trades carry its name.
  const nameOf = (t) => companies.find((c) => c.id === t.company_id)?.name || t.company_name || 'Removed company';
  const allRefunds = data.refunds || [];
  const roundRefunds = allRefunds.filter((r) => r.round === game.round);
  const profit = v.total - v.start;
  const signed = (x) => `${x >= 0 ? '+' : '-'}${fmt(Math.abs(x))}`;
  const resByRound = Object.fromEntries(data.results.map((r) => [r.round, Number(r.total)]));
  const baseRound = game.status === 'open' ? game.round - 1 : game.round;
  const baseTotal = baseRound >= 1 ? resByRound[baseRound] : null;
  const xp = Math.max(0, Math.min(100, (v.total / (v.start * 2)) * 100));

  async function submit() {
    setBusy(true); setMsg(null);
    const { data: res, error } = await rpc('place_order', { p_company: company.id, p_side: side, p_amount: amt });
    setBusy(false);
    if (error) setMsg({ type: 'err', text: error.message });
    else {
      setMsg({ type: 'ok', text: `${side === 'buy' ? 'Bought' : 'Sold'} ${res.shares} share${res.shares > 1 ? 's' : ''} at ${fmt(res.price)} for ${fmt(res.cost)}` });
      setAmount(''); setCustom(''); reload();
    }
  }

  // p is a fraction of cash (buy) or of the shares held (sell); always whole shares.
  function quick(p) {
    if (!priced) return;
    const k = side === 'buy' ? Math.floor((v.cash * p) / company.price) : Math.floor(company.shares * p);
    setAmount(String(k * company.price));
  }
  function onCustom(e) {
    let text = numericOnly(e.target.value);
    if (Number(text) > 100) text = '100';
    setCustom(text);
    const p = Number(text);
    if (p > 0 && p <= 100) quick(p / 100);
  }
  // Switching between Buy and Sell starts a fresh order.
  function pickSide(next) {
    if (next === side) return;
    setSide(next); setCompanyId(''); setAmount(''); setCustom(''); setMsg(null);
  }
  const refunds = allRefunds.filter((r) => !seen.includes(r.id));
  function closeRefund(id) {
    const next = [...seen, id].slice(-50);
    setSeen(next);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  }

  // The last round is over: closed by the admin, or its time (and grace) ran out.
  const over = game.status === 'finished'
    || (game.status === 'open' && game.round >= game.total_rounds && ph.key === 'closed');
  if (over && showFinal) {
    return (
      <div className="app">
        <header className="bar">
          <div className="brand"><Logo /> Trade<span>Wars</span></div>
          <button className="btn ghost sm" onClick={onLogout}>Log Out</button>
        </header>
        <section className="card final">
          <span className="label">Competition Finished</span>
          <h1 className="final-h">Congratulations, Mr. Trader!</h1>
          <p className="muted">All {game.total_rounds} rounds are over. Here is how {team.name} finished.</p>
          <span className="label">Final Portfolio Value</span>
          <b className="big">{fmt(v.total)}</b>
          <div className="pills center-pills">
            <span className="pill"><em>Since Start</em><Pct v={pct(v.total, v.start)} /><small>{signed(profit)}</small></span>
            <span className="pill"><em>Cash</em>{fmt(v.cash)}</span>
            <span className="pill"><em>Shares Value</em>{fmt(v.holdingsValue)}</span>
          </div>
          <p className="muted small">The organisers will announce the final rankings.</p>
          <button className="btn gold" onClick={() => { setShowFinal(false); setJumpToResults(true); }}>See My Round-by-Round Results</button>
        </section>
      </div>
    );
  }

  const chip = game.round === 0 ? null
    : v.bought && v.sold ? ['Bought and Sold This Round', 'mix']
    : v.bought ? ['Bought This Round', 'buy'] : v.sold ? ['Sold This Round', 'sell']
    : ['Holding: No Trades Yet', 'hold'];
  const canSubmit = ph.open && company && n >= 1 && !busy && (side === 'buy' ? cost <= v.cash : n <= company.shares);

  return (
    <div className="app">
      <div className={`pinbar ${pinned ? 'show' : ''}`} aria-hidden={!pinned}>
        <div className="pinbar-in">
          <div className={`pin-time ${ph.key} ${ph.key === 'open' && ph.remaining <= 60 ? 'low' : ''}`}>
            <b>{ph.key === 'open' ? mmss(ph.remaining) : ph.key === 'finished' ? 'Final' : 'Standby'}</b>
            <small>{game.round > 0 ? `Round ${game.round} of ${game.total_rounds}` : 'Not Started'}</small>
          </div>
          <div className="pin-news">
            <span className="news-tag"><i /> Market News</span>
            <span className="pin-text">{game.headline || 'No headline yet'}</span>
          </div>
          <div className="pin-value">
            <small>Portfolio Value</small>
            <b>{fmt(Math.round(shown))}</b>
            <Pct v={pct(v.total, v.start)} />
          </div>
        </div>
      </div>

      <header className="bar">
        <div className="brand"><Logo /> Trade<span>Wars</span></div>
        <button className="btn ghost sm" onClick={onLogout}>Log Out</button>
      </header>

      <section className={`hero card ${ph.key}`}>
        <div>
          <span className="label">Team</span>
          <h1 className="teamname">{team.name}</h1>
          <Pips game={game} />
          <div className="phase">{ph.label}</div>
          {chip && <span className={`chip ${chip[1]}`}>{chip[0]}</span>}
        </div>
        {ph.key === 'open' ? <Ring remaining={ph.remaining} total={ringTotal} />
          : <div className="ring lg idle"><div className="ring-t small-t">{ph.key === 'finished' ? 'Final' : 'Standby'}</div></div>}
      </section>

      {game.headline && (
        <section className="news" key={game.headline}>
          <span className="news-tag"><i /> Market News</span>
          <span className="news-text">{game.headline}</span>
        </section>
      )}
      {error && <div className="toast err">Connection problem, retrying… ({error})</div>}

      <section className="score card" ref={setHeaderEnd}>
        <div className="score-main">
          <span className="label">Portfolio Value</span>
          <b className="big">{fmt(Math.round(shown))}</b>
          <div className="pills">
            <span className="pill"><em>Since Start</em><Pct v={pct(v.total, v.start)} /><small>{signed(profit)}</small></span>
            {baseTotal != null && (
              <span className="pill"><em>Since Round {baseRound}</em><Pct v={pct(v.total, baseTotal)} /><small>{signed(v.total - baseTotal)}</small></span>
            )}
          </div>
          <div className="xp"><div className="xp-fill" style={{ width: `${xp}%` }} /><i title="Starting value" /></div>
        </div>
        <div className="tile"><span className="label">Cash</span><b>{fmt(v.cash)}</b></div>
        <div className="tile"><span className="label">Shares Value</span><b>{fmt(v.holdingsValue)}</b></div>
      </section>

      <div className="layout">
        <section className="card">
          <h2 className="h c">Market</h2>
          <div className="scroll">
            <table className="mkt">
              <thead><tr><th>Company</th><th>Price</th><th>Change</th><th>Owned</th><th>Value</th></tr></thead>
              <tbody>
                {v.rows.map((r) => (
                  <tr key={r.id} className={`${String(r.id) === String(companyId) ? 'sel' : ''} ${flash[r.id] ? 'f-' + flash[r.id] : ''}`}>
                    <td><b>{r.name}</b><div className="muted small">{r.sector}</div></td>
                    <td className="num"><b>{fmt(r.price)}</b></td>
                    <td className={`num ${r.change > 0 ? 'up' : r.change < 0 ? 'down' : ''}`}>
                      <span className="chg">{r.change > 0 ? <Arrow dir="up" /> : r.change < 0 ? <Arrow dir="down" /> : '– '}{Math.abs(r.change).toFixed(1)}%</span></td>
                    <td className="num">{r.shares}</td>
                    <td className="num">{fmt(r.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="ticket card">
          <h2 className="h c">Place an Order</h2>
          <div className="seg">
            <button className={side === 'buy' ? 'on buy' : ''} onClick={() => pickSide('buy')}>Buy</button>
            <button className={side === 'sell' ? 'on sell' : ''} onClick={() => pickSide('sell')}>Sell</button>
          </div>
          <label>Company
            <select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
              <option value="">Select a company</option>
              {v.rows.map((r) => <option key={r.id} value={r.id}>{r.name} ({fmt(r.price)})</option>)}
            </select>
          </label>
          <label>Amount to {side}
            <input type="text" inputMode="decimal" autoComplete="off" value={amount}
                   onChange={(e) => { setAmount(numericOnly(e.target.value)); setCustom(''); }} placeholder="e.g. 100000" />
          </label>
          <div className="quick">
            {[0.25, 0.5, 1].map((p) => (
              <button key={p} className="btn ghost sm" disabled={!company} onClick={() => { setCustom(''); quick(p); }}>{p === 1 ? 'Max' : `${p * 100}%`}</button>
            ))}
            <div className="pct">
              <input type="text" inputMode="decimal" autoComplete="off" placeholder="Custom" value={custom} disabled={!company} onChange={onCustom} />
              <span>%</span>
            </div>
          </div>
          {company && amt > 0 && <p className="muted small">{n >= 1
            ? `${side === 'buy' ? 'Buys' : 'Sells'} ${n} whole share${n > 1 ? 's' : ''} at about ${fmt(fill)} each for about ${fmt(cost)}.`
            : `Less than one share (${fmt(company.price)})`}</p>}
          {impact > 0 && <p className="muted small">Prices follow supply and demand: buying pushes a price up, selling pushes it down. Your order fills at the price after its own move.</p>}
          <button className={`btn ${side === 'buy' ? 'teal' : 'red'}`} disabled={!canSubmit} onClick={submit}>{side === 'buy' ? 'Confirm Buy' : 'Confirm Sell'}</button>
          {!ph.open && <p className="muted small">Orders open when a round is running.</p>}
          <Toast msg={msg} onDone={() => setMsg(null)} />
          <h2 className="h c">This Round</h2>
          {v.roundTrades.length === 0 && roundRefunds.length === 0 ? <p className="muted small">No trades yet. Your portfolio carries forward.</p> : (
            <ul className="log">
              {roundRefunds.map((r) => (
                <li key={r.id}><b className="gold-t">Refunded</b> {r.shares} × {r.company_name} @ {fmt(r.price)} <span className="muted">(company removed)</span></li>))}
              {v.roundTrades.map((t) => (
                <li key={t.id}><b className={t.side === 'buy' ? 'up' : 'down'}>{t.side === 'buy' ? 'Bought' : 'Sold'}</b> {t.shares} × {nameOf(t)} @ {fmt(t.price)}</li>))}
            </ul>)}
        </aside>
      </div>

      <History game={game} rounds={data.rounds} results={data.results} trades={data.trades} refunds={allRefunds}
               nameOf={nameOf} total={v.total} start={v.start} />

      {refunds.length > 0 && (
        <div className="popups" role="status" aria-live="polite">
          {refunds.slice(0, 3).map((r) => (
            <div className="refund" key={r.id}>
              <div className="refund-h"><b>Refund Received</b>
                <button className="x" onClick={() => closeRefund(r.id)} aria-label="Close">×</button></div>
              <p><b>{r.company_name}</b> was removed from the market. Your {r.shares} share{r.shares === 1 ? '' : 's'} were
                refunded at {fmt(r.price)} each: <b className="up">+{fmt(r.amount)}</b> added to your cash.</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
