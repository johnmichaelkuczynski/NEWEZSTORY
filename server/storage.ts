import {
  users,
  bookProjects,
  bookSections,
  chatProjects,
  chatSessions,
  tractatusArchives,
  type User,
  type UpsertUser,
  type BookProject,
  type InsertBookProject,
  type BookSection,
  type InsertBookSection,
  type ChatProject,
  type InsertChatProject,
  type ChatSession,
  type InsertChatSession,
  type TractatusArchive,
  type InsertTractatusArchive,
  type TranscriptEntry,
  visits,
  type Visit,
} from "@shared/schema";
import { db } from "./db";
import { eq, desc, and, inArray, ne, gte, sql } from "drizzle-orm";

export interface IStorage {
  getUserById(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByGoogleId(googleId: string): Promise<User | undefined>;
  createUser(user: UpsertUser): Promise<User>;
  updateUser(id: string, data: Partial<UpsertUser>): Promise<User | undefined>;
  createUserWithGoogle(data: { username: string; googleId: string; email: string | null; displayName: string | null }): Promise<User>;
  updateUserGoogle(id: string, data: { googleId?: string; displayName?: string | null }): Promise<User>;
  recordVisit(userId: string, email: string | null, visitorId: string): Promise<void>;
  getVisits(limit: number): Promise<Visit[]>;
  getVisitTimestampsSince(since: Date | null): Promise<Date[]>;
  getUniqueVisitorCount(): Promise<number>;
  updateUserCredits(userId: string, model: 'openai' | 'anthropic' | 'perplexity' | 'deepseek', credits: string): Promise<User | undefined>;
  deductCredits(userId: string, model: 'openai' | 'anthropic' | 'perplexity' | 'deepseek', wordsUsed: number): Promise<boolean>;

  // Book generation
  createBookProject(data: InsertBookProject): Promise<BookProject>;
  getBookProject(id: string): Promise<BookProject | undefined>;
  listBookProjects(userId: string): Promise<BookProject[]>;
  updateBookProject(id: string, data: Partial<InsertBookProject>): Promise<BookProject | undefined>;
  deleteBookProject(id: string): Promise<void>;

  createBookSection(data: InsertBookSection): Promise<BookSection>;
  getBookSections(projectId: string): Promise<BookSection[]>;
  updateBookSection(id: string, data: Partial<InsertBookSection>): Promise<BookSection | undefined>;

  // Tractatus chat projects (long-term memory)
  listChatProjects(userId: string): Promise<ChatProject[]>;
  getChatProject(id: string): Promise<ChatProject | undefined>;
  createChatProject(data: InsertChatProject): Promise<ChatProject>;
  updateChatProject(id: string, data: Partial<InsertChatProject>): Promise<ChatProject | undefined>;
  deleteChatProject(id: string): Promise<void>;
  findChildSummaries(parentIds: string[]): Promise<ChatProject[]>;
  findSummaryProject(parentId: string, tier: number): Promise<ChatProject | undefined>;

  // Chat sessions (per-project)
  listChatSessions(projectId: string): Promise<ChatSession[]>;
  getChatSession(id: string): Promise<ChatSession | undefined>;
  createChatSession(data: InsertChatSession): Promise<ChatSession>;
  updateChatSessionTitle(id: string, title: string): Promise<ChatSession | undefined>;
  appendToTranscript(sessionId: string, entries: TranscriptEntry[]): Promise<ChatSession | undefined>;
  deleteChatSession(id: string): Promise<void>;
  getCrossSessionContext(projectId: string, exceptSessionId: string, perSessionMsgs?: number, perMsgChars?: number): Promise<string>;

  // Tractatus archives
  createTractatusArchive(data: InsertTractatusArchive): Promise<TractatusArchive>;
  listTractatusArchives(projectId: string): Promise<TractatusArchive[]>;
}

export class DatabaseStorage implements IStorage {
  async getUserById(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async getUserByGoogleId(googleId: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.googleId, googleId));
    return user;
  }

  async createUser(userData: UpsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values(userData)
      .returning();
    return user;
  }

  async updateUser(id: string, data: Partial<UpsertUser>): Promise<User | undefined> {
    const [user] = await db
      .update(users)
      .set(data)
      .where(eq(users.id, id))
      .returning();
    return user;
  }

  async createUserWithGoogle(data: { username: string; googleId: string; email: string | null; displayName: string | null }): Promise<User> {
    // Ensure username uniqueness (append suffix on collision)
    let username = data.username;
    if (await this.getUserByUsername(username)) {
      username = `${username}_${data.googleId.substring(0, 6)}`;
    }
    const [user] = await db
      .insert(users)
      .values({
        username,
        password: null,
        googleId: data.googleId,
        email: data.email,
        displayName: data.displayName,
      })
      .returning();
    return user;
  }

  async updateUserGoogle(id: string, data: { googleId?: string; displayName?: string | null }): Promise<User> {
    const [user] = await db
      .update(users)
      .set(data)
      .where(eq(users.id, id))
      .returning();
    if (!user) throw new Error(`User not found: ${id}`);
    return user;
  }

  async recordVisit(userId: string, email: string | null, visitorId: string): Promise<void> {
    await db.insert(visits).values({ userId, email, visitorId });
  }

  async getVisits(limit: number): Promise<Visit[]> {
    return db.select().from(visits).orderBy(desc(visits.visitedAt)).limit(limit);
  }

  async getVisitTimestampsSince(since: Date | null): Promise<Date[]> {
    const rows = since
      ? await db.select({ visitedAt: visits.visitedAt }).from(visits).where(gte(visits.visitedAt, since))
      : await db.select({ visitedAt: visits.visitedAt }).from(visits);
    return rows.map((r) => r.visitedAt);
  }

  async getUniqueVisitorCount(): Promise<number> {
    const [row] = await db
      .select({
        count: sql<number>`count(distinct coalesce(${visits.visitorId}, ${visits.id}))`,
      })
      .from(visits);
    return Number(row?.count ?? 0);
  }

  async updateUserCredits(userId: string, model: 'openai' | 'anthropic' | 'perplexity' | 'deepseek', credits: string): Promise<User | undefined> {
    const creditField = `${model}Credits` as keyof typeof users.$inferSelect;
    const updateData: any = {};
    
    if (model === 'openai') updateData.openaiCredits = credits;
    else if (model === 'anthropic') updateData.anthropicCredits = credits;
    else if (model === 'perplexity') updateData.perplexityCredits = credits;
    else if (model === 'deepseek') updateData.deepseekCredits = credits;

    const [user] = await db
      .update(users)
      .set(updateData)
      .where(eq(users.id, userId))
      .returning();
    return user;
  }

  async deductCredits(userId: string, model: 'openai' | 'anthropic' | 'perplexity' | 'deepseek', wordsUsed: number): Promise<boolean> {
    const user = await this.getUserById(userId);
    if (!user) return false;

    let currentCredits = BigInt(0);
    if (model === 'openai') currentCredits = BigInt(user.openaiCredits || "0");
    else if (model === 'anthropic') currentCredits = BigInt(user.anthropicCredits || "0");
    else if (model === 'perplexity') currentCredits = BigInt(user.perplexityCredits || "0");
    else if (model === 'deepseek') currentCredits = BigInt(user.deepseekCredits || "0");

    const newCredits = currentCredits - BigInt(wordsUsed);
    if (newCredits < 0) return false;

    await this.updateUserCredits(userId, model, newCredits.toString());
    return true;
  }

  // ---------- Book projects ----------
  async createBookProject(data: InsertBookProject): Promise<BookProject> {
    const [row] = await db.insert(bookProjects).values(data).returning();
    return row;
  }

  async getBookProject(id: string): Promise<BookProject | undefined> {
    const [row] = await db.select().from(bookProjects).where(eq(bookProjects.id, id));
    return row;
  }

  async listBookProjects(userId: string): Promise<BookProject[]> {
    return await db
      .select()
      .from(bookProjects)
      .where(eq(bookProjects.userId, userId))
      .orderBy(desc(bookProjects.createdAt));
  }

  async updateBookProject(
    id: string,
    data: Partial<InsertBookProject>,
  ): Promise<BookProject | undefined> {
    const [row] = await db
      .update(bookProjects)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(bookProjects.id, id))
      .returning();
    return row;
  }

  async deleteBookProject(id: string): Promise<void> {
    await db.delete(bookSections).where(eq(bookSections.projectId, id));
    await db.delete(bookProjects).where(eq(bookProjects.id, id));
  }

  async createBookSection(data: InsertBookSection): Promise<BookSection> {
    const [row] = await db.insert(bookSections).values(data).returning();
    return row;
  }

  async getBookSections(projectId: string): Promise<BookSection[]> {
    return await db
      .select()
      .from(bookSections)
      .where(eq(bookSections.projectId, projectId))
      .orderBy(bookSections.chapterIndex, bookSections.sectionIndex);
  }

  async updateBookSection(
    id: string,
    data: Partial<InsertBookSection>,
  ): Promise<BookSection | undefined> {
    const [row] = await db
      .update(bookSections)
      .set(data)
      .where(eq(bookSections.id, id))
      .returning();
    return row;
  }

  // ---------- Chat projects (Tractatus tree) ----------
  async listChatProjects(userId: string): Promise<ChatProject[]> {
    // Hide tier > 1 summary rows from main project list
    return await db
      .select()
      .from(chatProjects)
      .where(
        and(
          eq(chatProjects.userId, userId),
          eq(chatProjects.tractatusTier, 1),
        ),
      )
      .orderBy(desc(chatProjects.createdAt));
  }

  async getChatProject(id: string): Promise<ChatProject | undefined> {
    const [row] = await db
      .select()
      .from(chatProjects)
      .where(eq(chatProjects.id, id));
    return row;
  }

  async createChatProject(data: InsertChatProject): Promise<ChatProject> {
    const [row] = await db.insert(chatProjects).values(data).returning();
    return row;
  }

  async updateChatProject(
    id: string,
    data: Partial<InsertChatProject>,
  ): Promise<ChatProject | undefined> {
    const [row] = await db
      .update(chatProjects)
      .set(data)
      .where(eq(chatProjects.id, id))
      .returning();
    return row;
  }

  async deleteChatProject(id: string): Promise<void> {
    // Cascade: delete sessions, archives, child summary projects
    await db.delete(chatSessions).where(eq(chatSessions.projectId, id));
    await db.delete(tractatusArchives).where(eq(tractatusArchives.projectId, id));
    // Recursively delete summary children
    const children = await db
      .select()
      .from(chatProjects)
      .where(eq(chatProjects.parentProjectId, id));
    for (const c of children) await this.deleteChatProject(c.id);
    await db.delete(chatProjects).where(eq(chatProjects.id, id));
  }

  async findChildSummaries(parentIds: string[]): Promise<ChatProject[]> {
    if (parentIds.length === 0) return [];
    return await db
      .select()
      .from(chatProjects)
      .where(inArray(chatProjects.parentProjectId, parentIds));
  }

  async findSummaryProject(
    parentId: string,
    tier: number,
  ): Promise<ChatProject | undefined> {
    const [row] = await db
      .select()
      .from(chatProjects)
      .where(
        and(
          eq(chatProjects.parentProjectId, parentId),
          eq(chatProjects.tractatusTier, tier),
        ),
      );
    return row;
  }

  // ---------- Chat sessions ----------
  async listChatSessions(projectId: string): Promise<ChatSession[]> {
    return await db
      .select()
      .from(chatSessions)
      .where(eq(chatSessions.projectId, projectId))
      .orderBy(desc(chatSessions.updatedAt));
  }

  async getChatSession(id: string): Promise<ChatSession | undefined> {
    const [row] = await db
      .select()
      .from(chatSessions)
      .where(eq(chatSessions.id, id));
    return row;
  }

  async createChatSession(data: InsertChatSession): Promise<ChatSession> {
    const [row] = await db.insert(chatSessions).values(data).returning();
    return row;
  }

  async updateChatSessionTitle(
    id: string,
    title: string,
  ): Promise<ChatSession | undefined> {
    const [row] = await db
      .update(chatSessions)
      .set({ title, updatedAt: new Date() })
      .where(eq(chatSessions.id, id))
      .returning();
    return row;
  }

  async appendToTranscript(
    sessionId: string,
    entries: TranscriptEntry[],
  ): Promise<ChatSession | undefined> {
    const session = await this.getChatSession(sessionId);
    if (!session) return undefined;
    const updated = [...(session.transcript || []), ...entries];
    const [row] = await db
      .update(chatSessions)
      .set({ transcript: updated, updatedAt: new Date() })
      .where(eq(chatSessions.id, sessionId))
      .returning();
    return row;
  }

  async deleteChatSession(id: string): Promise<void> {
    await db.delete(chatSessions).where(eq(chatSessions.id, id));
  }

  async getCrossSessionContext(
    projectId: string,
    exceptSessionId: string,
    perSessionMsgs: number = 2,
    perMsgChars: number = 400,
  ): Promise<string> {
    const others = await db
      .select()
      .from(chatSessions)
      .where(
        and(
          eq(chatSessions.projectId, projectId),
          ne(chatSessions.id, exceptSessionId),
        ),
      )
      .orderBy(desc(chatSessions.updatedAt))
      .limit(3);

    const parts: string[] = [];
    for (const s of others) {
      const recent = (s.transcript || []).slice(-perSessionMsgs);
      if (recent.length === 0) continue;
      const block = recent
        .map((m) => {
          const tag = m.role === "user" ? "USER" : "ASSISTANT";
          const text =
            m.content.length > perMsgChars
              ? m.content.slice(0, perMsgChars) + "..."
              : m.content;
          return `${tag}: ${text}`;
        })
        .join("\n");
      parts.push(`--- From chat "${s.title}" ---\n${block}`);
    }
    return parts.join("\n\n");
  }

  // ---------- Tractatus archives ----------
  async createTractatusArchive(
    data: InsertTractatusArchive,
  ): Promise<TractatusArchive> {
    const [row] = await db.insert(tractatusArchives).values(data).returning();
    return row;
  }

  async listTractatusArchives(projectId: string): Promise<TractatusArchive[]> {
    return await db
      .select()
      .from(tractatusArchives)
      .where(eq(tractatusArchives.projectId, projectId))
      .orderBy(desc(tractatusArchives.createdAt));
  }
}

export const storage = new DatabaseStorage();
