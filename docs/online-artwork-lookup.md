# Online artwork lookup

Status: planned for a later release, not implemented. Design recorded 2026-11-30.
The next major release and its companion public demo exclude online artwork lookup
and game-provider downloads. GOG installer downloads require a separate future design.

## Purpose and boundaries

Offer an optional way to find cover artwork without changing game folders or
requiring online services for ordinary library use. The master switch is off on
new installations, upgrades, and fresh backup restores. Enabling it alone does
not submit the whole library: the initial implementation uses explicit per-game
search and selection. Automatic or bulk lookup needs a later design review.

Call the feature **Online artwork lookup**. Do not introduce an "external artwork
cache" feature or separate cache toggle: reuse the existing application-data
artwork storage and cover-serving design, extending it with provider provenance
and bounded lookup records. Existing uploaded covers and network-folder cover
caching already solve other storage needs and must retain their behavior.

## Provider selection

Prefer documented, supported APIs that do not require account creation, then
account/key-based integrations. This is an integration priority rule, not a claim
that any known provider is account-free. Do not scrape websites or introduce a
keyless proxy to bypass a provider's authentication or limits. Ship no shared API
key. Operators supply their own credentials only for providers they enable.

The [provider research](artwork-provider-research.md) records primary sources and
unresolved terms. Current candidates all require account-backed credentials:

| Candidate | Requirements and constraints | Admission decision |
| --- | --- | --- |
| IGDB | Twitch application credentials and server-side OAuth; documented 4 requests/second and 8 concurrent requests | Lower priority due to account setup; evaluate as an initial authenticated adapter because documented caching support and limits are available |
| SteamGridDB | Account-generated bearer key; numeric quotas and cache/redistribution rules not verified | Lower priority; obtain authoritative limits and usage terms before enabling an adapter |
| RAWG | Account/API key; current pricing/terms list 20,000 free requests/month, with conflicting use wording and unresolved cache permission | Lower priority; resolve terms, attribution, and storage permission before enabling an adapter |

An adapter must declare authentication, permitted API/image hosts, rate and quota
policy, cache retention, attribution, and export restrictions. Unknown limits do
not mean unlimited access. Recheck official documentation before implementing or
shipping each provider. API access is not a blanket license for hosted artwork.

## Settings and interaction

Add a compact **Online Artwork** subsection under Advanced Settings, within Shelf
Management. Include the master enable switch, selected provider, masked/write-only
credential controls, connection status, required attribution/terms links, and a
plain explanation that search text and network address become visible to that
provider. Never send library paths, file listings, source credentials, or profile
details. Show the actual title query before submitting it.

Manage this server-wide feature with the existing server-settings permissions,
owner/member certificate rules, and Family Controls gates; membership alone must
not permit external requests. Lookup and applying covers also require existing
game visibility and cover-edit authority. Enforce every gate on the server.

An authorized user opens Find artwork in the cover editor, submits a title query,
reviews candidates, then chooses one. Search requests are explicit and debounced;
typing, rendering cards, sorting, refreshing libraries, and reopening the dialog
must not trigger provider calls. Ambiguous matches require selection. A provider
error leaves existing covers intact and offers a clear local fallback.

Turning the feature off cancels queued work, prevents new calls, and cancels
active calls best-effort. Already transmitted requests cannot be recalled.
Previously accepted local artwork remains usable where provider terms permit.
Credential removal must not silently switch providers or start fallback requests.

## Enforced request policy

All outbound API, authentication, thumbnail, and artwork transfers go through one
backend scheduler. No direct browser-to-provider fetches, unmetered connectivity
tests, alternate retry path, or generic URL proxy. Count every outbound attempt,
including failures and retries. Deduplicate identical in-flight work across
profiles and browsers and bound pending jobs to 100; reject excess work clearly.

Proposed built-in ceilings for the first implementation:

- At most one outbound request at a time across online artwork providers, with
  at least one second between request starts and no burst allowance.
- At most 500 outbound attempts per provider in a rolling 24-hour window and
  5,000 per provider in a rolling 30-day window, including artwork downloads.
- Apply any stricter documented provider/account quota, concurrency limit,
  response header, or cooldown. Never raise a provider limit to these ceilings.
- On HTTP 429, honor Retry-After (seconds or date) and other documented reset
  times. Without a usable reset, pause that provider for at least 15 minutes.
  Schedule retries after the longest applicable wait; never fail over to evade
  a quota or rotate keys/IPs.
- Retry transient transport/5xx failures at most twice with exponential delay
  and jitter, still consuming the same budget. Stop on invalid credentials or
  permission failures; do not repeatedly refresh a rejected OAuth credential.

These numbers are GameShelf's proposed conservative ceilings, not representations
of provider entitlements. Encode them in reviewed source constants. No UI,
environment variable, command-line option, HTTP field, backup restore, or debug
mode may raise or disable them. Lower budgets and longer pauses may be allowed.
Changing the built-in ceilings requires editing the source and rebuilding.

Persist attempts, next-allowed time, and provider cooldowns atomically under the
original data mount before dispatch. Key accounting by provider, not credential,
profile, or chosen saved-data subdirectory. Restart, credential replacement,
cache clearing, and application restore/reset/wipe must not reset that ledger.
Fail closed for online lookup if persistence fails or accounting is corrupted;
ordinary offline use continues. Detect clock rollback and pause rather than
granting new credit. Prevent two processes sharing a ledger from independently
spending it. Separate installations or deliberate host-level state deletion
cannot be controlled by an application-local limiter; provider limits remain
authoritative, especially when credentials are shared.

## Local reuse and artwork precedence

Store successful lookup records, provider IDs, source/credit links, timestamps,
and selected images outside read-only game mounts. Use a provider-qualified key
so different providers never share provenance accidentally. Extend the existing
storage/serving abstraction; do not put provider images into the uploaded-cover
namespace in a way that loses their source or overwrites manual covers.

Explicit uploaded/edited or selected local artwork takes precedence over provider
results, followed by detected folder art, then a previously accepted provider
cover, then the placeholder. The user may explicitly replace artwork in the cover
editor; background work never replaces a deliberate choice. Preserve current
per-game fit/transform behavior and source-aware reset behavior.

Where provider rules allow, reuse searches for 7 days and no-match results for
24 hours; cache clearing and explicit Retry still use the scheduler and budgets.
Retain selected images locally only as permitted by that adapter's terms. Bound
temporary previews/lookup records to 100 MB total with LRU eviction; accepted
covers follow existing artwork storage rules and are not transient previews.
Expired records must not provoke requests just by opening a shelf. Revalidate
only after an authorized lookup, using conditional requests where supported.

Serve retained artwork locally for offline use. Keep provider attribution visible
where required, including cover details and any required page-level credit.
Exclude credentials and accounting state from normal application backups. Export
provider artwork only if redistribution is permitted; otherwise omit it with an
explanation. Do not promise that every provider cover can be exported or kept
forever. Restored provider settings remain disabled until explicitly enabled.

## Network and secret handling

Encrypt credentials with the existing application-secret mechanism; return only
configured status to the browser and redact query-string keys from logs/errors.
Use HTTPS and fixed provider endpoints. Validate image hosts and every redirect,
block loopback/private/link-local and metadata endpoints, and prevent DNS
rebinding; do not accept arbitrary user URLs. Scope credentials to the API host
and strip them from redirects and image downloads. Do not reuse library-network
credentials or ambient proxy/authentication configuration.

Bound responses (2 MB metadata, 10 MB per image), transfer time (30 seconds),
image dimensions (20 megapixels), redirect count (3), and decoded memory. Check
actual image content, allow supported raster types only, and reject active
content such as SVG/HTML. Provider parsing and storage errors must preserve the
last usable cover. Use temporary files, atomic replacement, and confined paths.

## Acceptance checks before shipping

- Disabled by default and after fresh restore; zero outbound calls during shelf
  load, refresh, search typing, ordinary cover display, or offline use.
- Unauthorized/member/restricted-game requests cannot spend provider quota or
  apply covers; explicit permitted searches and selections work.
- Fake-provider tests cover quota exhaustion, concurrent duplicate searches,
  restarts, clock rollback, ledger failure, key replacement, resets/restores,
  queue overflow, Retry-After formats, 429/401/403/5xx, and retry exhaustion.
- No setting, malformed API payload, import, or environment override can bypass
  source-defined ceilings. Use fake clocks and fixture providers, not live load.
- Existing uploads, detected art, local transforms, reset, offline display, and
  backups preserve their behavior and provider-specific attribution/export rules.
- Malicious image bodies, excessive dimensions, redirects, DNS changes, private
  addresses, leaked credentials, and unexpected content types fail safely.
- Provider terms and limits are reverified and documented for each enabled
  adapter. UI polish checks cover status, disabled controls, quota waits, failed
  credentials, keyboard operation, and clear privacy/attribution wording.
