import type { Express, Request } from "express";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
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

// Optional allow-list. If GOOGLE_ALLOWED_EMAILS is set (comma-separated), only
// those Google accounts may enter. If unset, any Google account passes the gate.
function emailAllowed(email?: string | null): boolean {
  const raw = process.env.GOOGLE_ALLOWED_EMAILS?.trim();
  if (!raw) return true;
  if (!email) return false;
  const list = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

export function setupGoogleAuth(app: Express): void {
  const clientID = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!clientID || !clientSecret) {
    console.warn(
      "[google-auth] GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set — Google login disabled."
    );
    return;
  }

  app.use(passport.initialize());

  passport.use(
    new GoogleStrategy(
      {
        clientID,
        clientSecret,
        // Overridden per-request below so it works across dev + deployed domains.
        callbackURL: "/api/auth/google/callback",
        proxy: true,
      },
      (_accessToken, _refreshToken, profile, done) => {
        done(null, profile);
      }
    )
  );

  const callbackURL = (req: Request) =>
    `${req.protocol}://${req.get("host")}/api/auth/google/callback`;

  // Kick off the Google OAuth flow — sends the user straight to Google.
  app.get("/api/auth/google", (req, res, next) => {
    passport.authenticate("google", {
      scope: ["profile", "email"],
      session: false,
      callbackURL: callbackURL(req),
      prompt: "select_account",
    })(req, res, next);
  });

  // Google redirects back here after the user picks an account.
  app.get("/api/auth/google/callback", (req, res, next) => {
    passport.authenticate(
      "google",
      { session: false, callbackURL: callbackURL(req) },
      async (err: any, profile: any) => {
        if (err || !profile) {
          console.error("[google-auth] callback error:", err);
          return res.redirect("/?authError=google");
        }

        const email: string | undefined = profile.emails?.[0]?.value;
        if (!emailAllowed(email)) {
          console.warn("[google-auth] blocked (not in allow-list):", email);
          return res.redirect("/?authError=denied");
        }

        try {
          const owner = await getOwner();
          // Regenerate session id before binding identity (fixation defense),
          // then bind to the shared owner account so all existing
          // session.userId-based routes keep working unchanged.
          req.session.regenerate((regenErr) => {
            if (regenErr) {
              console.error("[google-auth] session regenerate error:", regenErr);
              return res.redirect("/?authError=session");
            }
            (req.session as any).userId = owner.id;
            req.session.save(() => res.redirect("/"));
          });
        } catch (e) {
          console.error("[google-auth] owner bind error:", e);
          res.redirect("/?authError=server");
        }
      }
    )(req, res, next);
  });

  app.get("/api/logout", (req, res) => {
    req.session.destroy(() => {
      res.clearCookie("connect.sid");
      res.redirect("/");
    });
  });

  console.log("[google-auth] Google OAuth enabled.");
}
