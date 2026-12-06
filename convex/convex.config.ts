import { defineApp } from "convex/server";
import auth from "@convex-dev/auth/convex.config.js";
import authPassword from "@convex-dev/auth/components/password/convex.config.js";
import authUsername from "@convex-dev/auth/components/username/convex.config.js";

// Convex Auth: the core (sessions), password storage, and the username -> user mapping.
const app = defineApp();
app.use(auth);
app.use(authPassword);
app.use(authUsername);
export default app;
