import { storage } from "./storage";
import {
  callAIStream,
  fictionalizeStream,
  defictionalizeStream,
  rewriteOutputStream,
  chatStream,
  openAIComplete,
  type AIModel,
} from "./ai-services";
import { db } from "./db";
import { sql } from "drizzle-orm";
import { updateTractatusTreeStream } from "./tractatus";
import { isGptZeroConfigured, detectAIText } from "./gptzero";

export type CheckStatus = "running" | "pass" | "fail" | "warn";

export interface CheckEvent {
  type: "check_start" | "check_done" | "summary" | "log";
  id?: string;
  group?: string;
  label?: string;
  status?: CheckStatus;
  detail?: string;
  durationMs?: number;
  passed?: number;
  failed?: number;
  warned?: number;
  total?: number;
}

interface CheckDef {
  id: string;
  group: string;
  label: string;
  run: () => Promise<{ status: Exclude<CheckStatus, "running">; detail: string }>;
}

const REQUIRED_SECRETS = [
  "DATABASE_URL",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "DEEPSEEK_API_KEY",
  "PERPLEXITY_API_KEY",
];

const OPTIONAL_SECRETS = ["SESSION_SECRET"];

async function pingModel(model: AIModel): Promise<{ chars: number; firstChunkMs: number }> {
  const start = Date.now();
  let firstChunkMs = -1;
  let chars = 0;
  const prompt =
    "Reply with exactly the three letters: OK. No punctuation, no other characters.";
  for await (const chunk of callAIStream(model, prompt)) {
    if (firstChunkMs < 0) firstChunkMs = Date.now() - start;
    chars += chunk.length;
    if (chars > 200) break; // safety cap
  }
  return { chars, firstChunkMs };
}

function buildChecks(): CheckDef[] {
  return [
    // ---------- Group 1: Environment ----------
    {
      id: "env-required",
      group: "Environment",
      label: "Required secrets present",
      run: async () => {
        const missing = REQUIRED_SECRETS.filter((k) => !process.env[k]);
        if (missing.length === 0) {
          return {
            status: "pass",
            detail: `All ${REQUIRED_SECRETS.length} required secrets present.`,
          };
        }
        return {
          status: "fail",
          detail: `Missing: ${missing.join(", ")}`,
        };
      },
    },
    {
      id: "env-optional",
      group: "Environment",
      label: "Optional secrets present (sessions)",
      run: async () => {
        const missing = OPTIONAL_SECRETS.filter((k) => !process.env[k]);
        if (missing.length === 0)
          return { status: "pass", detail: `All ${OPTIONAL_SECRETS.length} optional secrets present.` };
        return {
          status: "warn",
          detail: `Missing (non-critical): ${missing.join(", ")}`,
        };
      },
    },

    // ---------- Group 2: Database ----------
    {
      id: "db-connect",
      group: "Database",
      label: "PostgreSQL connectivity (SELECT 1)",
      run: async () => {
        const r = await db.execute(sql`SELECT 1 as ok`);
        const ok = (r as any).rows?.[0]?.ok ?? (r as any)[0]?.ok;
        if (Number(ok) === 1) return { status: "pass", detail: "Database responded to SELECT 1." };
        return { status: "fail", detail: `Unexpected result: ${JSON.stringify(r)}` };
      },
    },
    {
      id: "db-tables",
      group: "Database",
      label: "Required tables exist",
      run: async () => {
        const required = [
          "users",
          "chat_projects",
          "chat_sessions",
          "tractatus_archives",
          "coherence_jobs",
          "coherence_chunks",
        ];
        const r: any = await db.execute(
          sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
        );
        const rows = r.rows ?? r;
        const present = new Set(rows.map((row: any) => row.table_name));
        const missing = required.filter((t) => !present.has(t));
        if (missing.length === 0)
          return { status: "pass", detail: `Found all ${required.length} required tables.` };
        return { status: "fail", detail: `Missing tables: ${missing.join(", ")}` };
      },
    },

    // ---------- Group 3: Storage CRUD ----------
    {
      id: "storage-crud",
      group: "Storage",
      label: "Project / session CRUD round-trip",
      run: async () => {
        const user = await storage.getUserByUsername("jmk");
        if (!user) return { status: "fail", detail: "Single user 'jmk' not found." };
        const proj = await storage.createChatProject({
          userId: user.id,
          name: "__diagnostic_temp__",
          description: "auto-created by diagnostic; safe to delete",
        });
        try {
          const got = await storage.getChatProject(proj.id);
          if (!got || got.id !== proj.id) throw new Error("getChatProject mismatch");

          const sess = await storage.createChatSession({
            projectId: proj.id,
            title: "diag",
          });
          await storage.appendToTranscript(sess.id, [
            { role: "user", content: "ping", ts: Date.now() },
            { role: "assistant", content: "pong", ts: Date.now() },
          ]);
          const sessGot = await storage.getChatSession(sess.id);
          const transcript = (sessGot?.transcript as any[]) || [];
          if (transcript.length !== 2)
            throw new Error(`transcript len ${transcript.length}, expected 2`);
          const sessions = await storage.listChatSessions(proj.id);
          if (!sessions.find((s) => s.id === sess.id))
            throw new Error("listChatSessions missing created session");
          return {
            status: "pass",
            detail: "Created project + session, appended transcript, read back, listed.",
          };
        } finally {
          await storage.deleteChatProject(proj.id).catch(() => {});
        }
      },
    },

    // ---------- Group 4: AI model pings ----------
    {
      id: "ai-zhi1",
      group: "AI Models",
      label: "Zhi 1 (OpenAI GPT-5) — stream ping",
      run: async () => {
        try {
          const r = await pingModel("zhi1");
          if (r.chars === 0) return { status: "fail", detail: "No output received." };
          return {
            status: "pass",
            detail: `First chunk in ${r.firstChunkMs}ms · ${r.chars} chars received.`,
          };
        } catch (e: any) {
          return { status: "fail", detail: `${e?.message || e}` };
        }
      },
    },
    {
      id: "ai-zhi2",
      group: "AI Models",
      label: "Zhi 2 (Anthropic Claude Sonnet 4) — stream ping",
      run: async () => {
        try {
          const r = await pingModel("zhi2");
          if (r.chars === 0) return { status: "fail", detail: "No output received." };
          return {
            status: "pass",
            detail: `First chunk in ${r.firstChunkMs}ms · ${r.chars} chars received.`,
          };
        } catch (e: any) {
          return { status: "fail", detail: `${e?.message || e}` };
        }
      },
    },
    {
      id: "ai-zhi3",
      group: "AI Models",
      label: "Zhi 3 (DeepSeek) — stream ping",
      run: async () => {
        try {
          const r = await pingModel("zhi3");
          if (r.chars === 0) return { status: "fail", detail: "No output received." };
          return {
            status: "pass",
            detail: `First chunk in ${r.firstChunkMs}ms · ${r.chars} chars received.`,
          };
        } catch (e: any) {
          return { status: "fail", detail: `${e?.message || e}` };
        }
      },
    },
    {
      id: "ai-zhi4",
      group: "AI Models",
      label: "Zhi 4 (Perplexity) — stream ping",
      run: async () => {
        try {
          const r = await pingModel("zhi4");
          if (r.chars === 0) return { status: "fail", detail: "No output received." };
          return {
            status: "pass",
            detail: `First chunk in ${r.firstChunkMs}ms · ${r.chars} chars received.`,
          };
        } catch (e: any) {
          return { status: "fail", detail: `${e?.message || e}` };
        }
      },
    },

    // ---------- Group 5: End-to-end Tractatus ----------
    {
      id: "tractatus-e2e",
      group: "Workspace Memory",
      label: "End-to-end: chat → tractatus update → memory written",
      run: async () => {
        const user = await storage.getUserByUsername("jmk");
        if (!user) return { status: "fail", detail: "Single user 'jmk' not found." };
        const proj = await storage.createChatProject({
          userId: user.id,
          name: "__diagnostic_e2e__",
          description: "auto-created by diagnostic; safe to delete",
        });
        try {
          const sess = await storage.createChatSession({ projectId: proj.id, title: "diag-e2e" });
          await storage.appendToTranscript(sess.id, [
            {
              role: "user",
              content: "Confirm one fact: the protagonist is named Eli.",
              ts: Date.now(),
            },
            {
              role: "assistant",
              content: "Acknowledged. The protagonist is named Eli.",
              ts: Date.now(),
            },
          ]);
          let merged = false;
          let added = 0;
          let parseFailed = false;
          for await (const ev of updateTractatusTreeStream(
            "zhi2",
            proj.id,
            "Confirm one fact: the protagonist is named Eli.",
            "Acknowledged. The protagonist is named Eli.",
          )) {
            if (ev.type === "merged") {
              merged = true;
              added = (ev as any).added ?? 0;
            } else if (ev.type === "skipped") {
              parseFailed = true;
            } else if (ev.type === "error") {
              return { status: "fail", detail: `tractatus error: ${(ev as any).message}` };
            }
          }
          const after = await storage.getChatProject(proj.id);
          const tree = (after?.tractatusTree as any) || {};
          const nodes = Object.keys(tree).length;
          if (merged && nodes > 0)
            return {
              status: "pass",
              detail: `Merged ${added} new node(s); tree size ${nodes}.`,
            };
          if (parseFailed)
            return {
              status: "warn",
              detail: "Update ran but model output failed JSON parse (non-fatal).",
            };
          return { status: "fail", detail: "No nodes were added to the tree." };
        } finally {
          await storage.deleteChatProject(proj.id).catch(() => {});
        }
      },
    },
  ];
}

// ===========================================================================
// Synthetic-user diagnostic
// Drives the real product surfaces end-to-end exactly as a user would: it
// fictionalizes a sample, rewrites the result, defictionalizes a sample, and
// runs a chat turn — using the actual streaming pipelines (with cross-model
// fallback). Verifies each surface produces substantive, non-empty output.
// ===========================================================================

const SYNTH_MODEL: AIModel = "zhi2";

async function collectStream(
  gen: AsyncGenerator<string>,
  cap = 6000,
): Promise<string> {
  let out = "";
  for await (const chunk of gen) {
    out += chunk;
    if (out.length >= cap) break;
  }
  return out.trim();
}

function buildSyntheticChecks(): CheckDef[] {
  const sampleNonFiction =
    "Photosynthesis is the process by which green plants convert sunlight, water, and carbon dioxide into glucose and oxygen. It sustains nearly all life on Earth.";
  const sampleFiction =
    "Mara pressed her palm to the ancient oak and felt, for the first time, the slow green hunger of a thing that ate light and breathed out the world's air.";

  let fictionOut = "";

  return [
    {
      id: "synth-fictionalize",
      group: "Synthetic User · Converters",
      label: "Fictionalize a non-fiction sample (Zhi 2 + fallback)",
      run: async () => {
        fictionOut = await collectStream(
          fictionalizeStream(
            SYNTH_MODEL,
            sampleNonFiction,
            "Turn this into a short vivid scene.",
            "",
          ),
        );
        if (fictionOut.length < 40)
          return { status: "fail", detail: `Output too short (${fictionOut.length} chars).` };
        return {
          status: "pass",
          detail: `Generated ${fictionOut.length} chars. Preview: "${fictionOut.slice(0, 80)}…"`,
        };
      },
    },
    {
      id: "synth-rewrite",
      group: "Synthetic User · Converters",
      label: "Rewrite the fictionalized output",
      run: async () => {
        if (fictionOut.length < 40)
          return { status: "warn", detail: "Skipped — no upstream fictionalize output." };
        const rewritten = await collectStream(
          rewriteOutputStream(SYNTH_MODEL, fictionOut, "Make it more suspenseful and concise."),
        );
        if (rewritten.length < 40)
          return { status: "fail", detail: `Rewrite too short (${rewritten.length} chars).` };
        return { status: "pass", detail: `Rewrote to ${rewritten.length} chars.` };
      },
    },
    {
      id: "synth-defictionalize",
      group: "Synthetic User · Converters",
      label: "Defictionalize a fiction sample into an essay",
      run: async () => {
        const essay = await collectStream(
          defictionalizeStream(SYNTH_MODEL, sampleFiction, "", ""),
        );
        if (essay.length < 40)
          return { status: "fail", detail: `Essay too short (${essay.length} chars).` };
        return {
          status: "pass",
          detail: `Generated ${essay.length} chars. Preview: "${essay.slice(0, 80)}…"`,
        };
      },
    },
    {
      id: "synth-chat",
      group: "Synthetic User · Chat",
      label: "Send a chat message and receive a reply",
      run: async () => {
        const reply = await collectStream(
          chatStream(SYNTH_MODEL, "In one sentence, what is fictionalization?", []),
          2000,
        );
        if (reply.length < 10)
          return { status: "fail", detail: `Reply too short (${reply.length} chars).` };
        return { status: "pass", detail: `Reply: "${reply.slice(0, 100)}…"` };
      },
    },
  ];
}

// ===========================================================================
// OpenAI quality-control diagnostic
// Generates output from the product, then uses OpenAI (GPT-5) as an impartial
// judge to verify the answer is legitimate (faithful, coherent, on-task).
// Also runs GPTZero AI-text detection when configured.
// ===========================================================================

interface Verdict {
  legitimate: boolean;
  score: number;
  reason: string;
}

async function judge(task: string, source: string, output: string): Promise<Verdict> {
  const prompt = `You are a strict quality-control judge. A system was asked to perform this task:
TASK: ${task}

SOURCE INPUT:
${source}

SYSTEM OUTPUT:
${output}

Evaluate whether the output is a LEGITIMATE, faithful, coherent response to the task — not gibberish, not a refusal, not off-topic, and genuinely derived from the source.
Respond with ONLY a JSON object, no markdown, in exactly this form:
{"legitimate": true|false, "score": <integer 1-10>, "reason": "<one concise sentence>"}`;

  const raw = await openAIComplete(prompt, { maxTokens: 3000 });
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match)
    throw new Error(
      raw.trim()
        ? `Judge did not return JSON. Got: ${raw.slice(0, 120)}`
        : "Judge returned an empty response (model token budget exhausted).",
    );
  const parsed = JSON.parse(match[0]);
  return {
    legitimate: !!parsed.legitimate,
    score: Number(parsed.score) || 0,
    reason: String(parsed.reason || "").slice(0, 200),
  };
}

function buildQualityChecks(): CheckDef[] {
  const sourceNonFiction =
    "The printing press, invented by Johannes Gutenberg around 1440, dramatically lowered the cost of books and accelerated the spread of literacy and ideas across Europe.";

  let generated = "";

  return [
    {
      id: "qc-generate",
      group: "Quality Control · Generation",
      label: "Generate a fictionalization to evaluate",
      run: async () => {
        generated = await collectStream(
          fictionalizeStream(
            "zhi2",
            sourceNonFiction,
            "Write a short historical fiction vignette grounded in these facts.",
            "",
          ),
        );
        if (generated.length < 60)
          return { status: "fail", detail: `Output too short to evaluate (${generated.length} chars).` };
        return { status: "pass", detail: `Produced ${generated.length} chars for evaluation.` };
      },
    },
    {
      id: "qc-openai-judge",
      group: "Quality Control · OpenAI Judge",
      label: "OpenAI verifies the output is legitimate & faithful",
      run: async () => {
        if (generated.length < 60)
          return { status: "warn", detail: "Skipped — no generated output to judge." };
        const v = await judge(
          "Transform non-fiction into faithful short fiction.",
          sourceNonFiction,
          generated,
        );
        const detail = `Score ${v.score}/10 — ${v.reason}`;
        if (!v.legitimate || v.score < 5) return { status: "fail", detail };
        if (v.score < 7) return { status: "warn", detail };
        return { status: "pass", detail };
      },
    },
    {
      id: "qc-judge-catches-garbage",
      group: "Quality Control · OpenAI Judge",
      label: "Judge correctly rejects a known-bad answer",
      run: async () => {
        // Negative control: a deliberately wrong/garbage answer must be flagged.
        const v = await judge(
          "Transform non-fiction into faithful short fiction.",
          sourceNonFiction,
          "asdf qwer zxcv lorem ipsum banana 12345 — this is not a story.",
        );
        if (v.legitimate)
          return {
            status: "fail",
            detail: `Judge wrongly accepted garbage (score ${v.score}).`,
          };
        return { status: "pass", detail: `Judge correctly rejected garbage (score ${v.score}).` };
      },
    },
    {
      id: "qc-gptzero",
      group: "Quality Control · GPTZero",
      label: "GPTZero AI-text detection on generated output",
      run: async () => {
        if (!isGptZeroConfigured())
          return {
            status: "warn",
            detail: "GPTZERO_API_KEY not set — AI-detection skipped. Add the key to enable.",
          };
        if (generated.length < 60)
          return { status: "warn", detail: "Skipped — no generated output." };
        const r = await detectAIText(generated);
        const pct = Math.round(r.completelyGeneratedProb * 100);
        return {
          status: "pass",
          detail: `GPTZero reachable. AI-generated probability: ${pct}% (class: ${r.documentClassification ?? "n/a"}).`,
        };
      },
    },
  ];
}

async function* runChecks(checks: CheckDef[]): AsyncGenerator<CheckEvent> {
  let passed = 0;
  let failed = 0;
  let warned = 0;
  for (const c of checks) {
    yield { type: "check_start", id: c.id, group: c.group, label: c.label };
    const start = Date.now();
    try {
      const res = await c.run();
      const durationMs = Date.now() - start;
      if (res.status === "pass") passed++;
      else if (res.status === "warn") warned++;
      else failed++;
      yield {
        type: "check_done",
        id: c.id,
        group: c.group,
        label: c.label,
        status: res.status,
        detail: res.detail,
        durationMs,
      };
    } catch (e: any) {
      const durationMs = Date.now() - start;
      failed++;
      yield {
        type: "check_done",
        id: c.id,
        group: c.group,
        label: c.label,
        status: "fail",
        detail: `Unexpected error: ${e?.message || e}`,
        durationMs,
      };
    }
  }
  yield {
    type: "summary",
    passed,
    failed,
    warned,
    total: checks.length,
  };
}

// Normal full system diagnostic (env, db, storage, AI pings, tractatus e2e).
export function runDiagnosticsStream(): AsyncGenerator<CheckEvent> {
  return runChecks(buildChecks());
}

// Synthetic-user diagnostic — exercises real product surfaces end-to-end.
export function runSyntheticUserStream(): AsyncGenerator<CheckEvent> {
  return runChecks(buildSyntheticChecks());
}

// OpenAI-based quality-control diagnostic — judges output legitimacy + GPTZero.
export function runQualityControlStream(): AsyncGenerator<CheckEvent> {
  return runChecks(buildQualityChecks());
}
