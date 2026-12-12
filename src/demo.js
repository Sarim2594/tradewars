// DEMO MODE: a fake in-memory backend, so the screens can be previewed with no Convex backend.
// Only used when the app is built with VITE_DEMO=true. Real events never use this file.
import { DEFAULT_IMPACT_PCT, quote } from '../convex/market';

const now = Date.now();
const co = (id, name, sector, price, prev, start) => ({ id, name, sector, price, prev_price: prev, start_price: start });
const S = {
  game: { id: 1, round: 3, total_rounds: 6, status: 'open', ends_at: new Date(now + 9.5 * 60000).toISOString(),
    headline: 'A major war disrupts supply chains and infrastructure, hitting IT and electric vehicle companies hard.',
    starting_cash: 1000000, baseline_round: 2, news_ready: false, impact_pct: DEFAULT_IMPACT_PCT },
  companies: [
    co(1, 'ByteForge Systems', 'IT', 70, 100, 100), co(2, 'Cloudwave Digital', 'IT', 42, 60, 60),
    co(3, 'Voltara Motors', 'Electric vehicles', 55, 100, 100), co(4, 'Zenor EV', 'Electric vehicles', 30, 50, 50),
    co(5, 'Petrova Energy', 'Oil', 120, 90, 90), co(6, 'Sandstone Oil and Gas', 'Oil', 80, 55, 55),
    co(7, 'AgriNova Fertilizers', 'Agriculture', 62, 100, 100), co(8, 'TerraGrow Agro', 'Agriculture', 78, 50, 50),
    co(9, 'Pure Pantry Foods', 'Food', 85, 60, 60), co(10, 'Crunchly Snacks', 'Food', 74, 70, 70),
  ],
  team: { id: 'demo', name: 'Your Team', username: 'demo', cash: 215000 },
  holdings: [{ team_id: 'demo', company_id: 1, shares: 1500 }, { team_id: 'demo', company_id: 3, shares: 800 },
    { team_id: 'demo', company_id: 7, shares: 1000 }, { team_id: 'demo', company_id: 8, shares: 2000 },
    { team_id: 'demo', company_id: 6, shares: 1000 }],
  trades: [{ id: 't1', team_id: 'demo', company_id: 6, round: 3, side: 'buy', shares: 1000, price: 80, amount: 80000, company_name: 'Sandstone Oil and Gas', created_at: new Date(now - 60000).toISOString() }],
  rounds: [
    { round: 1, headline: 'Rapid technology growth and rising oil prices lift IT and electric vehicle companies.' },
    { round: 2, headline: 'A fertilizer scandal hits AgriNova Fertilizers while its small rival TerraGrow Agro gains.' },
    { round: 3, headline: 'A major war disrupts supply chains and infrastructure, hitting IT and electric vehicle companies hard.' }],
  refunds: [],
  results: [
    { team_id: 'demo', round: 1, cash: 400000, holdings_value: 662000, total: 1062000 },
    { team_id: 'demo', round: 2, cash: 295000, holdings_value: 646000, total: 941000 }],
  others: [],
  teamActive: true,
  fresh: false,
};
let user = null; const subs = [];
const emit = () => subs.forEach((f) => f('CHANGE', user ? { user: { id: user } } : null));
const err = (message) => ({ data: null, error: { message } });
const ok = (data = null) => ({ data, error: null });
const price = (id) => S.companies.find((c) => c.id === id);
const holdingsValue = () => S.holdings.reduce((t, h) => t + h.shares * (price(h.company_id).price || 0), 0);

function rpc(name, a = {}) {
  const g = S.game;
  switch (name) {
    case 'server_time': return ok(new Date().toISOString());
    case 'my_role': return ok(user === 'admin' ? 'admin' : S.teamActive ? 'team' : 'none');
    case 'place_order': {
      const c = price(a.p_company);
      if (g.status !== 'open' || new Date(g.ends_at).getTime() + 5000 <= Date.now()) return err('Trading is closed');
      if (!c) return err('Unknown company');
      if (!(a.p_amount > 0)) return err('Enter an amount');
      if (a.p_side !== 'buy' && a.p_side !== 'sell') return err('Invalid order type');
      const q = quote(c.exact_price ?? c.price, a.p_side, a.p_amount, g.impact_pct ?? DEFAULT_IMPACT_PCT);
      const n = q.shares;
      if (n < 1) return err(`That amount is less than the price of one share (${c.price})`);
      const cost = q.totalCents / 100, fill = q.fillCents / 100;
      let h = S.holdings.find((x) => x.company_id === c.id);
      if (a.p_side === 'buy') {
        if (cost > S.team.cash) return err('Not enough cash');
        S.team.cash -= cost;
        if (h) h.shares += n; else S.holdings.push({ team_id: 'demo', company_id: c.id, shares: n });
      } else {
        const owned = h ? h.shares : 0;
        if (n > owned) return err(`You only own ${owned} share(s) of ${c.name}`);
        h.shares -= n; S.team.cash += cost;
      }
      c.exact_price = Math.max(0.01, q.newPrice); c.price = Math.max(0.01, Math.round(c.exact_price * 100) / 100);
      S.trades.unshift({ id: String(Date.now()), team_id: 'demo', company_id: c.id, round: g.round, side: a.p_side, shares: n, price: fill, amount: cost, company_name: c.name, created_at: new Date().toISOString() });
      return ok({ shares: n, cost, price: fill });
    }
    case 'admin_set_prices':
      if (g.baseline_round !== g.round) { S.companies.forEach((c) => (c.prev_price = c.price)); g.baseline_round = g.round; }
      a.p.forEach((p) => { const c = price(p.id); if (c && p.price > 0) { c.price = p.price; c.exact_price = p.price; } });
      if (g.round === 0) S.companies.forEach((c) => { if (c.price != null) { c.start_price = c.price; c.prev_price = c.price; } });
      return ok();
    case 'admin_set_headline':
      if (g.status === 'open' && new Date(g.ends_at).getTime() + 5000 > Date.now()) return err(`Round ${g.round} is still running. Publish the next headline after it ends.`);
      g.headline = (a.p_text || '').trim(); g.news_ready = g.headline !== ''; return ok();
    case 'admin_set_impact': g.impact_pct = a.p_pct; return ok();
    case 'admin_start_round':
      if (g.round === 0 && S.companies.some((c) => !(c.price > 0))) return err('Set a price for every company before starting Round 1');
      if (g.status === 'open' && new Date(g.ends_at).getTime() + 5000 > Date.now()) return err('A round is already open');
      if (g.round >= g.total_rounds) return err('All rounds are finished');
      if (!g.news_ready) return err(`Publish the headline for Round ${g.round + 1} before starting it`);
      g.news_ready = false; g.round += 1; S.rounds.push({ round: g.round, headline: g.headline }); g.status = 'open'; g.ends_at = new Date(Date.now() + a.p_minutes * 60000).toISOString(); return ok();
    case 'admin_close_round':
      if (g.status === 'open') {
        const hv = S.holdings.reduce((t, h) => t + h.shares * price(h.company_id).price, 0);
        S.results.push({ team_id: 'demo', round: g.round, cash: S.team.cash, holdings_value: hv, total: S.team.cash + hv });
        g.status = g.round >= g.total_rounds ? 'finished' : 'closed'; g.ends_at = new Date().toISOString();
      }
      return ok();
    case 'admin_extend_round': g.ends_at = new Date(new Date(g.ends_at).getTime() + a.p_minutes * 60000).toISOString(); return ok();
    case 'admin_leaderboard': {
      const mine = S.holdings.reduce((s, h) => s + h.shares * price(h.company_id).price, 0);
      const rows = (S.teamActive ? [[S.team.name, S.team.cash, mine]] : []).map(([team_name, cash, holdings_value]) =>
        ({ team_name, cash, holdings_value, total: cash + holdings_value }));
      return ok(rows.sort((x, y) => y.total - x.total));
    }
    case 'admin_add_company': {
      if (!a.p_name.trim()) return err('Enter a company name');
      if (S.companies.some((c) => c.name.toLowerCase() === a.p_name.trim().toLowerCase())) return err('A company with that name already exists');
      S.companies.push(co(Math.max(...S.companies.map((c) => c.id)) + 1, a.p_name.trim(), a.p_sector.trim() || 'Other', a.p_price, a.p_price, a.p_price)); return ok();
    }
    case 'admin_update_company': { const c = price(a.p_id); c.name = a.p_name.trim(); c.sector = a.p_sector.trim() || 'Other'; return ok(); }
    case 'admin_delete_company': {
      if (g.status === 'open') return err('Close the open round before removing a company');
      const h = S.holdings.find((x) => x.company_id === a.p_id);
      const gone = price(a.p_id);
      if (h && h.shares > 0) {
        S.team.cash += h.shares * gone.price;
        S.refunds.unshift({ id: `r${Date.now()}`, company_name: gone.name, shares: h.shares, price: gone.price, amount: h.shares * gone.price, round: g.round, created_at: new Date().toISOString() });
      }
      S.holdings = S.holdings.filter((x) => x.company_id !== a.p_id);
      S.companies = S.companies.filter((c) => c.id !== a.p_id); return ok({ teams: h && h.shares > 0 ? 1 : 0, amount: h ? h.shares * gone.price : 0 });
    }
    case 'admin_round_results': return ok(S.results.map((r) => ({ team_name: S.team.name, round_no: r.round, cash: r.cash, holdings_value: r.holdings_value, total: r.total })));
    case 'admin_reset_game':
      S.trades = []; S.holdings = []; S.results = []; S.rounds = []; S.refunds = []; S.team.cash = g.starting_cash;
      S.companies.forEach((c) => { c.price = null; c.prev_price = null; c.start_price = null; c.exact_price = null; });
      Object.assign(g, { round: 0, status: 'not_started', headline: '', ends_at: null, baseline_round: -1, news_ready: false });
      return ok();
    default: return err('Not available in demo');
  }
}
const read = (t) => ({ game_state: S.game, companies: S.companies, teams: S.team, holdings: S.holdings, trades: S.trades, rounds: S.rounds, round_results: S.results, refunds: S.refunds })[t];
function from(t) {
  const b = { select: () => b, order: () => b, eq: () => b, limit: () => b, single: () => b,
    then: (res, rej) => Promise.resolve({ data: read(t), error: null }).then(res, rej) };
  return b;
}
export const demoClient = {
  from, rpc: (n, a) => Promise.resolve(rpc(n, a)),
  auth: {
    getSession: () => Promise.resolve({ data: { session: user ? { user: { id: user } } : null } }),
    onAuthStateChange: (f) => { subs.push(f); return { data: { subscription: { unsubscribe() {} } } }; },
    signInWithPassword: ({ email }) => { user = email.split('@')[0]; emit(); return Promise.resolve({ error: null }); },
    signOut: () => { user = null; emit(); return Promise.resolve({}); },
  },
  setDemoName: (n) => { if (n.toLowerCase() !== 'admin') {
      S.team.name = n || 'Your Team'; S.teamActive = true;
      if (S.fresh) { S.team.cash = S.game.starting_cash; S.holdings = []; S.trades = []; S.fresh = false; } // a new team starts with the full amount
    } },
  channel: () => { const c = { on: () => c, subscribe: () => c }; return c; },
  removeChannel() {},
};
