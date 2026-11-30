import { AccessToken, LiveKitAPI } from "livekit-server-sdk";
import type { CreateBroadcastInput, LiveStreamProvider, ParticipantTokenInput, ProviderBroadcast, ProviderToken } from "./provider";

export type LiveKitProviderConfig = {
  url: string;
  apiKey: string;
  apiSecret: string;
};

const DEFAULT_TOKEN_TTL_SECONDS = 60 * 60;

function apiHost(url: string) {
  return url.replace(/^wss:/i, "https:").replace(/^ws:/i, "http:").replace(/\/$/, "");
}

function assertConfig(config: LiveKitProviderConfig) {
  if (!config.url || !config.apiKey || !config.apiSecret) {
    throw new Error("LiveKit provider credentials are incomplete");
  }
}

function tokenFor(config: LiveKitProviderConfig, input: ParticipantTokenInput, canPublish: boolean): Promise<ProviderToken> {
  assertConfig(config);
  const expiresInSeconds = Math.max(60, input.ttlSeconds ?? DEFAULT_TOKEN_TTL_SECONDS);
  const accessToken = new AccessToken(config.apiKey, config.apiSecret, {
    identity: input.identity,
    name: input.displayName,
    ttl: expiresInSeconds,
  });
  accessToken.addGrant({
    roomJoin: true,
    room: input.roomName,
    canPublish,
    canSubscribe: true,
    canPublishData: true,
  });
  return accessToken.toJwt().then((token) => ({ provider: "livekit", token, expiresInSeconds }));
}

export class LiveKitProvider implements LiveStreamProvider {
  readonly name = "livekit";
  private readonly api: LiveKitAPI;
  private readonly config: LiveKitProviderConfig;

  constructor(config: LiveKitProviderConfig) {
    assertConfig(config);
    this.config = config;
    this.api = new LiveKitAPI({ host: apiHost(config.url), apiKey: config.apiKey, secret: config.apiSecret });
  }

  async createBroadcast(input: CreateBroadcastInput): Promise<ProviderBroadcast> {
    const metadata = JSON.stringify({
      sessionId: input.sessionId,
      title: input.title,
      category: input.category,
      provider: this.name,
    });
    const existing = (await this.api.room.listRooms([input.roomName]))[0];
    const room = existing ?? await this.api.room.createRoom({
      name: input.roomName,
      emptyTimeout: 10 * 60,
      departureTimeout: 30,
      maxParticipants: input.maxParticipants ?? 100,
      metadata,
    });

    if (existing && existing.metadata !== metadata) {
      await this.api.room.updateRoomMetadata(input.roomName, metadata);
    }

    return {
      provider: this.name,
      roomName: input.roomName,
      providerRoomId: room.sid,
      playbackUrl: this.config.url,
      status: "ready",
    };
  }

  createPublisherToken(input: ParticipantTokenInput): Promise<ProviderToken> {
    return tokenFor(this.config, input, true);
  }

  createViewerToken(input: ParticipantTokenInput): Promise<ProviderToken> {
    return tokenFor(this.config, input, false);
  }

  async endBroadcast(roomName: string): Promise<void> {
    try {
      await this.api.room.deleteRoom(roomName);
    } catch (error) {
      const message = error instanceof Error ? error.message.toLowerCase() : "";
      if (!message.includes("not found") && !message.includes("not_found")) throw error;
    }
  }
}
