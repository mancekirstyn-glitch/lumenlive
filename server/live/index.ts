import { ENV } from "../_core/env";
import { LiveKitProvider } from "./livekitProvider";
import type { LiveStreamProvider } from "./provider";

let provider: LiveStreamProvider | null | undefined;

export function getLiveStreamProvider(): LiveStreamProvider | null {
  if (provider !== undefined) return provider;
  if (ENV.liveKitUrl && ENV.liveKitApiKey && ENV.liveKitApiSecret) {
    provider = new LiveKitProvider({
      url: ENV.liveKitUrl,
      apiKey: ENV.liveKitApiKey,
      apiSecret: ENV.liveKitApiSecret,
    });
  } else {
    provider = null;
  }
  return provider;
}

export function resetLiveStreamProviderForTests() {
  provider = undefined;
}

export * from "./provider";
export { LiveKitProvider } from "./livekitProvider";
