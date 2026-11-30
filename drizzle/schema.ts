import { int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /** Surrogate primary key. Auto-incremented numeric value managed by the database. */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const wallets = mysqlTable("wallets", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  balance: int("balance").notNull().default(500),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const walletTransactions = mysqlTable("walletTransactions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  type: mysqlEnum("type", ["credit", "debit"]).notNull(),
  amount: int("amount").notNull(),
  balanceAfter: int("balanceAfter").notNull(),
  reason: varchar("reason", { length: 64 }).notNull(),
  creatorId: varchar("creatorId", { length: 64 }),
  creatorName: varchar("creatorName", { length: 120 }),
  roomId: varchar("roomId", { length: 64 }),
  referenceId: varchar("referenceId", { length: 128 }).notNull().unique(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const payidPurchases = mysqlTable("payidPurchases", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  packId: varchar("packId", { length: 32 }).notNull(),
  tokenAmount: int("tokenAmount").notNull(),
  priceCents: int("priceCents").notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("AUD"),
  referenceId: varchar("referenceId", { length: 32 }).notNull().unique(),
  status: mysqlEnum("status", ["pending", "under_review", "approved", "rejected", "expired"]).notNull().default("pending"),
  expiresAt: timestamp("expiresAt").notNull(),
  claimedByUserId: int("claimedByUserId"),
  claimedAt: timestamp("claimedAt"),
  reviewedByUserId: int("reviewedByUserId"),
  reviewedAt: timestamp("reviewedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const payidSubmissions = mysqlTable("payidSubmissions", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("orderId").notNull(),
  userId: int("userId").notNull(),
  claimedAmountCents: int("claimedAmountCents").notNull(),
  transferredAt: timestamp("transferredAt"),
  senderName: varchar("senderName", { length: 160 }),
  bankReference: varchar("bankReference", { length: 64 }),
  evidenceNote: text("evidenceNote"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const payidReviewActions = mysqlTable("payidReviewActions", {
  id: int("id").autoincrement().primaryKey(),
  orderId: int("orderId").notNull(),
  actorUserId: int("actorUserId").notNull(),
  action: mysqlEnum("action", ["submitted", "marked_under_review", "approved", "rejected", "expired", "note_added"]).notNull(),
  reasonCode: varchar("reasonCode", { length: 64 }),
  note: text("note"),
  beforeStatus: varchar("beforeStatus", { length: 32 }).notNull(),
  afterStatus: varchar("afterStatus", { length: 32 }).notNull(),
  requestId: varchar("requestId", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Wallet = typeof wallets.$inferSelect;
export type WalletTransaction = typeof walletTransactions.$inferSelect;
export type PayidPurchase = typeof payidPurchases.$inferSelect;
export type PayidSubmission = typeof payidSubmissions.$inferSelect;
export type PayidReviewAction = typeof payidReviewActions.$inferSelect;
