# Lumen Live streaming provider adapter

## Provider choice

Lumen Live uses [LiveKit Cloud](https://docs.livekit.io/reference/server-sdk-js/) as the first concrete provider. The provider gives the application a WebRTC room, backend room management, and signed participant tokens. The application keeps provider-specific code behind `LiveStreamProvider` so a different provider can be added without changing session or room business logic.

LiveKit's Node SDK exposes `LiveKitAPI.room` for room management and `AccessToken.toJwt()` for token generation. The API key and secret are backend credentials and must never be sent to the browser. The browser receives only a short-lived publisher or viewer token.

## Adapter contract

`server/live/provider.ts` defines four provider operations:

- `createBroadcast`: creates or reuses a provider room and returns its opaque provider room ID and playback URL.
- `createPublisherToken`: mints a room-scoped token with publish and subscribe permissions.
- `createViewerToken`: mints a room-scoped token with subscribe-only permissions.
- `endBroadcast`: ends the provider room idempotently.

The contract deliberately does not expose API keys, API secrets, provider admin tokens, or database records. It returns only values needed by the session service and authorized clients.

## LiveKit implementation

`server/live/livekitProvider.ts` uses `LiveKitAPI` with the server-only `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` values. It creates rooms with bounded empty/departure timeouts and stores only non-sensitive session metadata. Publisher and viewer tokens default to one hour and are limited to the requested room.

`server/live/index.ts` lazily constructs the provider. When the three environment values are absent, it returns `null` rather than failing application startup. This keeps the current local browser-capture studio usable while provider credentials are not configured.

## Configuration

Configure these as server-side project secrets, not Vite/browser variables:

```text
LIVEKIT_URL=wss://your-project.livekit.cloud
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
```

The current checkpoint does not request or store these values. When configured, protected creator procedures call `getLiveStreamProvider()`, persist the provider room ID and playback URL in `liveBroadcasts`, and record session transitions in the append-only `liveSessionEvents` ledger. Provider tokens, webhook reconciliation, and browser playback remain a later integration stage.

## Sources

[1]: https://docs.livekit.io/reference/server-sdk-js/ "LiveKit JS Server SDK reference"
[2]: https://docs.livekit.io/reference/other/roomservice-api/ "LiveKit Room Service API reference"
