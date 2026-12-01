import { afterEach, describe, expect, it, vi } from "vitest";
import { TokenVerifier } from "livekit-server-sdk";
import {
  getLiveStreamProvider,
  resetLiveStreamProviderForTests,
} from "./live";
import { LiveKitProvider } from "./live/livekitProvider";

type TestProviderApi = {
  room: {
    listRooms: ReturnType<typeof vi.fn>;
    createRoom: ReturnType<typeof vi.fn>;
    updateRoomMetadata: ReturnType<typeof vi.fn>;
    deleteRoom: ReturnType<typeof vi.fn>;
  };
};

function apiFor(provider: LiveKitProvider) {
  return (provider as unknown as { api: TestProviderApi }).api;
}

describe("LiveKit provider adapter", () => {
  const provider = new LiveKitProvider({
    url: "wss://demo.livekit.cloud/",
    apiKey: "test-key",
    apiSecret: "test-secret",
  });
  const verifier = new TokenVerifier("test-key", "test-secret");

  afterEach(() => {
    vi.restoreAllMocks();
    resetLiveStreamProviderForTests();
  });

  it("creates a publisher token scoped to one room", async () => {
    const result = await provider.createPublisherToken({
      roomName: "room-123",
      identity: "creator-7",
      displayName: "Creator",
    });
    const claims = await verifier.verify(result.token);

    expect(result.provider).toBe("livekit");
    expect(result.expiresInSeconds).toBe(3600);
    expect(claims.sub).toBe("creator-7");
    expect(claims.video).toMatchObject({
      room: "room-123",
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
    });
  });

  it("creates a subscribe-only viewer token", async () => {
    const result = await provider.createViewerToken({
      roomName: "room-123",
      identity: "viewer-9",
      ttlSeconds: 900,
    });
    const claims = await verifier.verify(result.token);

    expect(result.expiresInSeconds).toBe(900);
    expect(claims.sub).toBe("viewer-9");
    expect(claims.video).toMatchObject({
      room: "room-123",
      roomJoin: true,
      canPublish: false,
      canSubscribe: true,
    });
  });

  it.each([
    [{ url: "", apiKey: "key", apiSecret: "secret" }],
    [{ url: "wss://demo.livekit.cloud", apiKey: "", apiSecret: "secret" }],
    [{ url: "wss://demo.livekit.cloud", apiKey: "key", apiSecret: "" }],
  ])("rejects incomplete provider configuration: %j", config => {
    expect(() => new LiveKitProvider(config)).toThrow(
      "LiveKit provider credentials are incomplete"
    );
  });

  it("clamps token TTLs below one minute to the provider minimum", async () => {
    const result = await provider.createViewerToken({
      roomName: "room-ttl",
      identity: "viewer-short",
      ttlSeconds: 1,
    });

    expect(result.expiresInSeconds).toBe(60);
  });

  it("reuses an existing room and updates stale metadata", async () => {
    const api = apiFor(provider);
    api.room.listRooms = vi.fn().mockResolvedValue([
      { sid: "RM_existing", metadata: '{"old":true}' },
    ]);
    api.room.updateRoomMetadata = vi.fn().mockResolvedValue(undefined);

    const result = await provider.createBroadcast({
      roomName: "room-existing",
      sessionId: "session-1",
      title: "Fresh title",
      category: "Music",
    });

    expect(result).toMatchObject({
      provider: "livekit",
      roomName: "room-existing",
      providerRoomId: "RM_existing",
      playbackUrl: "wss://demo.livekit.cloud/",
      status: "ready",
    });
    expect(api.room.updateRoomMetadata).toHaveBeenCalledOnce();
    expect(api.room.updateRoomMetadata.mock.calls[0][0]).toBe("room-existing");
  });

  it("creates a room with bounded defaults when no room exists", async () => {
    const api = apiFor(provider);
    api.room.listRooms = vi.fn().mockResolvedValue([]);
    api.room.createRoom = vi.fn().mockResolvedValue({ sid: "RM_new" });

    const result = await provider.createBroadcast({
      roomName: "room-new",
      sessionId: "session-2",
      title: "New room",
      category: "Talk",
      maxParticipants: 25,
    });

    expect(result.providerRoomId).toBe("RM_new");
    expect(api.room.createRoom).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "room-new",
        emptyTimeout: 600,
        departureTimeout: 30,
        maxParticipants: 25,
      })
    );
  });

  it("propagates provider errors while creating a broadcast", async () => {
    const api = apiFor(provider);
    api.room.listRooms = vi
      .fn()
      .mockRejectedValue(new Error("LiveKit unavailable"));

    await expect(
      provider.createBroadcast({
        roomName: "room-error",
        sessionId: "session-error",
        title: "Error room",
        category: "Talk",
      })
    ).rejects.toThrow("LiveKit unavailable");
  });

  it("treats a missing room as an idempotent shutdown", async () => {
    const api = apiFor(provider);
    api.room.deleteRoom = vi
      .fn()
      .mockRejectedValue(new Error("room not found"));

    await expect(provider.endBroadcast("room-gone")).resolves.toBeUndefined();
  });

  it("propagates non-not-found shutdown errors", async () => {
    const api = apiFor(provider);
    api.room.deleteRoom = vi
      .fn()
      .mockRejectedValue(new Error("LiveKit permission denied"));

    await expect(provider.endBroadcast("room-denied")).rejects.toThrow(
      "LiveKit permission denied"
    );
  });

  it("keeps the provider disabled when server credentials are absent", () => {
    const previous = {
      url: process.env.LIVEKIT_URL,
      apiKey: process.env.LIVEKIT_API_KEY,
      apiSecret: process.env.LIVEKIT_API_SECRET,
    };
    delete process.env.LIVEKIT_URL;
    delete process.env.LIVEKIT_API_KEY;
    delete process.env.LIVEKIT_API_SECRET;
    resetLiveStreamProviderForTests();

    try {
      expect(getLiveStreamProvider()).toBeNull();
    } finally {
      if (previous.url === undefined) delete process.env.LIVEKIT_URL;
      else process.env.LIVEKIT_URL = previous.url;
      if (previous.apiKey === undefined) delete process.env.LIVEKIT_API_KEY;
      else process.env.LIVEKIT_API_KEY = previous.apiKey;
      if (previous.apiSecret === undefined) delete process.env.LIVEKIT_API_SECRET;
      else process.env.LIVEKIT_API_SECRET = previous.apiSecret;
    }
  });
});
