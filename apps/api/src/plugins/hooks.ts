import { HookBus } from "@shopg41/plugins";

/**
 * Single process-wide hook bus. Kept in its own module so hosts (e.g. auth
 * signup) can emit without importing the plugin registry (avoids cycles).
 */
export const hookBus = new HookBus();
