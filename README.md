# Affiliate Deals Runtime

A dependency-free, configurable reference runtime for approved affiliate offers and publishing. It separates physical product deals, merchant sales and coupon codes; categories without a specific mapping use Other Deals. Every eligible offer needs positive commission evidence and channel-specific approval. Unknown, zero, ambiguous, expired and unapproved offers are held. A merchant sale does not imply SKU stock, a particular price or a guaranteed discount.

## Components

- Sender: official Cuelinks offer intake, Telegram delivery and signed source relay.
- Worker: independently verified website and Facebook eligibility, durable receipts and replay protection.
- Storefront: deal categories, separate sales and coupons, metadata, sitemap and opt-in Pinterest feed.
- Configuration: deployment-specific values are supplied privately and generated into an ignored directory.

## Test without credentials

Use Node.js 24. Run from this directory:

```sh
node --test configure.test.mjs workflow.test.mjs
(cd runtime/sender && node --test *.test.cjs)
(cd runtime/worker && DLO_TEST_SENDER_DIR=../sender node --test *.test.mjs tests/*.test.*)
(cd runtime/site && node --test tests/*.test.mjs)
(cd runtime/worker && node build-worker.mjs)
sha256sum -c MANIFEST.sha256
```

The paired Worker tests use the adjacent sender. Tests are offline fixtures, not proof of live merchant availability or delivery.

See [Deployment and operations](DEPLOYMENT.md) before configuring any live destination. The [disabled workflow template](examples/telegram-sender.workflow.yml) is outside the executable workflows directory; a manual invocation cannot send. Do not install or uncomment its schedule until the cutover checklist is complete. No paid service is required by the code; verify provider limits before enabling execution. Affiliate earnings, merchant availability and search placement are not guaranteed.

## Official reference

- [Cuelinks API](https://www.cuelinks.com/api)
- [GitHub Actions billing](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions)
- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [FTC endorsements guidance](https://www.ftc.gov/business-guidance/advertising-marketing/endorsements-influencers-reviews)
- [Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies)
