import { COOKIE_NAME } from "@shared/const";
import { PAYID_TOKEN_PACKS } from "@shared/payments";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createPayidPurchase, createTip, getPayidPurchasesForAdmin, getPayidPurchasesForUser, getPayidRecipient, getRecentTips, getWalletSummary, InsufficientTokensError, reviewPayidPurchase } from "./db";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";

const LIVE_ROOM_CATALOG = {
  mira: { id: "mira", roomId: "mira", name: "Mira Sol" },
  aiko: { id: "aiko", roomId: "aiko", name: "Aiko Room" },
  noah: { id: "noah", roomId: "noah", name: "Noah Venn" },
  sora: { id: "sora", roomId: "sora", name: "Sora Signal" },
  elias: { id: "elias", roomId: "elias", name: "Elias North" },
  lena: { id: "lena", roomId: "lena", name: "Lena & Light" },
  remy: { id: "remy", roomId: "remy", name: "Remy Afterdark" },
  juniper: { id: "juniper", roomId: "juniper", name: "Juniper FM" },
} as const;

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  wallet: router({
    summary: protectedProcedure.query(({ ctx }) => getWalletSummary(ctx.user.id)),
    payidCatalog: publicProcedure.query(() => ({ packs: PAYID_TOKEN_PACKS, recipient: getPayidRecipient() })),
    myPayidOrders: protectedProcedure.query(({ ctx }) => getPayidPurchasesForUser(ctx.user.id)),
    createPayidOrder: protectedProcedure
      .input(z.object({ packId: z.enum(["spark", "orbit", "nebula"]) }))
      .mutation(async ({ ctx, input }) => {
        if (!getPayidRecipient()) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayID recipient is not configured yet." });
        }
        return createPayidPurchase(ctx.user.id, input.packId);
      }),
    recentTips: publicProcedure
      .input(z.object({ roomId: z.string().min(1).max(64) }))
      .query(({ input }) => {
        if (!Object.values(LIVE_ROOM_CATALOG).some((room) => room.roomId === input.roomId)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That room is not available." });
        }
        return getRecentTips(input.roomId);
      }),
    tip: protectedProcedure
      .input(z.object({
        amount: z.number().int().min(1).max(1000),
        creatorId: z.string().min(1).max(64),
        roomId: z.string().min(1).max(64),
        idempotencyKey: z.string().uuid(),
      }))
      .mutation(async ({ ctx, input }) => {
        const creator = LIVE_ROOM_CATALOG[input.creatorId as keyof typeof LIVE_ROOM_CATALOG];
        if (!creator || creator.roomId !== input.roomId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That creator room is not available." });
        }
        try {
          return await createTip({ userId: ctx.user.id, amount: input.amount, creatorId: creator.id, creatorName: creator.name, roomId: creator.roomId, idempotencyKey: input.idempotencyKey });
        } catch (error) {
          if (error instanceof InsufficientTokensError) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "You need more tokens for that tip." });
          }
          throw error;
        }
      }),
  }),
  admin: router({
    payidOrders: adminProcedure.query(() => getPayidPurchasesForAdmin()),
    reviewPayidOrder: adminProcedure
      .input(z.object({ orderId: z.number().int().positive(), decision: z.enum(["approved", "rejected"]) }))
      .mutation(({ ctx, input }) => reviewPayidPurchase({ orderId: input.orderId, reviewerId: ctx.user.id, decision: input.decision })),
  }),
});

export type AppRouter = typeof appRouter;
