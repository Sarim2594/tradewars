// The one place the screens talk to the server.
// Real app: Convex (live queries, mutations and logins).
// VITE_DEMO=true: the in-memory fake backend in demo.js, for a self-contained preview.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConvexReactClient, useConvexAuth, useQuery } from 'convex/react';
import { anyApi } from 'convex/server';
import { useAuthActions } from '@convex-dev/auth/react';
import { useSignInWithUsernamePassword } from '@convex-dev/auth/methods/username-password/react';
import { demoClient } from './demo.js';

export const DEMO = !!import.meta.env.VITE_DEMO;
export const api = anyApi; // references to the functions in the convex/ folder, e.g. api.game.state

const URL = import.meta.env.VITE_CONVEX_URL;
export const MISSING_URL = !DEMO && !URL;
export const convex = DEMO || MISSING_URL ? null : new ConvexReactClient(URL);

// Teams log in with their team name. It is reduced to lowercase letters and digits
// ("Alpha Wolves" -> alphawolves), so capitals, spaces and punctuation do not matter.
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

const errorText = (e) => (typeof e?.data === 'string' ? e.data : e?.message || 'Something went wrong');

// ---------- Actions: rpc(name, args) -> { data, error } ----------
const CALLS = {
  place_order: ['mutation', api.trading.placeOrder, (a) => ({ companyId: String(a.p_company), side: a.p_side, amount: a.p_amount })],
  admin_set_headline: ['mutation', api.admin.setHeadline, (a) => ({ text: a.p_text })],
  admin_extend_round: ['mutation', api.admin.extendRound, (a) => ({ minutes: a.p_minutes })],
  admin_set_impact: ['mutation', api.admin.setImpact, (a) => ({ pct: a.p_pct })],
  admin_start_round: ['mutation', api.admin.startRound, (a) => ({ minutes: a.p_minutes })],
  admin_close_round: ['mutation', api.admin.closeRound, () => ({})],
  admin_set_prices: ['mutation', api.admin.setPrices, (a) => ({ prices: a.p.map((x) => ({ id: String(x.id), price: x.price })) })],
  admin_add_company: ['mutation', api.admin.addCompany, (a) => ({ name: a.p_name, sector: a.p_sector, price: a.p_price })],
  admin_update_company: ['mutation', api.admin.updateCompany, (a) => ({ id: String(a.p_id), name: a.p_name, sector: a.p_sector })],
  admin_delete_company: ['mutation', api.admin.deleteCompany, (a) => ({ id: String(a.p_id) })],
  admin_reset_game: ['mutation', api.admin.resetGame, () => ({})],
  admin_round_results: ['query', api.admin.roundResults, () => ({})],
  admin_create_team: ['mutation', api.admin.createTeam, (a) => ({ name: a.name, password: a.password })],
  admin_reset_team_password: ['mutation', api.admin.resetTeamPassword, (a) => ({ id: String(a.id), password: a.password })],
  admin_remove_team: ['mutation', api.admin.removeTeam, (a) => ({ id: String(a.id) })],
};

export async function rpc(name, args = {}) {
  if (DEMO) return demoClient.rpc(name, args);
  const [kind, fn, toArgs] = CALLS[name];
  try {
    const data = await convex[kind](fn, toArgs(args));
    return { data, error: null };
  } catch (e) {
    return { data: null, error: { message: errorText(e) } };
  }
}

// ---------- Logging in and out ----------
export function useAuthState() {
  if (DEMO) return useDemoAuth();
  const { isLoading, isAuthenticated } = useConvexAuth();
  return { loading: isLoading, signedIn: isAuthenticated };
}

// Returns login(name, password) -> error text, or null when it worked.
export function useLogin() {
  if (DEMO) {
    return async (name, password) => {
      demoClient.setDemoName(name.trim());
      await demoClient.auth.signInWithPassword({ email: `${slug(name)}@demo`, password });
      return null;
    };
  }
  const { signIn } = useSignInWithUsernamePassword(api.auth);
  return useCallback(async (name, password) => {
    // If this is the admin name, the server first makes sure the admin login matches the
    // ADMIN_USERNAME / ADMIN_PASSWORD environment variables on Convex.
    try {
      await convex.mutation(api.setup.prepareLogin, { username: name });
    } catch (e) {
      return errorText(e);
    }
    const res = await signIn({ username: slug(name), password });
    if (res.status === 'complete') return null;
    if (res.userError?.error === 'RATE_LIMITED') return 'Too many attempts. Wait a minute and try again.';
    if (res.userError?.error === 'OTHER_ERROR') return 'Could not reach the server. Check the connection and try again.';
    return 'Wrong username or password.';
  }, [signIn]);
}

export function useLogout() {
  if (DEMO) return () => demoClient.auth.signOut();
  const { signOut } = useAuthActions();
  return signOut;
}

// 'admin', 'team', 'none', or undefined while loading.
export function useRole(signedIn) {
  if (DEMO) return useDemoRole(signedIn);
  const role = useQuery(api.game.myRole, signedIn ? {} : 'skip');
  return role === null ? undefined : role;
}

// ---------- Game data ----------
// Everything the screens show, kept live. Returns { data, error, reload, offset }.
export function useGameData(isTeam) {
  const offset = useServerOffset();
  if (DEMO) return { ...useDemoData(isTeam), offset };
  const state = useQuery(api.game.state, {});
  const mine = useQuery(api.game.myTeam, isTeam ? {} : 'skip');
  let data = null;
  if (state && (!isTeam || mine)) {
    data = { ...state, team: null, holdings: [], trades: [], rounds: [], results: [], refunds: [], ...(isTeam ? mine : {}) };
  }
  return { data, error: '', reload: () => {}, offset };
}

export function useLeaderboard() {
  if (DEMO) return useDemoPoll(async () => (await demoClient.rpc('admin_leaderboard')).data, 1000) || [];
  return useQuery(api.admin.leaderboard, {}) || [];
}

// Every team, names only (admin only).
export function useTeams() {
  if (DEMO) return [];
  return useQuery(api.admin.teams, {}) || [];
}

// Server time minus this device's time, in ms, so every device shows the same countdown.
function useServerOffset() {
  const offset = useRef(0);
  useEffect(() => {
    if (DEMO) return;
    const sync = async () => {
      try {
        const t0 = Date.now();
        const server = await convex.mutation(api.game.serverTime, {});
        offset.current = server - (t0 + Date.now()) / 2;
      } catch { /* keep the last offset */ }
    };
    sync();
    const i = setInterval(sync, 60000);
    return () => clearInterval(i);
  }, []);
  return offset;
}

// ---------- Demo mode helpers ----------
function useDemoPoll(load, ms) {
  const [value, setValue] = useState(undefined);
  useEffect(() => {
    let alive = true;
    const pull = async () => { const v = await load(); if (alive) setValue(v); };
    pull();
    const i = setInterval(pull, ms);
    return () => { alive = false; clearInterval(i); };
  }, []);
  return value;
}

function useDemoAuth() {
  const [session, setSession] = useState(undefined);
  useEffect(() => {
    demoClient.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = demoClient.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  return { loading: session === undefined, signedIn: !!session };
}

function useDemoRole(signedIn) {
  const [role, setRole] = useState(undefined);
  useEffect(() => {
    if (!signedIn) { setRole(undefined); return; }
    demoClient.rpc('my_role').then(({ data }) => setRole(data || 'none'));
  }, [signedIn]);
  return role;
}

function useDemoData(isTeam) {
  const [data, setData] = useState(null);
  const load = useCallback(async () => {
    const q = (t) => demoClient.from(t).select('*');
    const [game, companies] = await Promise.all([q('game_state'), q('companies')]);
    let extra = { team: null, holdings: [], trades: [], rounds: [], results: [], refunds: [] };
    if (isTeam) {
      const [team, holdings, trades, rounds, results, refunds] = await Promise.all(
        ['teams', 'holdings', 'trades', 'rounds', 'round_results', 'refunds'].map(q));
      extra = { team: team.data, holdings: holdings.data, trades: trades.data, rounds: rounds.data, results: results.data, refunds: refunds.data };
    }
    // Copies, so React sees every change in the in-memory demo state.
    setData(structuredClone({ game: game.data, companies: companies.data, ...extra }));
  }, [isTeam]);
  useEffect(() => {
    load();
    const i = setInterval(load, 500);
    return () => clearInterval(i);
  }, [load]);
  return { data, error: '', reload: load };
}
