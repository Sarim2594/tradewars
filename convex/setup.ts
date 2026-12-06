import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { mutation, type MutationCtx } from "./_generated/server";
import { DEFAULT_COMPANIES, DEFAULT_GAME, adminUsername, fail, getGame, slug } from "./lib";

// Creates the game row and the starting companies the first time. Safe to run again.
export async function ensureGame(ctx: MutationCtx) {
  if ((await getGame(ctx)) !== null) return;
  await ctx.db.insert("game", DEFAULT_GAME);
  if ((await ctx.db.query("companies").first()) === null) {
    for (const [name, sector] of DEFAULT_COMPANIES) {
      await ctx.db.insert("companies", { name, sector, price: null, prevPrice: null, startPrice: null });
    }
  }
}

export async function setPassword(ctx: MutationCtx, userId: Id<"users">, password: string, minimumLength: number) {
  const pw = await ctx.runMutation(components.authPassword.public._internal_dangerous_setPassword, {
    userId,
    password,
    minimumLength,
  });
  if (!pw.success) {
    const e = pw.userError;
    if (e.error === "PASSWORD_TOO_SHORT") fail(`The password must be at least ${minimumLength} characters long`);
    if (e.error === "PASSWORD_TOO_LONG") fail("The password is too long (100 characters at most)");
    if (e.error === "PASSWORD_HAS_SURROUNDING_WHITESPACE") fail("The password cannot start or end with a space");
    if (e.error === "PASSWORD_TOO_COMMON") fail("That password is too common. Pick a less guessable one");
    fail("That password cannot be used");
  }
}

// Creates one login: a user, its username and its password.
export async function createLogin(
  ctx: MutationCtx,
  username: string,
  password: string,
  minimumLength: number,
): Promise<Id<"users">> {
  const taken = await ctx.runQuery(components.authUsername.public.getUserIdByUsername, { username });
  if (taken !== null) fail("a login with that name already exists");
  const userId = await ctx.db.insert("users", { username });
  await ctx.runMutation(components.auth.public.markUserIdCreated, { userId });
  const name = await ctx.runMutation(components.authUsername.public.setUsername, { userId, username });
  if (!name.success) fail(`invalid name (${name.userError.error})`);
  await setPassword(ctx, userId, password, minimumLength);
  return userId;
}

// ---------- The admin login comes from environment variables on Convex ----------
// ADMIN_USERNAME (optional, default "admin") and ADMIN_PASSWORD (at least 8 characters).
// Set them in the Convex dashboard (Settings > Environment Variables) or with `npx convex env set`.
// The login screen calls this just before signing in with the admin name, so a changed
// variable takes effect at the next admin login. Nothing is changed when they are the same as last time.
export const prepareLogin = mutation({
  args: { username: v.string() },
  handler: async (ctx, args) => {
    const username = adminUsername();
    const password = process.env.ADMIN_PASSWORD;
    if (slug(args.username) !== username) return null;
    if (!password) fail("The admin login is not set up: add ADMIN_PASSWORD in the Convex environment variables.");
    await ensureGame(ctx);

    const key = await fingerprint(`${username}
${password}`);
    const adminRow = await ctx.db.query("admins").first();
    const user = adminRow === null ? null : await ctx.db.get("users", adminRow.userId);

    if (user === null) {
      const userId = await createLogin(ctx, username, password, 8);
      await ctx.db.insert("admins", { userId });
      await ctx.db.patch("users", userId, { adminKey: key });
      return null;
    }
    if (user.adminKey === key) return null; // unchanged

    // The name or password changed: update the login and sign the admin out everywhere else.
    const renamed = await ctx.runMutation(components.authUsername.public.setUsername, { userId: user._id, username });
    if (!renamed.success) fail(`ADMIN_USERNAME "${username}" is already used by a team. Pick another name.`);
    await setPassword(ctx, user._id, password, 8);
    const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId: user._id });
    if (sessions.length > 0) {
      await ctx.runMutation(components.auth.public.revokeSessions, { sessionIds: sessions.map((s) => s.sessionId) });
    }
    await ctx.db.patch("users", user._id, { username, adminKey: key });
    return null;
  },
});

async function fingerprint(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
