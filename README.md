# Deal Automation

A privacy-conscious foundation for affiliate deal automation. The core provides deterministic commission eligibility, current evidence checks and ranking of physical product offers.

## Features

- Positive cost-per-sale eligibility with fail-closed handling of unknown or ambiguous commissions.
- Category-specific commission and applicable terms checks.
- Verified product ranking using comparable payable value or customer savings, without fabricating earnings.
- Isolated destination configuration; automation disabled by default.
- Dependency-free offline tests using synthetic fixtures.

## Quick start

Requirements: Node.js 24 or newer. No API credentials or network calls are needed for the tests.

```sh
npm test
```

## Configuration

The example environment file lists the destination settings for future runtime adapters. Supply real configuration through the deployment platform's encrypted secret store; never commit populated environment files, tracking links, receipts or customer data. The core package does not load an environment file automatically.

## Scope

This package exposes validation and ranking primitives. It does not fetch live offers, send messages, deploy a website, start a schedule or authorize affiliate publication. Runtime adapters must independently verify marketplace, channel, campaign, commission, offer freshness and destination permissions before any delivery. Use a durable receipt and idempotency mechanism to prevent duplicate sends.

## Security and reliability

- Keep credentials, account identifiers and live state outside the repository.
- Reject missing evidence rather than bypass an approval or guess a payout.
- Separate product and coupon handling.
- Do not enable an automation workflow until runtime configuration and offline/operational checks have passed.
- Respect provider rate limits and applicable advertising disclosure requirements.

## Development

Run the offline test suite after changing eligibility, ranking or configuration behavior. Test inputs are synthetic; no external service is required.
