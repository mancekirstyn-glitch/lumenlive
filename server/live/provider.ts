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

export class LiveProviderUnavailableError extends Error {
  constructor(message = "Live streaming is not configured") {
    super(message);
    this.name = "LiveProviderUnavailableError";
  }
}
