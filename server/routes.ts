import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import multer from "multer";
import {
  fictionalizeRequestSchema,
  rewriteRequestSchema,
  chatRequestSchema,
} from "@shared/schema";
import { fictionalizeStream, rewriteOutputStream, chatStream, defictionalizeStream } from "./ai-services";
import { runCoherenceJob } from "./coherence-engine";
import { coherenceRunRequestSchema } from "@shared/schema";
import { generateBook } from "./book-generator";
import {
  startBookSchema,
  createProjectSchema,
  updateProjectSchema,
  createChatSessionSchema,
  updateChatSessionSchema,
  projectChatRequestSchema,
} from "@shared/schema";
import {
  loadTieredMemory,
  buildSystemPrompt,
  buildChatPrompt,
  computeStaleness,
  updateTractatusTreeStream,
  compactTreeString,
} from "./tractatus";
import { callAIStream } from "./ai-services";
import {
  extractPdfText,
  extractWordText,
  extractTxtText,
  generateWordDocument,
  generatePdfDocument,
  generateTxtDocument,
} from "./file-processor";
import { storage } from "./storage";
import { isAuthenticated } from "./auth";
import {
  runDiagnosticsStream,
  runSyntheticUserStream,
  runQualityControlStream,
} from "./diagnostics";

const upload = multer({ storage: multer.memoryStorage() });

// Multi-user mode: each Google account owns its own data. The logged-in user's
// id comes from the authenticated session (req.user), populated by Passport in
// setupAuth(). Every data/AI route below is gated by isAuthenticated.
const uid = (req: any): string => req.user.id;

// Ownership guards — fetch a resource and confirm the logged-in user owns it.
// On missing/not-owned they send the response and return null, so callers just
// `if (!owned) return;`.
async function requireOwnBook(req: any, res: any) {
  const project = await storage.getBookProject(req.params.id);
  if (!project) { res.status(404).json({ error: "Not found" }); return null; }
  if (project.userId !== uid(req)) { res.status(403).json({ error: "Not authorized" }); return null; }
  return project;
}
async function requireOwnProject(req: any, res: any) {
  const project = await storage.getChatProject(req.params.id);
  if (!project) { res.status(404).json({ error: "Not found" }); return null; }
  if (project.userId !== uid(req)) { res.status(403).json({ error: "Not authorized" }); return null; }
  return project;
}
async function requireOwnSession(req: any, res: any) {
  const session = await storage.getChatSession(req.params.id);
  if (!session) { res.status(404).json({ error: "Not found" }); return null; }
  const project = await storage.getChatProject(session.projectId);
  if (!project || project.userId !== uid(req)) { res.status(403).json({ error: "Not authorized" }); return null; }
  return { session, project };
}

export async function registerRoutes(app: Express): Promise<Server> {

  // Auth capability flag — lets the frontend hide/disable the Google login
  // button when OAuth credentials are not configured (auth.ts disables the
  // /api/auth/google routes in that case). Kept outside auth.ts on purpose:
  // the canonical auth file must not be modified.
  app.get("/api/auth/config", (_req, res) => {
    const googleEnabled = !!(
      (process.env.GOOGLE_LOGIN_CLIENT_ID || process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.GOOGLE_CLIENT_ID) &&
      (process.env.GOOGLE_LOGIN_CLIENT_SECRET || process.env.GOOGLE_OAUTH_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET)
    );
    res.json({ googleEnabled });
  });

  const publicUser = (user: any) => ({
    id: user.id,
    username: user.username,
    email: user.email,
    openaiCredits: user.openaiCredits,
    anthropicCredits: user.anthropicCredits,
    perplexityCredits: user.perplexityCredits,
    deepseekCredits: user.deepseekCredits,
  });

  // Current user — requires a Google login; returns the authenticated user.
  app.get("/api/user", isAuthenticated, async (req, res) => {
    try {
      const user = await storage.getUserById(uid(req));
      if (!user) return res.status(404).json({ error: "User not found" });
      res.json({ user: publicUser(user) });
    } catch (error) {
      console.error("Get user error:", error);
      res.status(500).json({ error: "Failed to get user" });
    }
  });


  // Fiction-to-nonfiction endpoint (defictionalize)
  app.post("/api/defictionalize", isAuthenticated, async (req, res) => {
    try {
      const { inputText, instructions, styleSample, model } = req.body;

      if (!inputText || !model) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Content-Encoding', 'none');
      res.flushHeaders();

      for await (const chunk of defictionalizeStream(
        model,
        inputText,
        instructions,
        styleSample
      )) {
        res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
        if (typeof res.flush === 'function') res.flush();
        if (res.socket) res.socket.write('');
      }

      res.write('data: [DONE]\n\n');
      res.end();
    } catch (error: any) {
      console.error("Defictionalize error:", error);
      const message = error?.message || "Failed to defictionalize text";
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      } else if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    }
  });

  // ==========================================================================
  // BOOK GENERATION (NeuroText-style coherent long-form generation)
  // ==========================================================================

  // Track in-flight book generations for cancel support
  const activeBookGenerations = new Map<string, AbortController>();

  // Start (and stream) a new book generation
  app.post("/api/book/generate", isAuthenticated, async (req, res) => {
    let projectId: string | null = null;
    try {
      const data = startBookSchema.parse(req.body);

      // Create project record
      const project = await storage.createBookProject({
        userId: uid(req),
        premise: data.premise,
        instructions: data.instructions,
        styleSample: data.styleSample,
        model: data.model,
        targetWords: data.targetWords,
        status: "pending",
      });
      projectId = project.id;

      // Set up SSE
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.setHeader("Content-Encoding", "none");
      res.flushHeaders();

      const send = (obj: any) => {
        res.write(`data: ${JSON.stringify(obj)}\n\n`);
        if (typeof res.flush === "function") res.flush();
      };

      send({ type: "project", projectId: project.id });

      // Abort handling
      const ctrl = new AbortController();
      activeBookGenerations.set(project.id, ctrl);
      req.on("close", () => {
        if (!res.writableEnded) ctrl.abort();
      });

      for await (const ev of generateBook({
        projectId: project.id,
        premise: data.premise,
        instructions: data.instructions,
        styleSample: data.styleSample,
        model: data.model,
        targetWords: data.targetWords,
        abortSignal: ctrl.signal,
      })) {
        send(ev);
      }

      activeBookGenerations.delete(project.id);
      res.write("data: [DONE]\n\n");
      res.end();
    } catch (error: any) {
      console.error("Book generate error:", error);
      if (projectId) activeBookGenerations.delete(projectId);
      if (!res.headersSent) {
        res.status(500).json({ error: error.message || "Failed to generate book" });
      } else {
        try {
          res.write(`data: ${JSON.stringify({ type: "error", message: error.message })}\n\n`);
          res.end();
        } catch {}
      }
    }
  });

  // List all books
  app.get("/api/books", isAuthenticated, async (req, res) => {
    try {
      const books = await storage.listBookProjects(uid(req));
      // Strip large fields for the list view
      res.json({
        books: books.map((b) => ({
          id: b.id,
          title: b.title,
          status: b.status,
          totalWords: b.totalWords,
          targetWords: b.targetWords,
          createdAt: b.createdAt,
          updatedAt: b.updatedAt,
        })),
      });
    } catch (error) {
      console.error("List books error:", error);
      res.status(500).json({ error: "Failed to list books" });
    }
  });

  // Get a single book project (full text + outline + bible)
  app.get("/api/book/:id", isAuthenticated, async (req, res) => {
    try {
      const project = await requireOwnBook(req, res);
      if (!project) return;
      res.json({ project });
    } catch (error) {
      console.error("Get book error:", error);
      res.status(500).json({ error: "Failed to get book" });
    }
  });

  // Cancel an in-flight generation
  app.post("/api/book/:id/cancel", isAuthenticated, async (req, res) => {
    const owned = await requireOwnBook(req, res);
    if (!owned) return;
    const ctrl = activeBookGenerations.get(req.params.id);
    if (ctrl) {
      ctrl.abort();
      activeBookGenerations.delete(req.params.id);
    }
    res.json({ ok: true });
  });

  // Delete a book
  app.delete("/api/book/:id", isAuthenticated, async (req, res) => {
    try {
      const owned = await requireOwnBook(req, res);
      if (!owned) return;
      const ctrl = activeBookGenerations.get(req.params.id);
      if (ctrl) ctrl.abort();
      activeBookGenerations.delete(req.params.id);
      await storage.deleteBookProject(req.params.id);
      res.json({ ok: true });
    } catch (error) {
      console.error("Delete book error:", error);
      res.status(500).json({ error: "Failed to delete book" });
    }
  });

  // ==========================================================================
  // PROJECTS + TRACTATUS TREE LONG-TERM MEMORY (ported from LLM Plus)
  // ==========================================================================

  // ---- DIAGNOSTICS: streamed system checks (no auth in beta mode) ----
  // Three independent diagnostic suites:
  //   /api/diagnostics/run        — normal full system check
  //   /api/diagnostics/synthetic  — synthetic user driving real product flows
  //   /api/diagnostics/quality    — OpenAI quality-control + GPTZero detection
  const streamDiagnostic = (
    runner: (userId: string) => AsyncGenerator<import("./diagnostics").CheckEvent>,
  ) =>
    async (req: any, res: any) => {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.setHeader("Content-Encoding", "none");
      res.flushHeaders?.();

      let aborted = false;
      req.on("close", () => {
        aborted = true;
      });

      const send = (obj: any) => {
        if (aborted) return;
        try {
          res.write(`data: ${JSON.stringify(obj)}\n\n`);
          if (typeof res.flush === "function") res.flush();
        } catch {
          aborted = true;
        }
      };

      try {
        for await (const ev of runner(uid(req))) {
          if (aborted) break;
          send(ev);
        }
      } catch (e: any) {
        send({ type: "summary", failed: 1, passed: 0, warned: 0, total: 0, error: e?.message });
      }
      if (!aborted) {
        res.write("data: [DONE]\n\n");
        res.end();
      }
    };

  app.post("/api/diagnostics/run", isAuthenticated, streamDiagnostic(runDiagnosticsStream));
  app.post("/api/diagnostics/synthetic", isAuthenticated, streamDiagnostic(runSyntheticUserStream));
  app.post("/api/diagnostics/quality", isAuthenticated, streamDiagnostic(runQualityControlStream));

  // List user's projects (Tier 1 only — summaries are hidden)
  app.get("/api/projects", isAuthenticated, async (req, res) => {
    try {
      const projects = await storage.listChatProjects(uid(req));
      res.json({
        projects: projects.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          nodeCount: Object.keys((p.tractatusTree || {}) as Record<string, string>).length,
          compressionCount: p.compressionCount,
          lastTreeUpdate: p.lastTreeUpdate,
          createdAt: p.createdAt,
        })),
      });
    } catch (e) {
      console.error("List projects error:", e);
      res.status(500).json({ error: "Failed to list projects" });
    }
  });

  // Create a project
  app.post("/api/projects", isAuthenticated, async (req, res) => {
    try {
      const data = createProjectSchema.parse(req.body);
      const project = await storage.createChatProject({
        userId: uid(req),
        name: data.name,
        description: data.description,
      });
      res.json({ project });
    } catch (e: any) {
      console.error("Create project error:", e);
      res.status(400).json({ error: e.message || "Failed to create project" });
    }
  });

  // Get one project (full tree included)
  app.get("/api/projects/:id", isAuthenticated, async (req, res) => {
    try {
      const project = await requireOwnProject(req, res);
      if (!project) return;
      const staleness = computeStaleness(project);
      res.json({ project, staleness });
    } catch (e) {
      console.error("Get project error:", e);
      res.status(500).json({ error: "Failed to get project" });
    }
  });

  // Rename / update project
  app.patch("/api/projects/:id", isAuthenticated, async (req, res) => {
    try {
      const owned = await requireOwnProject(req, res);
      if (!owned) return;
      const data = updateProjectSchema.parse(req.body);
      const project = await storage.updateChatProject(req.params.id, data);
      res.json({ project });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "Failed to update project" });
    }
  });

  // Delete project (cascades to sessions, archives, child summaries)
  app.delete("/api/projects/:id", isAuthenticated, async (req, res) => {
    try {
      const owned = await requireOwnProject(req, res);
      if (!owned) return;
      await storage.deleteChatProject(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      console.error("Delete project error:", e);
      res.status(500).json({ error: "Failed to delete project" });
    }
  });

  // Memory hierarchy: all tiers + archive count
  app.get("/api/projects/:id/memory-hierarchy", isAuthenticated, async (req, res) => {
    try {
      const owned = await requireOwnProject(req, res);
      if (!owned) return;
      const tiers = await loadTieredMemory(req.params.id);
      const archives = await storage.listTractatusArchives(req.params.id);
      res.json({
        tiers,
        archives: archives.map((a) => ({
          id: a.id,
          tier: a.tier,
          nodeCount: a.nodeCount,
          createdAt: a.createdAt,
        })),
      });
    } catch (e) {
      console.error("Memory hierarchy error:", e);
      res.status(500).json({ error: "Failed to load memory hierarchy" });
    }
  });

  // ===== Sessions =====

  app.get("/api/projects/:id/sessions", isAuthenticated, async (req, res) => {
    try {
      const owned = await requireOwnProject(req, res);
      if (!owned) return;
      const sessions = await storage.listChatSessions(req.params.id);
      res.json({
        sessions: sessions.map((s) => ({
          id: s.id,
          title: s.title,
          messageCount: (s.transcript || []).length,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        })),
      });
    } catch (e) {
      console.error("List sessions error:", e);
      res.status(500).json({ error: "Failed to list sessions" });
    }
  });

  app.post("/api/projects/:id/sessions", isAuthenticated, async (req, res) => {
    try {
      const project = await requireOwnProject(req, res);
      if (!project) return;
      const data = createChatSessionSchema.parse(req.body);
      const session = await storage.createChatSession({
        projectId: req.params.id,
        title: data.title || "Untitled chat",
      });
      res.json({ session });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "Failed to create session" });
    }
  });

  app.get("/api/sessions/:id", isAuthenticated, async (req, res) => {
    try {
      const owned = await requireOwnSession(req, res);
      if (!owned) return;
      res.json({ session: owned.session });
    } catch (e) {
      res.status(500).json({ error: "Failed to get session" });
    }
  });

  app.patch("/api/sessions/:id", isAuthenticated, async (req, res) => {
    try {
      const owned = await requireOwnSession(req, res);
      if (!owned) return;
      const data = updateChatSessionSchema.parse(req.body);
      const session = await storage.updateChatSessionTitle(req.params.id, data.title);
      res.json({ session });
    } catch (e: any) {
      res.status(400).json({ error: e.message || "Failed to update session" });
    }
  });

  app.delete("/api/sessions/:id", isAuthenticated, async (req, res) => {
    try {
      const owned = await requireOwnSession(req, res);
      if (!owned) return;
      await storage.deleteChatSession(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to delete session" });
    }
  });

  // Main project chat endpoint — SSE streams response,
  // injects tractatus tree + cross-session context as system prompt,
  // persists user message + full assistant response into the session transcript.
  app.post("/api/sessions/:id/chat", isAuthenticated, async (req, res) => {
    try {
      const owned = await requireOwnSession(req, res);
      if (!owned) return;
      const { session, project } = owned;
      const data = projectChatRequestSchema.parse(req.body);

      // Build context
      const tiers = await loadTieredMemory(project.id);
      const crossContext = await storage.getCrossSessionContext(project.id, session.id);
      const staleness = computeStaleness(project);

      const systemPrompt = buildSystemPrompt(tiers, {
        crossSessionContext: crossContext,
        stalenessWarning: staleness.warning,
        projectName: project.name,
        projectDescription: project.description || undefined,
      });

      const fullPrompt = buildChatPrompt(systemPrompt, session.transcript || [], data.message);

      // SSE setup
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.setHeader("Content-Encoding", "none");
      res.flushHeaders();

      const send = (obj: any) => {
        res.write(`data: ${JSON.stringify(obj)}\n\n`);
        if (typeof res.flush === "function") res.flush();
      };

      // Persist the user message immediately so it survives a disconnect
      const userTs = Date.now();
      await storage.appendToTranscript(session.id, [
        { role: "user", content: data.message, ts: userTs },
      ]);

      send({ type: "status", message: "Streaming response...", contextSize: fullPrompt.length });

      // If the client disconnects, mark aborted so we stop streaming work
      // but still persist whatever we generated so far.
      let aborted = false;
      req.on("close", () => {
        aborted = true;
      });

      let assistantText = "";
      let streamFailed: string | null = null;
      try {
        for await (const chunk of callAIStream(data.model, fullPrompt)) {
          assistantText += chunk;
          if (!aborted) {
            try {
              send({ type: "chunk", text: chunk });
            } catch {
              // Write failed — client probably gone; treat as abort.
              aborted = true;
            }
          }
          if (aborted) break;
        }
      } catch (e: any) {
        streamFailed = e.message || String(e);
      }

      // Always persist whatever the model produced, even on partial output.
      const assistantTs = Date.now();
      if (assistantText.length > 0) {
        await storage.appendToTranscript(session.id, [
          { role: "assistant", content: assistantText, ts: assistantTs },
        ]);
      }

      if (aborted) {
        return; // client gone — nothing more to send
      }
      if (streamFailed) {
        send({ type: "error", message: streamFailed });
        res.end();
        return;
      }

      // Auto-title the session if it's still the default and we have content
      if (
        (session.title === "Untitled chat" || !session.title) &&
        (session.transcript || []).length === 0
      ) {
        const firstWords = data.message.trim().slice(0, 60);
        await storage.updateChatSessionTitle(session.id, firstWords || "Untitled chat");
      }

      send({
        type: "complete",
        userTs,
        assistantTs,
        assistantContent: assistantText,
      });
      res.write("data: [DONE]\n\n");
      res.end();
    } catch (e: any) {
      console.error("Project chat error:", e);
      if (!res.headersSent) {
        res.status(500).json({ error: e.message || "Chat failed" });
      } else {
        try {
          res.write(`data: ${JSON.stringify({ type: "error", message: e.message })}\n\n`);
          res.end();
        } catch {}
      }
    }
  });

  // Tractatus update — derive new nodes from the most recent exchange and merge them.
  // Triggered by the client AFTER the chat response completes; runs in background.
  app.post("/api/sessions/:id/tractatus-update", isAuthenticated, async (req, res) => {
    try {
      const { model } = req.body;
      const owned = await requireOwnSession(req, res);
      if (!owned) return;
      const session = owned.session;
      const transcript = session.transcript || [];
      if (transcript.length < 2) {
        return res.status(400).json({ error: "Need at least one exchange to update tree" });
      }
      // Find the last user → assistant pair
      let userMsg = "";
      let assistantMsg = "";
      for (let i = transcript.length - 1; i >= 0; i--) {
        if (transcript[i].role === "assistant" && !assistantMsg) {
          assistantMsg = transcript[i].content;
        } else if (transcript[i].role === "user" && assistantMsg && !userMsg) {
          userMsg = transcript[i].content;
          break;
        }
      }
      if (!userMsg || !assistantMsg) {
        return res.status(400).json({ error: "Could not find a complete exchange" });
      }

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.setHeader("Content-Encoding", "none");
      res.flushHeaders();

      const send = (obj: any) => {
        res.write(`data: ${JSON.stringify(obj)}\n\n`);
        if (typeof res.flush === "function") res.flush();
      };

      for await (const ev of updateTractatusTreeStream(
        model || "zhi2",
        session.projectId,
        userMsg,
        assistantMsg,
      )) {
        send(ev);
      }
      res.write("data: [DONE]\n\n");
      res.end();
    } catch (e: any) {
      console.error("Tractatus update error:", e);
      if (!res.headersSent) {
        res.status(500).json({ error: e.message || "Tractatus update failed" });
      } else {
        try {
          res.write(`data: ${JSON.stringify({ type: "error", message: e.message })}\n\n`);
          res.end();
        } catch {}
      }
    }
  });

  // File upload endpoint
  app.post("/api/upload", isAuthenticated, upload.single("file"), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }

      const { originalname, buffer, mimetype } = req.file;
      let text = "";

      if (mimetype === "text/plain" || originalname.endsWith(".txt")) {
        text = extractTxtText(buffer);
      } else if (mimetype === "application/pdf" || originalname.endsWith(".pdf")) {
        text = await extractPdfText(buffer);
      } else if (
        mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
        mimetype === "application/msword" ||
        originalname.endsWith(".docx") ||
        originalname.endsWith(".doc")
      ) {
        text = await extractWordText(buffer);
      } else {
        return res.status(400).json({ error: "Unsupported file type" });
      }

      res.json({ text, filename: originalname });
    } catch (error) {
      console.error("File upload error:", error);
      res.status(500).json({ error: "Failed to process file" });
    }
  });

  // Fictionalize endpoint with streaming and credit tracking
  // ============================================================================
  // CROSS-CHUNK COHERENCE (CC) — long-document 3-pass pipeline
  // ============================================================================
  app.post("/api/coherence/run", isAuthenticated, async (req, res) => {
    try {
      const data = coherenceRunRequestSchema.parse(req.body);

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.setHeader("Content-Encoding", "none");
      res.flushHeaders();

      const send = (event: any) => {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
        if (typeof (res as any).flush === "function") (res as any).flush();
        if (res.socket) res.socket.write("");
      };

      let clientClosed = false;
      req.on("close", () => { clientClosed = true; });

      for await (const evt of runCoherenceJob({
        userId: uid(req),
        mode: data.mode,
        model: data.model,
        inputText: data.inputText,
        instructions: data.instructions,
        styleSample: data.styleSample,
      })) {
        if (clientClosed) break;
        send(evt);
      }

      if (!clientClosed) {
        res.write("data: [DONE]\n\n");
        res.end();
      }
    } catch (error: any) {
      console.error("Coherence run error:", error);
      if (!res.headersSent) {
        res.status(500).json({ error: error?.message || "Coherence run failed" });
      } else {
        try {
          res.write(`data: ${JSON.stringify({ type: "error", message: error?.message || "unknown" })}\n\n`);
          res.end();
        } catch {}
      }
    }
  });

  app.get("/api/coherence/jobs/:id", isAuthenticated, async (req, res) => {
    try {
      const { coherenceJobs, coherenceChunks } = await import("@shared/schema");
      const { eq, asc } = await import("drizzle-orm");
      const { db } = await import("./db");
      const [job] = await db.select().from(coherenceJobs).where(eq(coherenceJobs.id, req.params.id));
      if (!job) return res.status(404).json({ error: "Job not found" });
      // Ownership check — even in single-user mode, refuse to leak jobs from other user rows
      if (job.userId !== uid(req)) return res.status(403).json({ error: "Not authorized" });
      const chunks = await db
        .select()
        .from(coherenceChunks)
        .where(eq(coherenceChunks.jobId, job.id))
        .orderBy(asc(coherenceChunks.chunkIndex));
      res.json({ job, chunks });
    } catch (error: any) {
      console.error("Coherence job fetch error:", error);
      res.status(500).json({ error: error?.message || "Failed to fetch job" });
    }
  });

  app.post("/api/fictionalize", isAuthenticated, async (req, res) => {
    try {
      const data = fictionalizeRequestSchema.parse(req.body);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Content-Encoding', 'none');
      res.flushHeaders();

      for await (const chunk of fictionalizeStream(
        data.model,
        data.inputText,
        data.instructions,
        data.styleSample
      )) {
        res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
        if (typeof res.flush === 'function') res.flush();
        if (res.socket) res.socket.write('');
      }

      res.write('data: [DONE]\n\n');
      res.end();
    } catch (error: any) {
      console.error("Fictionalize error:", error);
      const message = error?.message || "Failed to fictionalize text";
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      } else if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    }
  });

  // Rewrite endpoint with streaming and credit tracking
  app.post("/api/rewrite", isAuthenticated, async (req, res) => {
    try {
      const data = rewriteRequestSchema.parse(req.body);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Content-Encoding', 'none');
      res.flushHeaders();

      for await (const chunk of rewriteOutputStream(
        data.model,
        data.currentOutput,
        data.instructions
      )) {
        res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
        if (typeof res.flush === 'function') res.flush();
        if (res.socket) res.socket.write('');
      }

      res.write('data: [DONE]\n\n');
      res.end();
    } catch (error: any) {
      console.error("Rewrite error:", error);
      const message = error?.message || "Failed to rewrite output";
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      } else if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    }
  });

  // Chat endpoint with streaming
  app.post("/api/chat", isAuthenticated, async (req, res) => {
    try {
      const data = chatRequestSchema.parse(req.body);
      
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no'); // Disable proxy buffering (Replit/nginx)
      res.setHeader('Content-Encoding', 'none'); // Prevent compression
      res.flushHeaders();

      const messageId = crypto.randomUUID();
      const timestamp = Date.now();

      res.write(`data: ${JSON.stringify({ id: messageId, timestamp })}\n\n`);
      if (typeof res.flush === 'function') res.flush();

      for await (const chunk of chatStream(data.model, data.message, data.history)) {
        res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
        // Force immediate socket flush to prevent buffering
        if (typeof res.flush === 'function') res.flush();
        // @ts-ignore - direct socket write
        if (res.socket) res.socket.write('');
      }

      res.write('data: [DONE]\n\n');
      res.end();
    } catch (error: any) {
      console.error("Chat error:", error);
      const message = error?.message || "Failed to process chat message";
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      } else if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    }
  });

  // Download endpoint
  app.post("/api/download", isAuthenticated, async (req, res) => {
    try {
      const { text, format } = req.body;

      if (!text || !format) {
        return res.status(400).json({ error: "Text and format required" });
      }

      let buffer: Buffer;
      let contentType: string;
      let filename: string;

      switch (format) {
        case "txt":
          buffer = generateTxtDocument(text);
          contentType = "text/plain";
          filename = "fiction.txt";
          break;
        case "pdf":
          buffer = generatePdfDocument(text);
          contentType = "application/pdf";
          filename = "fiction.pdf";
          break;
        case "docx":
          buffer = await generateWordDocument(text);
          contentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
          filename = "fiction.docx";
          break;
        default:
          return res.status(400).json({ error: "Invalid format" });
      }

      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (error) {
      console.error("Download error:", error);
      res.status(500).json({ error: "Failed to generate download" });
    }
  });

  const httpServer = createServer(app);

  return httpServer;
}
