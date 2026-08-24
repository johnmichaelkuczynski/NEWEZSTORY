import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import type { Express, RequestHandler } from "express";
import pg from "pg";
import { randomUUID } from "crypto";
import { storage } from "./storage";

declare global {
  namespace Express {
    interface User {
      id: string;
      username: string;
      googleId?: string | null;
      email?: string | null;
      displayName?: string | null;
    }
  }
}

const OPEN_ACCESS_EMAIL = "johnmichaelkuczynski@gmail.com";
const VISITOR_COOKIE = "zhi_visitor_id";
const VISITOR_COOKIE_MAX_AGE = 365 * 24 * 60 * 60 * 1000;

function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const [key, ...valueParts] = part.trim().split("=");
    if (key === name) {
      try {
        return decodeURIComponent(valueParts.join("="));
      } catch {
        return valueParts.join("=");
      }
    }
  }
  return undefined;
}

/**
 * Sets up anonymous open access.
 *
 * The app's database schema still associates books, projects, chat sessions,
 * coherence jobs, and diagnostics with a user id. To preserve all of that
 * functionality without requiring login, every request receives the same
 * internal open-access user context. There is no authentication challenge,
 * OAuth flow, account gate, or restricted route.
 */
export async function setupAuth(app: Express) {
  app.set("trust proxy", 1);

  const PgSession = connectPgSimple(session);
  const pool = new pg.Pool({
    connectionString: process.env.NEON_DATABASE_URL || process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });

  pool.on("error", (err) => {
    console.error("Session pool error:", err);
  });

  try {
    await pool.query(
      `CREATE TABLE IF NOT EXISTS "user_sessions" (
         "sid" varchar NOT NULL COLLATE "default",
         "sess" json NOT NULL,
         "expire" timestamp(6) NOT NULL,
         CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("sid")
       );
       CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "user_sessions" ("expire");
       ALTER TABLE "visits" ADD COLUMN IF NOT EXISTS "visitor_id" varchar;
       UPDATE "visits" SET "visitor_id" = "id" WHERE "visitor_id" IS NULL;
       CREATE INDEX IF NOT EXISTS "visits_visitor_id_idx" ON "visits" ("visitor_id");`,
    );
  } catch (err) {
    console.error("Failed to ensure user_sessions table:", err);
    if (process.env.NODE_ENV === "production") throw err;
  }

  const isProduction = process.env.NODE_ENV === "production";
  if (isProduction && !process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET environment variable is required in production");
  }

  app.use(
    session({
      store: new PgSession({
        pool,
        tableName: "user_sessions",
        createTableIfMissing: false,
        errorLog: console.error.bind(console, "Session store error:"),
      }),
      secret: process.env.SESSION_SECRET || "text-intelligence-studio-open-access",
      resave: false,
      saveUninitialized: false,
      cookie: {
        secure: isProduction || !!process.env.REPLIT_DEV_DOMAIN,
        httpOnly: true,
        sameSite: "lax",
        maxAge: 30 * 24 * 60 * 60 * 1000,
      },
    }),
  );

  let openUser = await storage.getUserByEmail(OPEN_ACCESS_EMAIL);
  if (!openUser) {
    openUser = await storage.getUserByUsername("open-access");
  }
  if (!openUser) {
    openUser = await storage.createUser({
      username: "open-access",
      password: null,
      email: OPEN_ACCESS_EMAIL,
      displayName: "Open Access",
    });
  }

  app.use(async (req, res, next) => {
    const openRequest = req as any;
    openRequest.user = openUser;
    openRequest.isAuthenticated = () => true;

    const openSession = req.session as typeof req.session & {
      anonymousVisitRecorded?: boolean;
    };
    const isPageNavigation =
      req.method === "GET" &&
      req.headers.accept?.includes("text/html") === true &&
      !req.path.startsWith("/api/") &&
      !req.path.includes(".");

    if (isPageNavigation && !openSession.anonymousVisitRecorded) {
      const existingVisitorId = readCookie(req.headers.cookie, VISITOR_COOKIE);
      const visitorId = existingVisitorId || randomUUID();
      if (!existingVisitorId) {
        res.cookie(VISITOR_COOKIE, visitorId, {
          secure: isProduction || !!process.env.REPLIT_DEV_DOMAIN,
          httpOnly: true,
          sameSite: "lax",
          maxAge: VISITOR_COOKIE_MAX_AGE,
          path: "/",
        });
      }

      try {
        await storage.recordVisit(openUser.id, null, visitorId);
        openSession.anonymousVisitRecorded = true;
      } catch (error) {
        console.error("Failed to record anonymous visit:", error);
      }
    }

    next();
  });

  // Compatibility endpoints for existing data consumers. They expose the
  // internal open-access context and never challenge the caller to log in.
  app.get("/api/auth/user", (req, res) => {
    const user = (req as any).user as Express.User;
    res.json({
      authenticated: true,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        displayName: user.displayName,
        isAdmin: true,
      },
    });
  });

  app.get("/api/auth/me", (req, res) => {
    const user = (req as any).user as Express.User;
    res.json({
      id: user.id,
      username: user.username,
      email: user.email,
      displayName: user.displayName,
    });
  });

  app.get("/api/visitors/count", async (_req, res) => {
    try {
      const count = await storage.getUniqueVisitorCount();
      res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      res.json({ count });
    } catch (error) {
      console.error("Public visitor count error:", error);
      res.status(500).json({ error: "Failed to load visitor count" });
    }
  });

  app.get("/api/admin/visits", async (_req, res) => {
    try {
      const now = Date.now();
      const dayAgo = new Date(now - 24 * 60 * 60 * 1000);
      const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
      const monthAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);
      const yearAgo = new Date(now - 365 * 24 * 60 * 60 * 1000);

      const [visitList, allTimestamps] = await Promise.all([
        storage.getVisits(500),
        storage.getVisitTimestampsSince(null),
      ]);

      const times = allTimestamps.map((t) => new Date(t).getTime());
      const stats = {
        allTime: times.length,
        last24Hours: times.filter((t) => t >= dayAgo.getTime()).length,
        lastWeek: times.filter((t) => t >= weekAgo.getTime()).length,
        lastMonth: times.filter((t) => t >= monthAgo.getTime()).length,
        lastYear: times.filter((t) => t >= yearAgo.getTime()).length,
      };

      const buildSeries = (
        start: number,
        bucketMs: number,
        buckets: number,
        labelFn: (date: Date) => string,
      ) => {
        const counts = new Array(buckets).fill(0);
        for (const timestamp of times) {
          if (timestamp >= start) {
            const index = Math.min(
              Math.floor((timestamp - start) / bucketMs),
              buckets - 1,
            );
            counts[index]++;
          }
        }
        return counts.map((count, index) => ({
          label: labelFn(new Date(start + index * bucketMs)),
          count,
        }));
      };

      const HOUR = 60 * 60 * 1000;
      const DAY = 24 * HOUR;
      const series = {
        last24Hours: buildSeries(now - 24 * HOUR, HOUR, 24, (date) =>
          date.toLocaleTimeString("en-US", { hour: "numeric", hour12: true })),
        lastWeek: buildSeries(now - 7 * DAY, DAY, 7, (date) =>
          date.toLocaleDateString("en-US", { weekday: "short", day: "numeric" })),
        lastMonth: buildSeries(now - 30 * DAY, DAY, 30, (date) =>
          date.toLocaleDateString("en-US", { month: "short", day: "numeric" })),
        lastYear: buildSeries(now - 365 * DAY, (365 / 12) * DAY, 12, (date) =>
          date.toLocaleDateString("en-US", { month: "short", year: "2-digit" })),
        allTime: (() => {
          const earliest = times.length ? Math.min(...times) : now;
          const span = Math.max(now - earliest, DAY);
          const buckets = Math.min(24, Math.max(6, Math.ceil(span / (30 * DAY))));
          return buildSeries(earliest, span / buckets, buckets, (date) =>
            date.toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "2-digit",
            }));
        })(),
      };

      res.json({
        stats,
        series,
        visits: visitList.map((visit) => ({
          id: visit.id,
          email: visit.email,
          visitedAt: visit.visitedAt,
        })),
      });
    } catch (error) {
      console.error("Visitor analytics error:", error);
      res.status(500).json({ error: "Failed to load visitor data" });
    }
  });
}

// Existing route registrations keep these middleware references. They are
// deliberately pass-through in open-access mode.
export const isAdmin: RequestHandler = (_req, _res, next) => next();
export const isAuthenticated: RequestHandler = (_req, _res, next) => next();