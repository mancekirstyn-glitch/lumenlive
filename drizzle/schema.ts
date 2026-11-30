import { index, int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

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

export const liveSessions = mysqlTable(
  "liveSessions",
  {
    id: int("id").autoincrement().primaryKey(),
    creatorId: int("creatorId").notNull(),
    sessionKey: varchar("sessionKey", { length: 64 }).notNull().unique(),
    creationRequestId: varchar("creationRequestId", { length: 64 }).unique(),
    title: varchar("title", { length: 160 }).notNull(),
    category: varchar("category", { length: 64 }).notNull(),
    status: mysqlEnum("status", [
      "created",
      "preparing",
      "ready",
      "live",
      "ending",
      "ended",
      "failed",
    ])
      .notNull()
      .default("created"),
    failureReason: varchar("failureReason", { length: 255 }),
    startedAt: timestamp("startedAt"),
    endedAt: timestamp("endedAt"),
    lastHeartbeatAt: timestamp("lastHeartbeatAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    creatorStatusIdx: index("liveSessions_creator_status_idx").on(
      table.creatorId,
      table.status
    ),
  })
);

export const liveBroadcasts = mysqlTable("liveBroadcasts", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("sessionId").notNull().unique(),
  provider: varchar("provider", { length: 64 }).notNull(),
  roomName: varchar("roomName", { length: 128 }).notNull().unique(),
  providerRoomId: varchar("providerRoomId", { length: 128 }),
  playbackUrl: varchar("playbackUrl", { length: 512 }),
  status: mysqlEnum("status", [
    "provisioning",
    "ready",
    "live",
    "ended",
    "failed",
  ])
    .notNull()
    .default("provisioning"),
  failureReason: varchar("failureReason", { length: 255 }),
  providerMetadata: text("providerMetadata"),
  startedAt: timestamp("startedAt"),
  endedAt: timestamp("endedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const liveSessionEvents = mysqlTable(
  "liveSessionEvents",
  {
    id: int("id").autoincrement().primaryKey(),
    sessionId: int("sessionId").notNull(),
    broadcastId: int("broadcastId"),
    actorUserId: int("actorUserId"),
    type: mysqlEnum("type", [
      "session_created",
      "broadcast_preparing",
      "broadcast_ready",
      "session_live",
      "session_ending",
      "session_ended",
      "session_failed",
      "broadcast_ended",
      "heartbeat",
    ]).notNull(),
    beforeStatus: varchar("beforeStatus", { length: 32 }),
    afterStatus: varchar("afterStatus", { length: 32 }).notNull(),
    requestId: varchar("requestId", { length: 64 }),
    metadata: text("metadata"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({
    sessionCreatedIdx: index("liveSessionEvents_session_created_idx").on(
      table.sessionId,
      table.createdAt
    ),
    requestScopeIdx: index("liveSessionEvents_request_scope_idx").on(
      table.sessionId,
      table.type,
      table.requestId
    ),
  })
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Wallet = typeof wallets.$inferSelect;
export type WalletTransaction = typeof walletTransactions.$inferSelect;
export type PayidPurchase = typeof payidPurchases.$inferSelect;
export type PayidSubmission = typeof payidSubmissions.$inferSelect;
export type PayidReviewAction = typeof payidReviewActions.$inferSelect;
export type LiveSession = typeof liveSessions.$inferSelect;
export type LiveBroadcast = typeof liveBroadcasts.$inferSelect;
export type LiveSessionEvent = typeof liveSessionEvents.$inferSelect;
