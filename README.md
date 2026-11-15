# lmstudio-rss

RSS/Atom reader: subscribe, fetch entries, search within feeds.

| | |
|---|---|
| Type | tools |
| Tools | 5 |
| Version | 1.0.0 |

## Tools

| Tool | What it does |
|---|---|
| `rss_fetch` | Fetch entries |
| `rss_list` | List subscriptions |
| `rss_search` | Search entries |
| `rss_subscribe` | Add a feed |
| `rss_unsubscribe` | Remove a feed |

## Requirements

| Requirement | Detail |
|---|---|
| Network | Outbound HTTP(S) to each feed URL |

## Configuration

`subscriptionsFile`, `maxEntries`, `timeoutMs`.

Configured in LM Studio under Integrations → lmstudio-rss; field definitions live in `src/configSchematics.ts`.

## Privileged surface

Fetches arbitrary URLs supplied by the model or by you, which is a server-side request vector: an internal address is reachable if the plugin host can reach it. Feed content is untrusted text and goes straight into the transcript.

## Failure modes

| Symptom | Cause |
|---|---|
| Empty feed | Wrong URL, or the feed requires auth |
| Timeouts | Slow origin; raise `timeoutMs` |

## Example prompts

- "Subscribe to this feed and summarise today's posts."
- "Search my feeds for 'Vulkan'."

## Development

```bash
npm install    # also runs `lms dev --install`
npm run build  # tsc
```

## Status

| Item | State |
|---|---|
| Compiles | verified with `tsc --noEmit` against the current toolchain |
| Tests | none — no smoke harness in this repo yet |
| Verified against | LM Studio 0.4.28 |
| Known gaps | no behavioural tests; docs written from source review |

## License

MIT
