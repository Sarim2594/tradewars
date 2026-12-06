import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import { internalAction, internalMutation } from "./_generated/server";
import { DEFAULT_COMPANIES, DEFAULT_GAME, fail, getGame } from "./lib";

// These functions are internal: only `npm run create-teams` (through the Convex CLI) can call them.

// Creates the game row and the starting companies the first time. Safe to run again.
export const init = internalMutation({
  args: {},
  handler: async (ctx) => {
    if ((await getGame(ctx)) !== null) return;
    await ctx.db.insert("game", DEFAULT_GAME);
    if ((await ctx.db.query("companies").first()) === null) {
      for (const [name, sector] of DEFAULT_COMPANIES) {
        await ctx.db.insert("companies", { name, sector, price: null, prevPrice: null, startPrice: null });
      }
    }
  },
});

// Creates one login (and its team, or its admin row).
export const createAccount = internalMutation({
  args: {
    username: v.string(),
    password: v.string(),
    role: v.union(v.literal("admin"), v.literal("team")),
    teamName: v.optional(v.string()),
  },
  handler: async (ctx, { username, password, role, teamName }) => {
    const taken = await ctx.runQuery(components.authUsername.public.getUserIdByUsername, { username });
    if (taken !== null) fail("already exists");
    if (role === "team") {
      const sameName = (await ctx.db.query("teams").collect()).some(
        (t) => t.name.toLowerCase() === (teamName ?? "").toLowerCase(),
      );
      if (sameName) fail("a team with that name already exists");
    }

    const userId = await ctx.db.insert("users", { username });
    await ctx.runMutation(components.auth.public.markUserIdCreated, { userId });
    const name = await ctx.runMutation(components.authUsername.public.setUsername, { userId, username });
    if (!name.success) fail(`invalid username (${name.userError.error})`);
    const pw = await ctx.runMutation(components.authPassword.public._internal_dangerous_setPassword, {
      userId,
      password,
      minimumLength: 10,
    });
    if (!pw.success) fail(`invalid password (${pw.userError.error})`);

    if (role === "admin") {
      await ctx.db.insert("admins", { userId });
    } else {
      const game = await getGame(ctx);
      await ctx.db.insert("teams", {
        userId,
        name: teamName ?? username,
        username,
        cash: (game ?? DEFAULT_GAME).startingCash,
      });
    }
  },
});

// Sets up the game, then creates every login in the list, one at a time.
// Returns which ones were created and why the others were skipped.
export const createAccounts = internalAction({
  args: {
    accounts: v.array(
      v.object({
        username: v.string(),
        password: v.string(),
        role: v.union(v.literal("admin"), v.literal("team")),
        teamName: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, { accounts }) => {
    await ctx.runMutation(internal.setup.init, {});
    const results: { username: string; ok: boolean; error?: string }[] = [];
    for (const account of accounts) {
      try {
        await ctx.runMutation(internal.setup.createAccount, account);
        results.push({ username: account.username, ok: true });
      } catch (e: any) {
        results.push({ username: account.username, ok: false, error: String(e?.data ?? e?.message ?? e) });
      }
    }
    return results;
  },
});
