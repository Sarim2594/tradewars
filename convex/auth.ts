import { setupConvexAuth } from "@convex-dev/auth/server";
import { setupUsernamePassword } from "@convex-dev/auth/methods/username-password/server";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";

// Teams log in with their team name (reduced to lowercase letters and digits) and a password.
// Only `npm run create-teams` creates logins, so sign-up is deliberately not exported.
const auth = setupConvexAuth({
  component: components.auth,
  sessionMaxLifetimeSeconds: 7 * 24 * 60 * 60, // stay logged in for the whole event
});
export const { signOut, refreshSession, isAuthenticated } = auth;

export const { signInWithUsernamePassword } = setupUsernamePassword(auth, {
  component: components.authPassword,
  usernameComponent: components.authUsername,
}).attachUserCallbacks({ createUser: internal.auth.createUser });

// Required by Convex Auth for self sign-up, which this app does not offer.
export const createUser = internalMutation({
  args: { method: v.object({ name: v.string(), profile: v.any() }) },
  returns: v.id("users"),
  handler: async () => {
    throw new ConvexError("Sign-up is disabled. Ask the organisers for a login.");
  },
});
