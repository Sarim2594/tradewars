import { fmt } from './util';
import { Arrow, ValueChart } from './ui';

export const pct = (a, b) => (b > 0 && a != null ? (a / b - 1) * 100 : null);
export const Pct = ({ v }) => v == null ? <span className="muted">–</span> : (
  <span className={`chg ${v > 0 ? 'up' : v < 0 ? 'down' : ''}`}>{v > 0 ? <><Arrow dir="up" />+</> : v < 0 ? <Arrow dir="down" /> : ''}{v.toFixed(1)}%</span>
);

export default function History({ game, rounds, results, trades, refunds = [], nameOf, total, start }) {
  const byRound = Object.fromEntries(results.map((r) => [r.round, Number(r.total)]));
  const live = game.status === 'open';
  const rows = [];
  for (let r = 1; r <= game.round; r++) {
    const isLive = live && r === game.round;
    const value = isLive ? total : byRound[r];
    const prev = r === 1 ? start : byRound[r - 1];
    const rt = trades.filter((t) => t.round === r);
    const b = rt.some((t) => t.side === 'buy'), s = rt.some((t) => t.side === 'sell');
    const refunded = refunds.some((x) => x.round === r);
    const moves = b && s ? 'Bought and sold' : b ? 'Bought' : s ? 'Sold' : refunded ? '' : 'Held';
    rows.push({
      r, isLive, value, prev,
      headline: rounds.find((x) => x.round === r)?.headline || (r === 1 ? 'Opening market conditions' : '–'),
      moves: refunded ? (moves ? `${moves}, refunded` : 'Refunded') : moves,
    });
  }
  if (rows.length === 0) return null;
  const points = [{ label: 'Start', value: start },
    ...rows.filter((x) => x.value != null).map((x) => ({ label: `R${x.r}`, value: x.value, live: x.isLive }))];
  // Every buy, sell and refund, newest first.
  const log = [
    ...trades.map((t) => ({ id: t.id, round: t.round, at: t.created_at, kind: t.side === 'buy' ? 'Bought' : 'Sold',
      cls: t.side === 'buy' ? 'up' : 'down', name: nameOf ? nameOf(t) : t.company_name, shares: t.shares, price: t.price, amount: t.amount })),
    ...refunds.map((x) => ({ id: x.id, round: x.round, at: x.created_at, kind: 'Refunded', cls: 'gold-t',
      name: `${x.company_name} (removed)`, shares: x.shares, price: x.price, amount: x.amount })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return (
    <section className="card hist" id="results">
      <h2 className="h c">Round by Round</h2>
      <ValueChart points={points} />
      <div className="scroll">
        <table>
          <thead><tr><th>Round</th><th>Market News</th><th>Your Moves</th><th>Value</th><th>Round Change</th><th>Since Start</th></tr></thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.r}>
                <td><b>{x.r}</b>{x.isLive && <span className="live">Live</span>}</td>
                <td className="news-cell">{x.headline}</td>
                <td>{x.moves}</td>
                <td className="num">{x.value != null ? fmt(x.value) : '–'}</td>
                <td className="num"><Pct v={pct(x.value, x.prev)} /></td>
                <td className="num"><Pct v={pct(x.value, start)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {log.length > 0 && (<>
        <h2 className="h c">Transaction History</h2>
        <div className="scroll tx">
          <table>
            <thead><tr><th>Round</th><th>Type</th><th>Company</th><th>Shares</th><th>Price</th><th>Amount</th></tr></thead>
            <tbody>
              {log.map((x) => (
                <tr key={x.id}>
                  <td>{x.round ?? '–'}</td>
                  <td><b className={x.cls}>{x.kind}</b></td>
                  <td>{x.name}</td>
                  <td className="num">{fmt(x.shares)}</td>
                  <td className="num">{fmt(x.price)}</td>
                  <td className="num">{fmt(x.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>)}
    </section>
  );
}
