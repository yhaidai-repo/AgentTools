import type { DevHubSettings } from "./DevHubSettings";

// A vault's saved DevHub settings as the backend writes them: empty or missing values follow the installation's default,
// and so does a null switch.
export type StoredDevHubSettings = Partial<Omit<DevHubSettings, "enabled">> & { enabled?: boolean | null };
