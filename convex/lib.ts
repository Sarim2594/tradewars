import { ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { DEFAULT_IMPACT_PCT } from "./market";

// An error whose message the app shows to the user as-is.
export function fail(message: string): never {
  throw new ConvexError(message);
}

// Same rule as the login screen: "Alpha Wolves" -> alphawolves.
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

// The admin login name, from the ADMIN_USERNAME environment variable on Convex (default: admin).
export const adminUsername = () => slug(process.env.ADMIN_USERNAME ?? "") || "admin";

// Money: work in whole cents so that 0.1 + 0.2 style rounding never creeps in.
export const toCents = (x: number) => Math.round(x * 100);
export const fromCents = (c: number) => c / 100;
export const round2 = (x: number) => fromCents(toCents(x));

// A share price as stored: rounded to cents, at least 0.01. Anything smaller would round to 0
// and let a team buy unlimited shares.
export function checkedPrice(x: number, what = "Price"): number {
  const price = Number.isFinite(x) ? round2(x) : 0;
  if (!(price >= 0.01)) fail(`${what} must be at least 0.01`);
  return price;
}

// Round lengths in minutes, as typed by the admin.
export function checkedMinutes(x: number): number {
  if (!Number.isFinite(x) || x <= 0) fail("Enter the number of minutes (more than 0)");
  if (x > 24 * 60) fail("A round cannot be longer than 24 hours");
  return x;
}

export const DEFAULT_GAME = {
  round: 0,
  totalRounds: 6,
  status: "not_started" as const,
  headline: "",
  endsAt: null,
  startingCash: 1000000,
  baselineRound: -1,
  graceSeconds: 5,
  newsReady: false,
  impactPct: DEFAULT_IMPACT_PCT,
};

// Starting companies (names and sectors only; the admin sets the prices).
export const DEFAULT_COMPANIES: [string, string][] = [
  ["ByteForge Systems", "IT"],
  ["Cloudwave Digital", "IT"],
  ["Voltara Motors", "Electric vehicles"],
  ["Zenor EV", "Electric vehicles"],
  ["Petrova Energy", "Oil"],
  ["Sandstone Oil and Gas", "Oil"],
  ["AgriNova Fertilizers", "Agriculture"],
  ["TerraGrow Agro", "Agriculture"],
  ["Pure Pantry Foods", "Food"],
  ["Crunchly Snacks", "Food"],
];

export async function getGame(ctx: QueryCtx): Promise<Doc<"game"> | null> {
  return await ctx.db.query("game").first();
}

export async function requireGame(ctx: QueryCtx): Promise<Doc<"game">> {
  const game = await getGame(ctx);
  if (game === null) fail("The game is not set up yet. Run npm run create-teams first.");
  return game;
}

// Trading is accepted until the end of the round plus a few grace seconds.
export function tradingOpen(game: Doc<"game">, now: number) {
  return (
    game.status === "open" &&
    game.endsAt !== null &&
    now < game.endsAt + game.graceSeconds * 1000
  );
}

export async function isAdmin(ctx: QueryCtx): Promise<boolean> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) return false;
  const row = await ctx.db
    .query("admins")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  return row !== null;
}

export async function requireAdmin(ctx: QueryCtx) {
  if (!(await isAdmin(ctx))) fail("Admins only");
}

export async function getMyTeam(ctx: QueryCtx): Promise<Doc<"teams"> | null> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) return null;
  return await ctx.db
    .query("teams")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

// Current price of every company. A company with no price counts as 0.
export async function priceMap(ctx: QueryCtx): Promise<Map<Id<"companies">, number>> {
  const companies = await ctx.db.query("companies").collect();
  return new Map(companies.map((c) => [c._id, c.price ?? 0]));
}

export async function holdingsOf(ctx: QueryCtx, teamId: Id<"teams">) {
  return await ctx.db
    .query("holdings")
    .withIndex("by_team_company", (q) => q.eq("teamId", teamId))
    .collect();
}

// Cash, shares value and total of one team at the current prices.
export async function valueOf(
  ctx: QueryCtx,
  team: Doc<"teams">,
  prices: Map<Id<"companies">, number>,
) {
  const holdings = await holdingsOf(ctx, team._id);
  const holdingsCents = holdings.reduce(
    (sum, h) => sum + h.shares * toCents(prices.get(h.companyId) ?? 0),
    0,
  );
  const cash = team.cash;
  const holdingsValue = fromCents(holdingsCents);
  return { cash, holdingsValue, total: fromCents(toCents(cash) + holdingsCents) };
}

// Records every team's cash, shares value and total at the end of a round.
// The first snapshot of a round wins, so it always reflects the prices of that round.
export async function takeSnapshot(ctx: MutationCtx, round: number) {
  const prices = await priceMap(ctx);
  const teams = await ctx.db.query("teams").collect();
  for (const team of teams) {
    const existing = await ctx.db
      .query("roundResults")
      .withIndex("by_team_round", (q) => q.eq("teamId", team._id).eq("round", round))
      .unique();
    if (existing !== null) continue;
    const v = await valueOf(ctx, team, prices);
    await ctx.db.insert("roundResults", { teamId: team._id, round, ...v });
  }
}

// ---------- Shapes sent to the browser (the same field names the screens already use) ----------
export const gameOut = (g: Omit<Doc<"game">, "_id" | "_creationTime">) => ({
  id: 1,
  round: g.round,
  total_rounds: g.totalRounds,
  status: g.status,
  headline: g.headline,
  ends_at: g.endsAt === null ? null : new Date(g.endsAt).toISOString(),
  starting_cash: g.startingCash,
  baseline_round: g.baselineRound,
  grace_seconds: g.graceSeconds,
  news_ready: g.newsReady === true,
  impact_pct: g.impactPct ?? DEFAULT_IMPACT_PCT,
});

export const companyOut = (c: Doc<"companies">) => ({
  id: c._id,
  name: c.name,
  sector: c.sector,
  price: c.price,
  prev_price: c.prevPrice,
  start_price: c.startPrice,
  exact_price: c.exactPrice ?? c.price,
});
