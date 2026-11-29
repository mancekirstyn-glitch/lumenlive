import { and, desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { InsertUser, payidPurchases, users, wallets, walletTransactions } from "../drizzle/schema";
import { PAYID_TOKEN_PACKS, type PayIdPackId } from "@shared/payments";
import { ENV } from './_core/env';

const IDLE_TIMEOUT_MS = 240_000;
const CONNECTION_LOST_CODES = new Set(["PROTOCOL_CONNECTION_LOST", "ECONNRESET", "EPIPE"]);
export const STARTING_TOKEN_BALANCE = 500;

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
  await db.insert(payidPurchases).values({
    userId,
    packId: pack.id,
    tokenAmount: pack.tokens,
    priceCents: pack.priceCents,
    referenceId,
    status: "pending",
  });

  const order = (await db.select().from(payidPurchases).where(eq(payidPurchases.referenceId, referenceId)).limit(1))[0];
  if (!order) throw new Error("PayID order could not be created");
  return { order, recipient: getPayidRecipient() };
}

export async function getPayidPurchasesForUser(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.select().from(payidPurchases)
    .where(eq(payidPurchases.userId, userId))
    .orderBy(desc(payidPurchases.createdAt), desc(payidPurchases.id))
    .limit(20);
}

export async function getPayidPurchasesForAdmin() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.select({ purchase: payidPurchases, userName: users.name, userEmail: users.email })
    .from(payidPurchases)
    .leftJoin(users, eq(payidPurchases.userId, users.id))
    .orderBy(desc(payidPurchases.createdAt), desc(payidPurchases.id))
    .limit(50);
}

export async function reviewPayidPurchase(input: { orderId: number; reviewerId: number; decision: "approved" | "rejected" }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  return db.transaction(async (tx) => {
    const order = (await tx.select().from(payidPurchases).where(eq(payidPurchases.id, input.orderId)).for("update").limit(1))[0];
    if (!order) throw new Error("PayID order not found");
    if (order.status !== "pending") return { status: order.status, balance: null, alreadyReviewed: true };

    if (input.decision === "rejected") {
      await tx.update(payidPurchases).set({ status: "rejected", reviewedByUserId: input.reviewerId, reviewedAt: new Date() }).where(eq(payidPurchases.id, input.orderId));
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
