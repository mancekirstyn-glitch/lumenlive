# LiveStreamProvider and LiveKit integration guide

This guide describes how Lumen Live connects its provider-neutral `LiveStreamProvider` contract to LiveKit. It covers server configuration, the TypeScript API, room lifecycle, token permissions, application session state, error handling, security, testing, and the browser handoff.

The implementation is server-side. LiveKit API credentials and the API secret never leave the backend. A browser should receive only a short-lived participant token and the public LiveKit connection URL.

## Implementation map

| Responsibility | Location | Purpose |
| --- | --- | --- |
| Provider contract | `server/live/provider.ts` | Keeps session code independent of LiveKit-specific APIs. |
| LiveKit adapter | `server/live/livekitProvider.ts` | Creates rooms, updates metadata, deletes rooms, and mints tokens. |
| Provider factory | `server/live/index.ts` | Lazily enables LiveKit when all three server secrets are present. |
| Session persistence | `server/db.ts` | Stores durable session and broadcast records and coordinates state transitions. |
| Protected application API | `server/routers.ts` | Exposes authenticated session lifecycle procedures through tRPC. |
| Unit tests | `server/live.provider.test.ts` | Verifies token claims, defaults, edge cases, and provider errors. |
| HTTP integration tests | `server/live.provider.integration.test.ts` | Exercises the real LiveKit SDK HTTP transport against a local Twirp-compatible mock. |

The adapter uses `livekit-server-sdk` version `2.20.1` through the package range declared in `package.json`.

## Configure LiveKit on the server

Create a LiveKit project or use a self-hosted LiveKit server. Copy its server URL, API key, and API secret into server-side environment variables:

```text
LIVEKIT_URL=wss://your-project.livekit.cloud
LIVEKIT_API_KEY=your-api-key
LIVEKIT_API_SECRET=your-api-secret
```

Use the `wss://` URL that LiveKit gives to clients. The adapter converts the WebSocket scheme to an HTTP scheme internally when it constructs the server API client:

```text
wss://your-project.livekit.cloud  ->  https://your-project.livekit.cloud
ws://127.0.0.1:7880               ->  http://127.0.0.1:7880
```

The adapter preserves the configured URL in the returned `ProviderBroadcast.playbackUrl` field. In the current code, that field is the LiveKit connection URL used by a client SDK. It is not an HLS or recorded-media URL.

Do not prefix these variables with `VITE_`, do not place them in browser configuration, and do not log them. The API secret grants backend control over rooms and can mint participant tokens.

The provider factory behaves as follows:

```ts
import { getLiveStreamProvider } from "./server/live";

const provider = getLiveStreamProvider();

if (!provider) {
  // LIVEKIT_URL, LIVEKIT_API_KEY, or LIVEKIT_API_SECRET is missing.
  // Keep the provider-dependent feature disabled.
}
```

The factory returns `null` when any credential is missing. This allows the application to start without LiveKit configured. It does not silently create a partially configured provider.

After changing environment variables, restart the server. The factory caches the provider instance after its first lookup.

## Provider contract

The provider-neutral contract is defined in `server/live/provider.ts`:

```ts
export type LiveBroadcastStatus = "ready" | "ended";

export type CreateBroadcastInput = {
  roomName: string;
  sessionId: string;
  title: string;
  category: string;
  maxParticipants?: number;
};

export type ProviderBroadcast = {
  provider: string;
  roomName: string;
  providerRoomId: string;
  playbackUrl: string;
  status: LiveBroadcastStatus;
};

export type ParticipantTokenInput = {
  roomName: string;
  identity: string;
  displayName?: string;
  ttlSeconds?: number;
};

export type ProviderToken = {
  provider: string;
  token: string;
  expiresInSeconds: number;
};

export interface LiveStreamProvider {
  readonly name: string;

  createBroadcast(input: CreateBroadcastInput): Promise<ProviderBroadcast>;
  createPublisherToken(input: ParticipantTokenInput): Promise<ProviderToken>;
  createViewerToken(input: ParticipantTokenInput): Promise<ProviderToken>;
  endBroadcast(roomName: string): Promise<void>;
}
```

The contract intentionally returns no API key, API secret, admin token, database connection, or provider-specific client object.

## Construct the LiveKit adapter directly

Use `LiveKitProvider` when a service needs direct access to the provider contract:

```ts
import { LiveKitProvider } from "./server/live/livekitProvider";

const provider = new LiveKitProvider({
  url: process.env.LIVEKIT_URL!,
  apiKey: process.env.LIVEKIT_API_KEY!,
  apiSecret: process.env.LIVEKIT_API_SECRET!,
});
```

The constructor validates all three values. An empty URL, API key, or API secret throws:

```text
LiveKit provider credentials are incomplete
```

Prefer `getLiveStreamProvider()` in application code so the missing-configuration behavior remains consistent.

## `createBroadcast`

### Signature

```ts
createBroadcast(input: CreateBroadcastInput): Promise<ProviderBroadcast>
```

### Input

| Field | Type | Required | Behavior |
| --- | --- | --- | --- |
| `roomName` | `string` | Yes | LiveKit room name used for list, create, metadata, and delete calls. |
| `sessionId` | `string` | Yes | Application session identifier stored in room metadata. |
| `title` | `string` | Yes | Stream title stored in room metadata. |
| `category` | `string` | Yes | Stream category stored in room metadata. |
| `maxParticipants` | `number` | No | LiveKit room limit. Defaults to `100`. |

### Behavior

The adapter first calls LiveKit `ListRooms` with the requested room name. If the room does not exist, it calls `CreateRoom` with:

```ts
{
  name: roomName,
  emptyTimeout: 600,
  departureTimeout: 30,
  maxParticipants: maxParticipants ?? 100,
  metadata: JSON.stringify({
    sessionId,
    title,
    category,
    provider: "livekit",
  }),
}
```

If the room already exists, the adapter reuses its `sid`. When the existing metadata differs from the current metadata, it calls `UpdateRoomMetadata` before returning.

This makes repeated preparation safe for the same room name and allows a retried request to refresh title or category metadata.

### Return value

Example:

```json
{
  "provider": "livekit",
  "roomName": "lumen-session-abc123",
  "providerRoomId": "RM_abc123",
  "playbackUrl": "wss://your-project.livekit.cloud",
  "status": "ready"
}
```

`providerRoomId` is the LiveKit room `sid`. `roomName` is the stable application/provider room name. Store both when persistence is available.

### Direct usage

```ts
const broadcast = await provider.createBroadcast({
  roomName: "lumen-session-abc123",
  sessionId: "42",
  title: "Friday studio",
  category: "Music",
  maxParticipants: 50,
});

console.log({
  roomName: broadcast.roomName,
  livekitRoomSid: broadcast.providerRoomId,
  livekitUrl: broadcast.playbackUrl,
});
```

The method propagates LiveKit SDK errors. Callers should not mark a database broadcast as ready until this promise resolves and the returned value has been persisted.

## `createPublisherToken`

### Signature

```ts
createPublisherToken(input: ParticipantTokenInput): Promise<ProviderToken>
```

The adapter creates a LiveKit `AccessToken` with these grants:

```ts
{
  roomJoin: true,
  room: input.roomName,
  canPublish: true,
  canSubscribe: true,
  canPublishData: true,
}
```

The token is scoped to one room and one identity. `displayName` becomes the LiveKit participant name when supplied.

```ts
const publisher = await provider.createPublisherToken({
  roomName: broadcast.roomName,
  identity: `creator-${creatorId}`,
  displayName: creatorDisplayName,
  ttlSeconds: 900,
});
```

Return value:

```json
{
  "provider": "livekit",
  "token": "<signed-jwt>",
  "expiresInSeconds": 900
}
```

The adapter defaults `ttlSeconds` to `3600`. Values below `60` seconds are clamped to `60` seconds. The current implementation does not cap values above one hour, so the caller should apply a product-specific maximum if longer-lived tokens are not appropriate.

Use this token only for the authorized creator or production participant. Do not reuse one creator token for multiple identities.

## `createViewerToken`

### Signature

```ts
createViewerToken(input: ParticipantTokenInput): Promise<ProviderToken>
```

Viewer tokens use the same room, identity, subscription, data, and TTL rules as publisher tokens, but set `canPublish` to `false`:

```ts
const viewer = await provider.createViewerToken({
  roomName: broadcast.roomName,
  identity: `viewer-${userId}`,
  displayName: viewerName,
  ttlSeconds: 900,
});
```

The resulting grants are equivalent to:

```ts
{
  roomJoin: true,
  room: roomName,
  canPublish: false,
  canSubscribe: true,
  canPublishData: true,
}
```

`canPublishData: true` permits LiveKit data messages. If viewers must not send data messages, the provider contract or adapter should be extended with a separate data permission policy before exposing viewer tokens.

## `endBroadcast`

### Signature

```ts
endBroadcast(roomName: string): Promise<void>
```

The adapter calls LiveKit `DeleteRoom`. LiveKit disconnects current room participants when the room is deleted.

A missing room is treated as success. The adapter recognizes errors whose messages contain `not found` or `not_found`, so repeated shutdown calls are idempotent:

```ts
await provider.endBroadcast(roomName);
await provider.endBroadcast(roomName); // also resolves
```

Other errors, including authorization failures and network failures, are rethrown. The caller must not convert those failures into a successful ended state without deciding how to reconcile the provider.

## LiveKit HTTP calls made by the adapter

The LiveKit SDK uses the Room Service Twirp API. Each request is an authenticated HTTP `POST` with JSON at a path under:

```text
/twirp/livekit.RoomService/<MethodName>
```

The adapter currently uses these methods:

| Adapter operation | LiveKit method | Body |
| --- | --- | --- |
| Check for existing room | `ListRooms` | `{ "names": [roomName] }` |
| Create missing room | `CreateRoom` | Room settings and metadata |
| Refresh metadata | `UpdateRoomMetadata` | `{ "room": roomName, "metadata": metadata }` |
| End room | `DeleteRoom` | `{ "room": roomName }` |

The SDK signs the request authorization header with the configured API key and secret. The mock integration test verifies the `Bearer` header, request paths, URL scheme normalization, and provider error propagation without contacting an external LiveKit service.

## Application session lifecycle

The application stores a durable session separately from the provider room. The normal lifecycle is:

```text
created -> preparing -> ready -> live -> ending -> ended
                     \-> failed
```

The session service in `server/db.ts` coordinates persistence and provider calls:

1. `createSession` inserts a local session in `created` state.
2. `prepareBroadcast` moves the session to `preparing`, calls `createBroadcast`, persists the provider room, and moves the session to `ready`.
3. `markLive` moves a ready session and its broadcast to `live`.
4. `endSession` moves the session to `ending`, calls `endBroadcast`, and persists `ended`.
5. Provider or persistence failures record a bounded `failureReason` and move the session or broadcast to `failed`.

Preparation is designed to tolerate retries. The database uses row locks, unique session/broadcast keys, and optional request IDs. If preparation creates a room but cannot persist the result, the error path attempts to delete the provider room so an orphan is not left behind.

The `liveSessionEvents` table records transitions such as `session_created`, `broadcast_preparing`, `broadcast_ready`, `session_live`, `session_ending`, `session_ended`, and `session_failed`.

## Current authenticated tRPC procedures

The application currently exposes these procedures under `live`:

| Procedure | Type | Input | Purpose |
| --- | --- | --- | --- |
| `live.mySessions` | Query | None | List up to 20 sessions owned by the authenticated creator. |
| `live.getSession` | Query | `{ sessionId: positive integer }` | Read one session owned by the authenticated creator. |
| `live.createSession` | Mutation | `{ title, category, requestId? }` | Create a durable local session. |
| `live.prepareBroadcast` | Mutation | `{ sessionId, requestId? }` | Provision or reuse the LiveKit room. |
| `live.markLive` | Mutation | `{ sessionId, requestId? }` | Mark a ready session as live. |
| `live.endSession` | Mutation | `{ sessionId, requestId? }` | Delete the room and mark the session ended. |

All procedures are protected. The server takes the creator ID from the authenticated session rather than accepting it from the browser.

Example client flow:

```ts
const created = await trpc.live.createSession.mutate({
  title: "Friday studio",
  category: "Music",
  requestId: crypto.randomUUID(),
});

const prepared = await trpc.live.prepareBroadcast.mutate({
  sessionId: created.session.id,
  requestId: crypto.randomUUID(),
});

await trpc.live.markLive.mutate({
  sessionId: prepared.session.id,
  requestId: crypto.randomUUID(),
});

// When the creator ends the stream:
await trpc.live.endSession.mutate({
  sessionId: prepared.session.id,
  requestId: crypto.randomUUID(),
});
```

Use a new UUID per logical operation. Reuse the same request ID when retrying the same operation after a timeout.

The current router does not expose `createPublisherToken` or `createViewerToken` procedures. Add protected server procedures before a browser can join a provider room. Those procedures should:

1. Authenticate the caller.
2. Load the requested session and broadcast from the database.
3. Enforce the caller's role and room access policy.
4. Derive the room name from the stored broadcast, not from an untrusted browser value.
5. Mint the shortest practical token TTL.
6. Return only the LiveKit connection URL and the signed participant token.

A recommended server-side procedure shape is:

```ts
const token = await provider.createViewerToken({
  roomName: broadcast.roomName,
  identity: `user-${ctx.user.id}`,
  displayName: ctx.user.name ?? undefined,
  ttlSeconds: 900,
});

return {
  url: broadcast.playbackUrl,
  token: token.token,
  expiresInSeconds: token.expiresInSeconds,
};
```

Do not return `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, the provider admin client, or an unrestricted room name to the browser.

## Browser handoff with `livekit-client`

After a backend token endpoint exists, a browser can connect with the LiveKit client SDK. The exact UI and capture flow are outside the provider adapter, but the boundary should look like this:

```ts
import { Room, RoomEvent } from "livekit-client";

const credentials = await getViewerCredentials(sessionId);
const room = new Room();

room.on(RoomEvent.TrackSubscribed, (track) => {
  // Attach the subscribed audio or video track to the viewer UI.
  const element = track.attach();
  document.querySelector("#stream")?.append(element);
});

await room.connect(credentials.url, credentials.token);
```

A creator uses the same client connection pattern with a publisher token and then enables local camera or microphone tracks through the client SDK. The provider adapter does not capture media and does not make a local browser preview public by itself. A room, a publisher token, and a client connection are required.

Handle token expiry by requesting a fresh token from the backend and reconnecting according to the LiveKit client SDK lifecycle. Never manufacture LiveKit JWTs in browser code.

## Error behavior and caller policy

| Condition | Adapter behavior | Application policy |
| --- | --- | --- |
| Missing URL, key, or secret | Constructor throws `LiveKit provider credentials are incomplete`. | Treat configuration as a deployment error. Do not start a partially configured provider. |
| Provider not configured | Factory returns `null`; session service reports provider unavailable. | Return a precondition error to the client and keep local non-provider features usable. |
| Room list/create failure | LiveKit SDK error propagates. | Keep the session failed and preserve the reason for diagnosis. |
| Existing room with stale metadata | Adapter updates metadata and returns the existing `sid`. | Persist the returned room record after the update succeeds. |
| Room missing during delete | Adapter resolves successfully. | Continue to finalize the local session as ended. |
| Permission denied during delete | Adapter rethrows. | Keep the session in a failure state or queue reconciliation; do not claim provider shutdown succeeded. |
| Database failure after room creation | Session service attempts provider cleanup. | Preserve the original error and monitor for orphan-room reconciliation. |
| Session already ended or ending | Session service rejects or returns the existing ended record based on the operation. | Make the UI operation idempotent and stop issuing new provider work. |

The router maps common service errors to tRPC errors. Missing configuration becomes `PRECONDITION_FAILED`, missing sessions become `NOT_FOUND`, invalid lifecycle transitions become `BAD_REQUEST`, and unexpected failures become `INTERNAL_SERVER_ERROR`.

Do not send raw provider errors or JWT contents to end users. Log an operation identifier, session ID, provider, and sanitized error class. Never log API secrets or full participant tokens.

## Testing

Install dependencies and run the complete test suite:

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm check
```

The current suite covers four test files and 21 tests. The LiveKit-specific tests are:

```bash
pnpm exec vitest run server/live.provider.test.ts server/live.provider.integration.test.ts
```

The integration test starts an ephemeral local HTTP server and implements the room-service methods used by the adapter. It validates requests with LiveKit's `TokenVerifier` using test-only credentials:

```text
integration-key
integration-secret
```

It verifies:

- `ws://` to `http://` API host normalization.
- `ListRooms`, `CreateRoom`, `UpdateRoomMetadata`, and `DeleteRoom` paths.
- Bearer authorization on every SDK request.
- Room creation and reuse.
- Metadata refresh for an existing room.
- Publisher and viewer JWT claims.
- Idempotent deletion of a missing room.
- Propagation of authorization failures.

The test does not require a LiveKit account, production credentials, or external network access. Keep those properties when adding more provider tests.

## Production checklist

Before enabling the integration in a deployed environment:

- Store `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` in the server secret manager.
- Confirm the server can reach the LiveKit API host over HTTPS.
- Confirm browser clients can reach the LiveKit URL over WSS and WebRTC connectivity is allowed by the deployment network.
- Expose only authenticated token-minting procedures.
- Scope every token to one room and one identity.
- Use separate publisher and viewer policies.
- Set a short token TTL and refresh tokens through the backend.
- Persist `providerRoomId`, `roomName`, and the connection URL after successful preparation.
- Reconcile rooms left behind after process crashes or database outages.
- Keep room metadata free of secrets, payment data, private messages, or unnecessary personal information.
- Monitor failed preparation and shutdown events.
- Test room deletion and reconnect behavior before a production launch.

## Adding another provider

Implement the same `LiveStreamProvider` methods in a new adapter and register it in the provider factory. Keep these application rules outside the provider:

- creator authorization;
- database transactions and row locks;
- session state transitions;
- retry request IDs;
- audit events;
- token endpoint authentication;
- UI media attachment.

The adapter should translate provider-specific room and token operations into the small contract. It should not own Lumen Live session records or accept browser-supplied provider secrets.

## References

- [LiveKit JavaScript server SDK](https://docs.livekit.io/reference/server-sdk-js/)
- [LiveKit Room Service API](https://docs.livekit.io/reference/other/roomservice-api/)
- [LiveKit participant token documentation](https://docs.livekit.io/frontends/authentication/tokens/)
- [LiveKit JavaScript client SDK](https://docs.livekit.io/reference/client-sdk-js/)
