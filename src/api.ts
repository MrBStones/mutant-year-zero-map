import { treaty } from "@elysia/eden";
import type { App as Api } from "../server/app";

declare const __ATLAS_API_PORT__: string;

export const client = treaty<Api>(location.origin).api.zones;
// Direct upgrades avoid Bun's Node HTTP upgrade proxy in the Vite development server.
const liveOrigin = new URL(location.origin);
if (import.meta.env.DEV) liveOrigin.port = __ATLAS_API_PORT__;
export const liveClient = treaty<Api>(liveOrigin.origin).api.zones;

export function errorMessage(error: unknown, fallback: string) {
  const value = (error as { value?: { message?: unknown } } | null)?.value;
  return typeof value?.message === "string" && value.message.length < 220 ? value.message : fallback;
}
