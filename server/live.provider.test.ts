import { describe, expect, it } from "vitest";
import { TokenVerifier } from "livekit-server-sdk";
import { LiveKitProvider } from "./live/livekitProvider";

describe("LiveKit provider adapter", () => {
  const provider = new LiveKitProvider({
    url: "wss://demo.livekit.cloud",
    apiKey: "test-key",
    apiSecret: "test-secret",
  });
  const verifier = new TokenVerifier("test-key", "test-secret");

  it("creates a publisher token scoped to one room", async () => {
    const result = await provider.createPublisherToken({ roomName: "room-123", identity: "creator-7", displayName: "Creator" });
    const claims = await verifier.verify(result.token);

    expect(result.provider).toBe("livekit");
    expect(result.expiresInSeconds).toBe(3600);
    expect(claims.sub).toBe("creator-7");
    expect(claims.video).toMatchObject({ room: "room-123", roomJoin: true, canPublish: true, canSubscribe: true });
  });

  it("creates a subscribe-only viewer token", async () => {
    const result = await provider.createViewerToken({ roomName: "room-123", identity: "viewer-9", ttlSeconds: 900 });
    const claims = await verifier.verify(result.token);

    expect(result.expiresInSeconds).toBe(900);
    expect(claims.sub).toBe("viewer-9");
    expect(claims.video).toMatchObject({ room: "room-123", roomJoin: true, canPublish: false, canSubscribe: true });
  });
});
