# Durable live-session persistence

## Design movement

- **Operational ledger** (0.06): model creator sessions, provider broadcasts, and immutable lifecycle events as a compact backend ledger.
- **Room-first domain** (0.04): make provider rooms the primary domain object and derive creator state from them.
- **Event-sourced core** (0.08): make events the only source of truth and project all current state from the event stream.

## Chosen direction: operational ledger

Lumen Live keeps current session and broadcast state in durable tables for fast authorization and reads, while recording every accepted lifecycle transition in an append-only event table. The application owns session identity and lifecycle; LiveStreamProvider owns provider-room creation and shutdown. A provider outage must not erase the session record or silently claim that a broadcast is live.

## Core principles

- Creator ownership is checked in every protected session operation.
- Database state transitions are transactionally serialized with row locks.
- Provider calls happen outside database transactions; results are committed only after the provider responds.
- Creation and end operations accept request IDs so retries are idempotent.
- Provider secrets never enter the schema, router output, logs, or client code.

## State model

- Session: `created -> preparing -> ready -> live -> ending -> ended`; provider or preparation failures use `failed` and can be retried from the creator flow.
- Broadcast: `provisioning -> ready -> live -> ended`; provider errors use `failed`.
- `liveSessionEvents` is append-only and records actor, transition, request ID, and compact JSON metadata.

## Project structure

- `drizzle/schema.ts`: `liveSessions`, `liveBroadcasts`, and `liveSessionEvents` tables plus inferred types.
- `drizzle/<generated migration>.sql`: additive MySQL DDL for the durable live tables and indexes.
- `server/db.ts`: transaction-backed create, prepare, publish-state, end, read, and failure operations.
- `server/routers.ts`: protected creator procedures for session creation, provider preparation, publishing state, lookup, and ending.
- `server/live/*`: existing provider-neutral adapter and LiveKit implementation remain the only provider-specific integration.
- `TODO.md`: records that durable records and creator lifecycle procedures are complete while token endpoints and viewer playback remain open.

## Delivery boundary

This stage persists and authorizes the creator lifecycle but does not mint provider tokens, verify webhooks, or connect browser playback. Those are the next integration layer once the session records are in place.
