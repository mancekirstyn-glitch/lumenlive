import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { InsertUser, payidPurchases, payidReviewActions, payidSubmissions, users, wallets, walletTransactions } from "../drizzle/schema";
import { PAYID_TOKEN_PACKS, type PayIdPackId } from "@shared/payments";
import { ENV } from './_core/env';

const IDLE_TIMEOUT_MS = 240_000;
const CONNECTION_LOST_CODES = new Set(["PROTOCOL_CONNECTION_LOST", "ECONNRESET", "EPIPE"]);
export const STARTING_TOKEN_BALANCE = 500;
const PAYID_ORDER_EXPIRY_MS = 24 * 60 * 60 * 1000;

function isConnectionLost(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && CONNECTION_LOST_CODES.has(code);
}

function isReadStatement(query: unknown): boolean {
  const sql = typeof query === "string" ? query : (query as { sql?: unknown } | null)?.sql;
  return typeof sql === "string" && /^\s*(select|show)\b/i.test(sql);
}

function createDb(uri: string) {
  const pool = mysql.createPool({
    uri,
    connectionLimit: 10,
    maxIdle: 5,
    idleTimeout: IDLE_TIMEOUT_MS,
  });

  for (const method of ["query", "execute"] as const) {
    const run = pool[method].bind(pool) as (...args: unknown[]) => Promise<unknown>;
    const runWithRetry = async (...args: unknown[]) => {
      try {
        return await run(...args);
      } catch (error) {
        if (!isReadStatement(args[0]) || !isConnectionLost(error)) throw error;
        return run(...args);
      }
    };
    Object.assign(pool, { [method]: runWithRetry });
  }

  return drizzle(pool);
}

let _db: ReturnType<typeof createDb> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = createDb(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  try {
    const values: InsertUser = { openId: user.openId };
    const updateSet: Record<string, unknown> = {};
    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };
    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) values.lastSignedIn = new Date();
    if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();
    await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

async function ensureWallet(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const referenceId = `welcome:${userId}`;

  await db.transaction(async (tx) => {
    await tx.insert(wallets).values({ userId, balance: STARTING_TOKEN_BALANCE }).onDuplicateKeyUpdate({ set: { userId } });
    const wallet = await tx.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
    if (!wallet[0]) throw new Error("Wallet could not be created");
    await tx.insert(walletTransactions).values({
      userId,
      type: "credit",
      amount: STARTING_TOKEN_BALANCE,
      balanceAfter: wallet[0].balance,
      reason: "welcome_bonus",
      referenceId,
    }).onDuplicateKeyUpdate({ set: { referenceId } });
  });
}

export async function getWalletSummary(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await ensureWallet(userId);
  const wallet = (await db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1))[0];
  const transactions = await db.select().from(walletTransactions)
    .where(eq(walletTransactions.userId, userId))
    .orderBy(desc(walletTransactions.createdAt), desc(walletTransactions.id))
    .limit(8);
  if (!wallet) throw new Error("Wallet could not be loaded");
  return { wallet, transactions };
}

export async function getRecentTips(roomId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.select({
    id: walletTransactions.id,
    amount: walletTransactions.amount,
    creatorName: walletTransactions.creatorName,
    createdAt: walletTransactions.createdAt,
  }).from(walletTransactions)
    .where(and(eq(walletTransactions.roomId, roomId), eq(walletTransactions.reason, "creator_tip")))
    .orderBy(desc(walletTransactions.createdAt), desc(walletTransactions.id))
    .limit(4);
}

export function getPayidRecipient() {
  const recipient = process.env.PAYID_RECIPIENT?.trim();
  return recipient || null;
}

function getPayidPack(packId: string) {
  return PAYID_TOKEN_PACKS.find((pack) => pack.id === packId);
}

export async function createPayidPurchase(userId: number, packId: PayIdPackId) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const pack = getPayidPack(packId);
  if (!pack) throw new Error("PayID token pack is not available");

  const referenceId = `LUMEN-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
  const order = await db.transaction(async (tx) => {
    await tx.insert(payidPurchases).values({ userId, packId: pack.id, tokenAmount: pack.tokens, priceCents: pack.priceCents, referenceId, status: "pending", expiresAt: new Date(Date.now() + PAYID_ORDER_EXPIRY_MS) });
    const created = (await tx.select().from(payidPurchases).where(eq(payidPurchases.referenceId, referenceId)).limit(1))[0];
    if (!created) throw new Error("PayID order could not be created");
    await tx.insert(payidReviewActions).values({ orderId: created.id, actorUserId: userId, action: "submitted", beforeStatus: "new", afterStatus: "pending", note: "PayID order created" });
    return created;
  });
  return { order, recipient: getPayidRecipient() };
}

export async function getPayidPurchasesForUser(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const orders = await db.select().from(payidPurchases)
    .where(eq(payidPurchases.userId, userId))
    .orderBy(desc(payidPurchases.createdAt), desc(payidPurchases.id))
    .limit(20);
  if (!orders.length) return [];
  const submissions = await db.select().from(payidSubmissions).where(inArray(payidSubmissions.orderId, orders.map((order) => order.id))).orderBy(desc(payidSubmissions.createdAt));
  return orders.map((order) => ({ ...order, submissions: submissions.filter((submission) => submission.orderId === order.id) }));
}

export async function expireStalePayidOrders(actorUserId = 0) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async (tx) => {
    const staleOrders = await tx.select({ id: payidPurchases.id, status: payidPurchases.status })
      .from(payidPurchases)
      .where(and(lt(payidPurchases.expiresAt, new Date()), inArray(payidPurchases.status, ["pending", "under_review"])))
      .for("update");
    if (!staleOrders.length) return 0;
    for (const order of staleOrders) {
      await tx.update(payidPurchases).set({ status: "expired" }).where(eq(payidPurchases.id, order.id));
      await tx.insert(payidReviewActions).values({ orderId: order.id, actorUserId, action: "expired", reasonCode: "order_expired", beforeStatus: order.status, afterStatus: "expired", note: "PayID order expired before approval" });
    }
    return staleOrders.length;
  });
}

export async function getPayidPurchasesForAdmin(input: { page?: number; pageSize?: number } = {}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await expireStalePayidOrders();
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(25, Math.max(5, input.pageSize ?? 10));
  const offset = (page - 1) * pageSize;
  const rows = await db.select({ purchase: payidPurchases, userName: users.name, userEmail: users.email })
    .from(payidPurchases)
    .leftJoin(users, eq(payidPurchases.userId, users.id))
    .orderBy(desc(payidPurchases.createdAt), desc(payidPurchases.id))
    .limit(pageSize + 1)
    .offset(offset);
  const hasMore = rows.length > pageSize;
  const visibleRows = rows.slice(0, pageSize);
  if (!visibleRows.length) return { items: [], page, pageSize, hasMore: false };
  const orderIds = visibleRows.map(({ purchase }) => purchase.id);
  const [submissions, audit] = await Promise.all([
    db.select().from(payidSubmissions).where(inArray(payidSubmissions.orderId, orderIds)).orderBy(desc(payidSubmissions.createdAt)),
    db.select().from(payidReviewActions).where(inArray(payidReviewActions.orderId, orderIds)).orderBy(desc(payidReviewActions.createdAt)),
  ]);
  return { items: visibleRows.map((row) => ({
    ...row,
    submissions: submissions.filter((submission) => submission.orderId === row.purchase.id),
    audit: audit.filter((action) => action.orderId === row.purchase.id),
  })), page, pageSize, hasMore };
}

export async function claimPayidPurchase(input: { orderId: number; reviewerId: number; requestId?: string | null }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async (tx) => {
    const order = (await tx.select().from(payidPurchases).where(eq(payidPurchases.id, input.orderId)).for("update").limit(1))[0];
    if (!order) throw new Error("PayID order not found");
    if (order.expiresAt <= new Date() && ["pending", "under_review"].includes(order.status)) {
      await tx.update(payidPurchases).set({ status: "expired" }).where(eq(payidPurchases.id, order.id));
      await tx.insert(payidReviewActions).values({ orderId: order.id, actorUserId: input.reviewerId, action: "expired", reasonCode: "order_expired", beforeStatus: order.status, afterStatus: "expired", requestId: input.requestId ?? null });
      return { status: "expired" as const, alreadyClaimed: false };
    }
    if (order.status !== "pending" && order.status !== "under_review") return { status: order.status, alreadyClaimed: true };
    if (order.claimedByUserId && order.claimedByUserId !== input.reviewerId) throw new Error("This order is already being reviewed by another admin");
    if (order.status === "under_review") return { status: order.status, alreadyClaimed: true };
    await tx.update(payidPurchases).set({ status: "under_review", claimedByUserId: input.reviewerId, claimedAt: new Date() }).where(eq(payidPurchases.id, order.id));
    await tx.insert(payidReviewActions).values({ orderId: order.id, actorUserId: input.reviewerId, action: "marked_under_review", reasonCode: "review_claimed", beforeStatus: "pending", afterStatus: "under_review", requestId: input.requestId ?? null, note: "Order claimed for manual review" });
    return { status: "under_review" as const, alreadyClaimed: false };
  });
}

export async function createPayidSubmission(input: { orderId: number; userId: number; claimedAmountCents: number; transferredAt?: Date | null; senderName?: string | null; bankReference?: string | null; evidenceNote?: string | null }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async (tx) => {
    const order = (await tx.select().from(payidPurchases).where(and(eq(payidPurchases.id, input.orderId), eq(payidPurchases.userId, input.userId))).for("update").limit(1))[0];
    if (!order) throw new Error("PayID order not found");
    if (order.status !== "pending") throw new Error("Evidence can only be submitted for a pending order");
    if (input.claimedAmountCents !== order.priceCents) throw new Error("The transferred amount must match the order amount");
    await tx.insert(payidSubmissions).values({ orderId: order.id, userId: input.userId, claimedAmountCents: input.claimedAmountCents, transferredAt: input.transferredAt ?? null, senderName: input.senderName ?? null, bankReference: input.bankReference ?? null, evidenceNote: input.evidenceNote ?? null });
    const submission = (await tx.select().from(payidSubmissions).where(eq(payidSubmissions.orderId, order.id)).orderBy(desc(payidSubmissions.createdAt), desc(payidSubmissions.id)).limit(1))[0];
    await tx.insert(payidReviewActions).values({ orderId: order.id, actorUserId: input.userId, action: "submitted", beforeStatus: order.status, afterStatus: order.status, note: "Transfer evidence submitted" });
    return submission;
  });
}

export async function reviewPayidPurchase(input: { orderId: number; reviewerId: number; decision: "approved" | "rejected"; reasonCode?: string | null; note?: string | null; requestId?: string | null }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  return db.transaction(async (tx) => {
    const order = (await tx.select().from(payidPurchases).where(eq(payidPurchases.id, input.orderId)).for("update").limit(1))[0];
    if (!order) throw new Error("PayID order not found");
    if (order.expiresAt <= new Date() && ["pending", "under_review"].includes(order.status)) {
      await tx.update(payidPurchases).set({ status: "expired" }).where(eq(payidPurchases.id, order.id));
      await tx.insert(payidReviewActions).values({ orderId: order.id, actorUserId: input.reviewerId, action: "expired", reasonCode: "order_expired", beforeStatus: order.status, afterStatus: "expired", requestId: input.requestId ?? null });
      return { status: "expired" as const, balance: null, alreadyReviewed: false };
    }
    if (order.status !== "pending" && order.status !== "under_review") return { status: order.status, balance: null, alreadyReviewed: true };
    if (order.claimedByUserId && order.claimedByUserId !== input.reviewerId) throw new Error("This order is assigned to another admin");

    if (input.decision === "rejected") {
      await tx.update(payidPurchases).set({ status: "rejected", reviewedByUserId: input.reviewerId, reviewedAt: new Date() }).where(eq(payidPurchases.id, input.orderId));
      await tx.insert(payidReviewActions).values({ orderId: order.id, actorUserId: input.reviewerId, action: "rejected", reasonCode: input.reasonCode ?? "manual_review_rejected", note: input.note ?? null, beforeStatus: order.status, afterStatus: "rejected", requestId: input.requestId ?? null });
      return { status: "rejected" as const, balance: null, alreadyReviewed: false };
    }

    await tx.insert(wallets).values({ userId: order.userId, balance: STARTING_TOKEN_BALANCE }).onDuplicateKeyUpdate({ set: { userId: order.userId } });
    const wallet = (await tx.select().from(wallets).where(eq(wallets.userId, order.userId)).for("update").limit(1))[0];
    if (!wallet) throw new Error("Wallet could not be loaded");
    const nextBalance = wallet.balance + order.tokenAmount;
    await tx.update(wallets).set({ balance: nextBalance, updatedAt: new Date() }).where(eq(wallets.userId, order.userId));
    await tx.insert(walletTransactions).values({
      userId: order.userId,
      type: "credit",
      amount: order.tokenAmount,
      balanceAfter: nextBalance,
      reason: "payid_purchase",
      referenceId: `payid:${order.referenceId}`,
    });
    await tx.update(payidPurchases).set({ status: "approved", reviewedByUserId: input.reviewerId, reviewedAt: new Date() }).where(eq(payidPurchases.id, input.orderId));
    await tx.insert(payidReviewActions).values({ orderId: order.id, actorUserId: input.reviewerId, action: "approved", reasonCode: input.reasonCode ?? "transfer_verified", note: input.note ?? null, beforeStatus: order.status, afterStatus: "approved", requestId: input.requestId ?? null });
    return { status: "approved" as const, balance: nextBalance, alreadyReviewed: false };
  });
}

export class InsufficientTokensError extends Error {
  constructor() {
    super("Not enough tokens for this tip");
    this.name = "InsufficientTokensError";
  }
}

export async function createTip(input: {
  userId: number;
  amount: number;
  creatorId: string;
  creatorName: string;
  roomId: string;
  idempotencyKey: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await ensureWallet(input.userId);
  const referenceId = `tip:${input.userId}:${input.idempotencyKey}`;

  return db.transaction(async (tx) => {
    const existingBeforeLock = (await tx.select().from(walletTransactions).where(eq(walletTransactions.referenceId, referenceId)).limit(1))[0];
    if (existingBeforeLock) {
      return { balance: existingBeforeLock.balanceAfter, amount: existingBeforeLock.amount, creatorName: existingBeforeLock.creatorName ?? input.creatorName, alreadyProcessed: true };
    }

    await tx.insert(wallets).values({ userId: input.userId, balance: STARTING_TOKEN_BALANCE }).onDuplicateKeyUpdate({ set: { userId: input.userId } });
    const wallet = (await tx.select().from(wallets).where(eq(wallets.userId, input.userId)).for("update").limit(1))[0];
    if (!wallet) throw new Error("Wallet could not be loaded");

    const existingAfterLock = (await tx.select().from(walletTransactions).where(eq(walletTransactions.referenceId, referenceId)).limit(1))[0];
    if (existingAfterLock) {
      return { balance: existingAfterLock.balanceAfter, amount: existingAfterLock.amount, creatorName: existingAfterLock.creatorName ?? input.creatorName, alreadyProcessed: true };
    }
    if (wallet.balance < input.amount) throw new InsufficientTokensError();

    const nextBalance = wallet.balance - input.amount;
    await tx.update(wallets).set({ balance: nextBalance, updatedAt: new Date() }).where(eq(wallets.userId, input.userId));
    await tx.insert(walletTransactions).values({
      userId: input.userId,
      type: "debit",
      amount: input.amount,
      balanceAfter: nextBalance,
      reason: "creator_tip",
      creatorId: input.creatorId,
      creatorName: input.creatorName,
      roomId: input.roomId,
      referenceId,
    });

    return { balance: nextBalance, amount: input.amount, creatorName: input.creatorName, alreadyProcessed: false };
  });
}
