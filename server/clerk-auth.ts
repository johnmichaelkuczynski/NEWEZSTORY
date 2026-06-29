import type { Express } from "express";
import { verifyToken } from "@clerk/backend";
import { storage } from "./storage";

const SINGLE_USER_USERNAME = "jmk";

async function getOwner() {
  let user = await storage.getUserByUsername(SINGLE_USER_USERNAME);
  if (!user) {
    user = await storage.createUser({
      username: SINGLE_USER_USERNAME,
      password: null,
    });
  }
  return user;
}

// Optional allow-list. If CLERK_ALLOWED_EMAILS is set (comma-separated), only
// those accounts may enter. If unset, any Clerk-authenticated account passes.
function emailAllowed(email?: string | null): boolean {
  const raw = process.env.CLERK_ALLOWED_EMAILS?.trim();
  if (!raw) return true;
  if (!email) return false;
  const list = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

export function setupClerkAuth(app: Express): void {
  const secretKey = process.env.CLERK_SECRET_KEY?.trim();

  if (!secretKey) {
    console.warn(
      "[clerk-auth] CLERK_SECRET_KEY not set — Clerk login disabled."
    );
  }

  // Bridge: the frontend signs in with Clerk (Google etc.), then posts its
  // Clerk session token here. We verify it and bind the existing express
  // session to the shared owner account so all session.userId-based routes
  // keep working unchanged.
  app.post("/api/auth/clerk", async (req, res) => {
    try {
      if (!secretKey) {
        return res.status(500).json({ error: "Clerk not configured" });
      }

      const header = req.headers.authorization || "";
      const token = header.startsWith("Bearer ") ? header.slice(7) : null;
      if (!token) {
        return res.status(401).json({ error: "Missing token" });
      }

      const payload = await verifyToken(token, { secretKey });
      if (!payload || !payload.sub) {
        return res.status(401).json({ error: "Invalid token" });
      }

      const email =
        (payload as any).email ||
        (payload as any).email_address ||
        null;
      if (!emailAllowed(email)) {
        console.warn("[clerk-auth] blocked (not in allow-list):", email);
        return res.status(403).json({ error: "Access denied" });
      }

      const owner = await getOwner();
      // Regenerate session id before binding identity (fixation defense).
      req.session.regenerate((regenErr) => {
        if (regenErr) {
          console.error("[clerk-auth] session regenerate error:", regenErr);
          return res.status(500).json({ error: "Session error" });
        }
        (req.session as any).userId = owner.id;
        req.session.save(() => res.json({ ok: true }));
      });
    } catch (e) {
      console.error("[clerk-auth] verify error:", e);
      res.status(401).json({ error: "Authentication failed" });
    }
  });

  app.get("/api/logout", (req, res) => {
    req.session.destroy(() => {
      res.clearCookie("connect.sid");
      res.redirect("/");
    });
  });

  console.log("[clerk-auth] Clerk auth bridge enabled.");
}
