import { createServiceHost } from "@openchamber/sdk";
import type { QuotaEventTopic } from "../core/events.ts";

export type ServiceEventEmitter = (topic: QuotaEventTopic) => void;

/**
 * Push state changes to open extension frames through the host callback
 * listener. Without the callback environment (for example a manual launch)
 * the service still serves polling clients, so emits become no-ops.
 */
export const createServiceEventEmitter = (
  env: NodeJS.ProcessEnv = process.env,
): ServiceEventEmitter => {
  if (!env.OPENCHAMBER_HOST_CALLBACK_URL || !env.OPENCHAMBER_SERVICE_TOKEN) {
    return () => undefined;
  }
  const host = createServiceHost({ env });
  return (topic) => {
    // Hosts may refuse an emit when no frame is open or after a policy change.
    // Polling remains the fallback, so delivery failures are intentionally quiet.
    void host.emit(topic).catch(() => undefined);
  };
};
