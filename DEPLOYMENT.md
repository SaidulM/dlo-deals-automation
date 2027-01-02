# Deployment and operations

## Private configuration

Node 24; supply a JSON object via the secret environment variable DLO_CONFIG_JSON, then run `node configure.mjs`. Do not place actual values in source, repository variables visible to untrusted workflows, logs or build artifacts. A fresh run generates .runtime/; delete that ignored directory locally before regenerating. Fields:

| Field | Purpose |
|---|---|
| runRepository | GitHub execution repository, owner/name |
| privateStateRepository | Separate verified private receipt repository, owner/name |
| telegramCid, websiteCid, facebookCid | Distinct approved numeric affiliate channel IDs, as strings |
| telegramChatId, telegramHandle | Approved Telegram chat ID and @handle |
| facebookProfileId | Approved Facebook numeric profile identifier |
| websiteOrigin, relayOrigin | Separate HTTPS origins, no path |
| archivedOfferIds | Private historical offer IDs, array of positive integers |
| historyCutoff | Verified UTC ownership/history cutoff (ISO 8601 seconds) |
| pinterestHandle | Optional approved Pinterest account slug |

No fixture values should be used for a live deployment. Configuration does not verify account ownership or grant approval. The sender checks the private state repository identity and visibility before reading/writing receipts; grant only required contents access. Use provider secrets for credentials. The generated directory is not a release artifact.

## Config matrix (names only)

Never copy values into code, public repository variables, issues, logs or chat. Use the production environment secret store or supported encrypted secret settings. A valid token is not evidence of channel approval.

| GitHub sender secrets | Required evidence / purpose |
|---|---|
| DLO_CONFIG_JSON | All verified private fields above; run and state repositories must differ |
| BOT_TOKEN, CHANNEL_ID, CUELINKS_API_KEY | Existing bot/channel and own affiliate API; read-only preflight first |
| DLO_STATE_TOKEN | Fine-grained credential scoped only to the separate private receipt repository, Contents read/write + implicit Metadata read. No admin, workflow or public-repo write access; do not substitute the job GITHUB_TOKEN |
| DLO_SOURCE_RELAY_SECRET | Same private 64-character lowercase hex HMAC key on sender and Worker |
| DLO_SOURCE_RELAY_URL | Configured HTTPS relay origin plus /internal/dlo/source |
| DLO_TELEGRAM_OWNERSHIP_EPOCH | Private 32-character lowercase hex epoch already matching the verified receipt state |

Repository **variables** (nonsecret gates, absent or 0 by default): DLO_TELEGRAM_GITHUB_PRIMARY, DLO_CLOUDFLARE_TELEGRAM_DISARMED, DLO_TELEGRAM_RECEIPT_SNAPSHOT_VERIFIED, DLO_GITHUB_MINUTE_BUDGET_VERIFIED, DLO_NATIVE_SOURCE_SEPARATION_CONFIRMED, DLO_SOURCE_RELAY_ENABLED. Set each to 1 only when the corresponding evidence exists. The template checks all six at job admission; values at job admission must be repository-level, not environment-only. GITHUB_REPOSITORY, GITHUB_REF and GITHUB_EVENT_NAME are supplied by Actions and must not be spoofed. Protect default branch and restrict the production environment to that branch. Secure configuration only becomes accessible to the scheduled job after review, not to pull requests or manual dispatch.

| Worker setting | Purpose |
|---|---|
| DLO_SHARED_DB, DEALS_KV | Existing private D1 / KV, preserve records; do not replace |
| DLO_SOURCE_RELAY_SECRET, CUELINKS_API_KEY | Encrypted secrets; matched HMAC and existing affiliate key |
| PUBLIC_SITE_URL, CUELINKS_WEBSITE_CHANNEL_ID, CUELINKS_TELEGRAM_CHANNEL_ID, CUELINKS_FACEBOOK_CHANNEL_ID | Exact generated origin and approved destination CIDs |
| DLO_SAFE_ROLLBACK | Initially 1 on staged compatible Worker; holds intake, publishing and relay listings |
| ENABLE_SHARED_DEAL_SOURCE, ENABLE_DLO_SOURCE_RELAY, ENABLE_DLO_RELAY_CONSUMERS | All three required for integrated relay mode after review; never use fallback legacy collection alongside GitHub |
| ENABLE_DLO_RELAY_WEBSITE_PROOFS, ENABLE_DLO_RELAY_FACEBOOK_PROOFS | Independently enable only after exact destination approval |
| ENABLE_FACEBOOK_PUBLISHING, FB_PAGE_MAPPING_VERIFIED, FB_AUTOMATION_START_AFTER, FB_GRAPH_PAGE_ID, FB_APP_ID, FB_GRAPH_VERSION | Explicit verified Facebook page/application mapping, start time and supported API version |
| FB_PAGE_ACCESS_TOKEN, FB_APP_ACCESS_TOKEN | Encrypted tokens; legacy FB_PAGE_ID alone is not the verified Graph page mapping |
| DLO_COMMISSION_REVIEWS_JSON, FB_REVIEWED_CAMPAIGNS_JSON, MERCHANT_HOSTS | Optional exact reviewed campaign evidence and merchant restrictions; never forge positive commission or permission |
| ENABLE_VALID_ONGOING_OFFERS | Enable only for current official ongoing offers, with freshness/expiry checks |
| TELEGRAM_PUBLISHER_MODE, CUELINKS_NATIVE_AUTOPUBLISH_DISABLED, TELEGRAM_COEXIST_SOURCE_SEPARATION_CONFIRMED, TELEGRAM_COEXIST_CAMPAIGN_IDS, TELEGRAM_NATIVE_OFF_AFTER, TELEGRAM_AUTOMATION_START_AFTER, TELEGRAM_DELIVERY_DB | Keep Worker Telegram disabled in GitHub-primary mode; preserve existing receipt binding; never set coexist/ownership flags without independent evidence |
| BOT_TOKEN, CHANNEL_ID, TELEGRAM_CHANNEL_HANDLE, TELEGRAM_EXPECTED_CHAT_ID, ENABLE_TELEGRAM_ELIGIBILITY_DIAGNOSTIC | Existing optional Worker Telegram read-only diagnostic; do not enable Worker posting |
| ENABLE_LEGACY_RECONCILIATION, ADMIN_SECRET, ADMIN_LOGIN_RATE_LIMITER | Keep legacy reconciliation disabled, preserve private admin access controls; not required for public publishing |

Apply SQL on the **existing** private database only, after a backup/schema review: shared-deal-source.sql, source-relay.sql, facebook-receipts.sql, telegram-delivery-receipts.sql only where required. Never clear existing tables, receipt files or cursors. The generated worker.js is the entry point.

Storefront: generated site worker.mjs and src preserve existing public routes and site assets. Keep the actual live branded legal pages, disclosure, privacy text, verification metadata, canonical paths, images, CSS and existing domain bindings. The included generic public/ pages are examples for a fresh site only, **not** safe replacements for existing legal/SEO assets. Bind the reviewed actual asset directory as ASSETS. Set UPSTREAM_ORIGIN or DEALS_ORIGIN to approved upstream, PUBLIC_SITE_URL, existing GOOGLE_SITE_VERIFICATION/PINTEREST_DOMAIN_VERIFICATION if applicable. PINTEREST_RSS_ENABLED, PINTEREST_CLAIM_VERIFIED, PINTEREST_CARD_RENDER_VERIFIED default off until the claim/feed/render checks pass. Preserve original lawful graphics and live verification.

## Disabled workflow and cutover sequence

The example is outside .github/workflows; no active schedule. It uses a standard GitHub-hosted Linux runner, pinned Actions, read-only job permissions, no artifact upload or dependency cache, one concurrency group, 2-minute maximum job time and a 45-second sender work budget. Its manual trigger cannot publish; enable the commented schedule only after the following steps.

1. Review exact commit/manifest, approved account and campaign terms per destination, secret names and presence, billing/usage and live assets. Back up D1/KV and private receipt history (including active ownership epoch, archived offer and merchant keys, cursors and uncertain attempts). Do not invent a blank state, or create a second publisher.
2. Check actual no-overage controls for GitHub, Cloudflare and provider APIs. Public standard runners are free under current GitHub rules; private standard runners consume included minutes (up to 1,488 natural invocations in a 31-day month, potentially two billed minutes/run). Confirm other repository usage, stop-usage budget/absence of billable payment as applicable, no larger runner, no paid Cloudflare subscription. If free execution cannot be assured, leave disabled. Public scheduled runs may be delayed/dropped and disabled after 60 days without repository activity; monitor actual status rather than generate fake activity.
3. Keep the existing live site and current private scheduler untouched during offline tests and isolated no-post preview. Install the compatible Worker in a staged safe-off configuration (DLO_SAFE_ROLLBACK=1); turn off Worker Telegram/legacy publishing in the integrated plan. Verify independently the native Cuelinks source separation without disturbing unrelated native posting. Verify exact destination/positive commission/market/expiry with official APIs. Generic templates never overwrite live canonical pages or assets.
4. On authorized cutover, disable the old private GitHub scheduler; wait for all its running and queued jobs to finish or stop, verify no other sender can execute. Disable Worker Telegram posting and duplicate native posting for the same source if applicable. Take the **final** private state snapshot after the old publisher drains, verify state branch dlo-telegram-receipts contains receipt-state.json with preserved prior history, valid epoch and verified snapshot. Point DLO_CONFIG_JSON at the exact same durable private state, not a fresh empty branch. Verify distinct private state repository and scoped token read/write in isolation, without sending or resetting any state.
5. Configure matching relay secret and URL, Worker DB/KV and official source gates. Keep destination proof gates off until approved; use integrated relay-only mode rather than fallback legacy collection. Test safe-off and mock/no-post preview, then enable approved proof lanes under review. Keep existing Worker timing aligned with website half-hour and Facebook 10:00/12:00/19:00 IST five-minute slots, without another competing publisher. Only when old sender is fully drained and ownership, state, approvals and budget are verified, copy the disabled workflow template into .github/workflows/telegram-sender.yml on reviewed main, uncomment the :07/:37 UTC schedule, set the six verified repository variables, and allow the first natural scheduled run. Do not manually dispatch/replay or run parallel senders.
6. Observe first natural receipt and independently verify one genuine eligible delivery per permitted channel, correct owner affiliate tracking, no duplicate, bounded usage, website preview and Pinterest import. Pending/unapproved lanes stay on hold while approved lanes continue. Monitor source freshness, quotas, receipts and revoked campaigns. Do not promise earnings, use paid ads or fabricate traffic.

References: [Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [scheduled workflow behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule), [secure Actions](https://docs.github.com/en/actions/reference/security/secure-use), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/).

## Rollback

Set DLO_TELEGRAM_GITHUB_PRIMARY=0 and disable the active sender workflow; drain in-flight jobs before changing ownership. Disable destination publishing/relay gates. Set DLO_SAFE_ROLLBACK=1 on the compatible Worker to hold source intake, prevent scheduled publishing and hide relay-derived listings. Preserve receipts, source records and D1 backup; do not substitute an obsolete reader that can expose expired relay data. Verify the safe-off response and absence of duplicate deliveries before restoring any destination. Do not delete receipt storage to retry a send.

## Compliance

Disclose commission relationships clearly and close to recommendations. Check the specific advertiser, network, country and platform terms; rules differ by destination. The included templates are not a legal determination or a substitute for a review of actual data collection. Confirm US FTC guidance and Indian consumer/endorsement requirements where relevant. Search ranking, conversions and revenue cannot be promised.
