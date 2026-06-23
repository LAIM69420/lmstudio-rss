import { createConfigSchematics } from "@lmstudio/sdk";

export function buildConfigSchematics() {
  return createConfigSchematics()
    .field("subscriptionsFile", "string", {}, "./.lmstudio-rss-subscriptions.json")
    .field("maxEntries", "numeric", { int: true, min: 5, max: 100 }, 20)
    .field("timeoutMs", "numeric", { int: true, min: 2000, max: 30000 }, 10000)
    .build();
}
