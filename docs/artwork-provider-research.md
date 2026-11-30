# Artwork provider research

Verified 2026-11-30 against primary sources. This is a documentation review, not an authenticated API test. Unknown means not verified, not unrestricted. No account-free artwork lookup API was verified for these providers.

## IGDB

- **Account/authentication:** Twitch account with 2FA; register a confidential application, obtain client ID/secret, then exchange application credentials for an OAuth token. API calls require `Client-ID` and bearer-token headers. Browser calls are unsupported; the docs recommend a backend proxy. [Getting started/authentication](https://api-docs.igdb.com/#getting-started), [technical FAQ](https://api-docs.igdb.com/#technical-related-faq).
- **Verified limits:** 4 requests/second and at most 8 open requests; excess rate returns HTTP 429. No monthly quota was verified. [Rate limits](https://api-docs.igdb.com/#rate-limits).
- **Caching/artwork:** Local storage and serving cached data are explicitly encouraged. Replaced/deleted images remain available for 30 days before removal; this is not a prescribed cache TTL. Image IDs support selectable image sizes. [Business FAQ](https://api-docs.igdb.com/#business-related-faq), [images](https://api-docs.igdb.com/#images).
- **Use/attribution:** Getting started describes free non-commercial access under the Twitch agreement. The FAQ says commercial access is free through a partnership requiring visible attribution in a static location; contact IGDB for that arrangement. Do not interpret this as a blanket third-party artwork copyright license. [Business FAQ](https://api-docs.igdb.com/#business-related-faq), [governing agreement](https://www.twitch.tv/p/en/legal/developer-agreement/).

## RAWG

- **Account/key:** Every request requires an API key. The key link leads to login; API terms §8.3 place the key in the personal account after usage conditions are satisfied. [API page](https://rawg.io/apidocs), [login](https://rawg.io/login?forward=developer), [terms](https://rawg.io/tos_api).
- **Verified quotas:** Free: up to 20,000 requests/month; Business: 50,000; Enterprise: 1,000,000. No per-second limit was verified. [Pricing](https://rawg.io/apidocs), [terms §8](https://rawg.io/tos_api).
- **Attribution/licensing:** Attribute RAWG for data/images and provide an active backlink on every page using its data. Redistribution is prohibited. RAWG disclaims ownership of API images/data; this does not establish independent artwork rights. [API terms summary](https://rawg.io/apidocs), [terms §§4,6](https://rawg.io/tos_api).
- **Unresolved conflicts/caching:** Current pricing labels Free non-commercial only, while the same page's summary and terms §8.2.1 allow limited commercial use (100,000 monthly active users / 500,000 page views, with the free quota). Confirm applicability before commercial deployment. No explicit cache duration or blanket permission to persist artwork was verified; §6.2 broadly restricts copying absent permission. [API page](https://rawg.io/apidocs), [terms, last updated 2021-03-01](https://rawg.io/tos_api).

## SteamGridDB

- **Account/key:** The official wrapper directs users to generate a key in account preferences. The current official OpenAPI schema requires `Authorization: Bearer <token>` for name search and artwork retrieval. Plan for an account-generated key; no anonymous supported v2 lookup was verified. [Official wrapper](https://github.com/SteamGridDB/node-steamgriddb), [preferences](https://www.steamgriddb.com/profile/preferences/api), [API docs](https://www.steamgriddb.com/api/v2), [underlying official schema](https://www.steamgriddb.com/static/openapi.yml).
- **Artwork scope:** Schema documents name search and grids, heroes, logos, and icons by game/platform IDs. [OpenAPI schema](https://www.steamgriddb.com/static/openapi.yml).
- **Limits/quota:** No numeric request rate or monthly quota was verified in the reviewed schema or official wrapper. Treat limits as unknown, not unlimited. [Schema](https://www.steamgriddb.com/static/openapi.yml).
- **Caching/attribution/licensing:** No verified cache TTL, redistribution permission, mandatory credit rule, or blanket artwork license. The terms page returned a JavaScript application shell to read-only HTTP retrieval; its substantive terms could not be verified. Resolve these questions with SteamGridDB before relying on persistent caching or redistribution. A wrapper's software license does not license hosted artwork. [Terms](https://www.steamgriddb.com/terms), [official wrapper](https://github.com/SteamGridDB/node-steamgriddb).

## Implementation implications (inferences)

Keep lookup optional and credentials server-side; retain provider/game/artwork IDs and source links for provenance. Use bounded queues, provider-specific throttling, and graceful authentication/quota failures. Obtain clarification on RAWG's conflicting commercial terms and SteamGridDB's unverified usage constraints before choosing deployment and cache policies. These are recommendations, not additional provider requirements.
