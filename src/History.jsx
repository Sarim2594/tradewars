import { fmt } from './util';
import { Arrow, ValueChart } from './ui';

export const pct = (a, b) => (b > 0 && a != null ? (a / b - 1) * 100 : null);
export const Pct = ({ v }) => v == null ? <span className="muted">–</span> : (
  <span className={`chg ${v > 0 ? 'up' : v < 0 ? 'down' : ''}`}>{v > 0 ? <><Arrow dir="up" />+</> : v < 0 ? <Arrow dir="down" /> : ''}{v.toFixed(1)}%</span>
);

export default function History({ game, rounds, results, trades, total, start }) {
  const byRound = Object.fromEntries(results.map((r) => [r.round, Number(r.total)]));
  const live = game.status === 'open';
  const rows = [];
  for (let r = 1; r <= game.round; r++) {
    const isLive = live && r === game.round;
    const value = isLive ? total : byRound[r];
    const prev = r === 1 ? start : byRound[r - 1];
    const rt = trades.filter((t) => t.round === r);
    const b = rt.some((t) => t.side === 'buy'), s = rt.some((t) => t.side === 'sell');
    rows.push({
      r, isLive, value, prev,
      headline: rounds.find((x) => x.round === r)?.headline || (r === 1 ? 'Opening market conditions' : '–'),
      moves: b && s ? 'Bought and sold' : b ? 'Bought' : s ? 'Sold' : 'Held',
    });
  }
  if (rows.length === 0) return null;
  const points = [{ label: 'Start', value: start },
    ...rows.filter((x) => x.value != null).map((x) => ({ label: `R${x.r}`, value: x.value, live: x.isLive }))];
  return (
    <section className="card hist">
      <h2 className="h">Round by round</h2>
      <ValueChart points={points} />
      <div className="scroll">
        <table>
          <thead><tr><th>Round</th><th>Market news</th><th>Your moves</th><th>Value</th><th>Round change</th><th>Since start</th></tr></thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.r}>
                <td><b>{x.r}</b>{x.isLive && <span className="live">LIVE</span>}</td>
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
    </section>
  );
}
