import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TokenVerifier } from "livekit-server-sdk";
import { LiveKitProvider } from "./live/livekitProvider";

type MockRoom = {
  sid: string;
  name: string;
  metadata: string;
};

type MockLiveKit = {
  server: Server;
  url: string;
  requests: Array<{
    method: string;
    path: string;
    body: Record<string, unknown>;
    authorization: string | undefined;
  }>;
  rooms: Map<string, MockRoom>;
};

const API_KEY = "integration-key";
const API_SECRET = "integration-secret";

function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", chunk => {
      body += chunk;
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

function sendJson(response: ServerResponse, status: number, body: Record<string, unknown>) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function createMockLiveKit(): Promise<MockLiveKit> {
  const requests: MockLiveKit["requests"] = [];
  const rooms = new Map<string, MockRoom>();
  const verifier = new TokenVerifier(API_KEY, API_SECRET);

  const server = createServer(async (request, response) => {
    try {
      const body = await readJson(request);
      const path = request.url ?? "";
      requests.push({
        method: request.method ?? "",
        path,
        body,
        authorization: request.headers.authorization,
      });

      if (!request.headers.authorization?.startsWith("Bearer ")) {
        sendJson(response, 401, { msg: "missing authorization", code: "unauthenticated" });
        return;
      }
      await verifier.verify(request.headers.authorization.slice("Bearer ".length));

      if (request.method !== "POST" || !path.startsWith("/twirp/livekit.RoomService/")) {
        sendJson(response, 404, { msg: "route not found", code: "not_found" });
        return;
      }

      const method = path.split("/").pop();
      if (method === "ListRooms") {
        const names = Array.isArray(body.names) ? body.names : [];
        const selected = names.length
          ? [...rooms.values()].filter(room => names.includes(room.name))
          : [...rooms.values()];
        sendJson(response, 200, { rooms: selected });
        return;
      }

      if (method === "CreateRoom") {
        const name = String(body.name ?? "");
        const room: MockRoom = {
          sid: `RM_${name}`,
          name,
          metadata: String(body.metadata ?? ""),
        };
        rooms.set(name, room);
        sendJson(response, 200, room);
        return;
      }

      if (method === "UpdateRoomMetadata") {
        const name = String(body.room ?? "");
        const room = rooms.get(name);
        if (!room) {
          sendJson(response, 404, { msg: "room not found", code: "not_found" });
          return;
        }
        room.metadata = String(body.metadata ?? "");
        sendJson(response, 200, room);
        return;
      }

      if (method === "DeleteRoom") {
        const name = String(body.room ?? "");
        if (!rooms.delete(name)) {
          sendJson(response, 404, { msg: "room not found", code: "not_found" });
          return;
        }
        sendJson(response, 200, {});
        return;
      }

      sendJson(response, 404, { msg: "method not found", code: "not_found" });
    } catch (error) {
      sendJson(response, 401, {
        msg: error instanceof Error ? error.message : "invalid request",
        code: "unauthenticated",
      });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Mock LiveKit server did not start");

  return {
    server,
    url: `ws://127.0.0.1:${address.port}`,
    requests,
    rooms,
  };
}

describe("LiveKit provider integration against a mock LiveKit server", () => {
  let mock: MockLiveKit;
  let provider: LiveKitProvider;

  beforeAll(async () => {
    mock = await createMockLiveKit();
    provider = new LiveKitProvider({ url: mock.url, apiKey: API_KEY, apiSecret: API_SECRET });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => mock.server.close(error => (error ? reject(error) : resolve())));
  });

  it("creates, reuses, updates, tokenizes, and shuts down a broadcast over HTTP", async () => {
    const first = await provider.createBroadcast({
      roomName: "integration-room",
      sessionId: "integration-session",
      title: "Integration stream",
      category: "Music",
    });

    expect(first).toMatchObject({
      provider: "livekit",
      roomName: "integration-room",
      providerRoomId: "RM_integration-room",
      playbackUrl: mock.url,
      status: "ready",
    });
    expect(mock.rooms.get("integration-room")?.metadata).toContain("Integration stream");

    const second = await provider.createBroadcast({
      roomName: "integration-room",
      sessionId: "integration-session",
      title: "Updated integration stream",
      category: "Talk",
    });
    expect(second.providerRoomId).toBe(first.providerRoomId);
    expect(mock.rooms.get("integration-room")?.metadata).toContain("Updated integration stream");

    const publisher = await provider.createPublisherToken({
      roomName: "integration-room",
      identity: "creator-integration",
      ttlSeconds: 120,
    });
    const viewer = await provider.createViewerToken({
      roomName: "integration-room",
      identity: "viewer-integration",
      ttlSeconds: 120,
    });
    const tokenVerifier = new TokenVerifier(API_KEY, API_SECRET);
    const publisherClaims = await tokenVerifier.verify(publisher.token);
    const viewerClaims = await tokenVerifier.verify(viewer.token);
    expect(publisherClaims.video).toMatchObject({ room: "integration-room", canPublish: true });
    expect(viewerClaims.video).toMatchObject({ room: "integration-room", canPublish: false, canSubscribe: true });

    await provider.endBroadcast("integration-room");
    expect(mock.rooms.has("integration-room")).toBe(false);
    await expect(provider.endBroadcast("integration-room")).resolves.toBeUndefined();

    expect(mock.requests.map(request => request.path)).toEqual([
      "/twirp/livekit.RoomService/ListRooms",
      "/twirp/livekit.RoomService/CreateRoom",
      "/twirp/livekit.RoomService/ListRooms",
      "/twirp/livekit.RoomService/UpdateRoomMetadata",
      "/twirp/livekit.RoomService/DeleteRoom",
      "/twirp/livekit.RoomService/DeleteRoom",
    ]);
    expect(mock.requests.every(request => request.authorization?.startsWith("Bearer "))).toBe(true);
  });

  it("surfaces mock provider authorization failures", async () => {
    const unauthorizedProvider = new LiveKitProvider({
      url: mock.url,
      apiKey: "wrong-key",
      apiSecret: "wrong-secret",
    });

    await expect(
      unauthorizedProvider.createBroadcast({
        roomName: "unauthorized-room",
        sessionId: "unauthorized-session",
        title: "Unauthorized stream",
        category: "Test",
      })
    ).rejects.toThrow();
  });
});
