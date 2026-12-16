# n8n-nodes-spanne

This is an n8n community node for [Spanne](https://spanne.dev). It lets you read idealo competitor prices on idealo.de, .at, .fr, .it, .es and .co.uk, ranks, and price gaps, manage scheduled monitors, run catalogue checks, and trigger n8n workflows on signed Spanne webhooks.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/reference/license/) workflow automation platform.

Spanne reports competitor data and only reads. It does not change shop listings or suggest prices.

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation.

In n8n, install the package:

```
n8n-nodes-spanne
```

## Credentials

Create a **Spanne API** credential in n8n:

1. Get a Spanne API key (`sk_spanne_...`) from your Spanne account.
2. Paste it into **API Key**.
3. Leave **Base URL** set to `https://api.spanne.dev` (only change it for a test environment).

n8n tests the credential against `GET /v1/me`.

## Nodes

### Spanne Trigger

Starts a workflow when Spanne sends a signed webhook event.

- **Automatic setup:** On workflow activation, registers n8n's webhook URL with `PUT /v1/webhook` and stores the signing secret in workflow static data. On deactivation, removes the webhook with `DELETE /v1/webhook` if the account still points to this workflow's URL.
- **Safety guard:** Spanne holds one webhook URL per account. If a different URL is already configured, activation refuses to overwrite it unless **Replace Existing Webhook** is turned on.
- **Built-in verification & idempotency:** Verifies `Spanne-Signature` (HMAC-SHA256 over `<t>.<raw body>`, 5-minute window, constant-time compare) and drops duplicate `Spanne-Delivery` retries automatically.
- **Event & alert filters:** Subscribe to `monitor.alert`, `monitor.check`, `monitor.paused`, `monitor.resumed`, `run.succeeded`, `run.failed`, `run.cancelled`, `credits.low`, or `webhook.test`. Optionally filter `monitor.alert` by alert type (`first_place_lost`, `rank_drop`, `new_cheaper_competitor`, `gap_crosses`) and split alerted products into one workflow item per product.

### Spanne

Perform actions against the Spanne HTTP API (also usable as an AI Agent tool):

- **Product:** Get Offers (`GET /v1/products/{id}/offers` or `GET /v1/offers?url=...`)
- **Monitor:** Create, Update, Pause, Resume, Stop, Get, Get Many, Get Results
- **Catalogue Run:** Start, Get, Get Many, Get Results, Cancel
- **Store:** Get Many (`GET /v1/stores`)
- **Account:** Get (`GET /v1/me`)

## Example: Slack alert when you lose first place

1. Add **Spanne Trigger** with **Events** = `Monitor Alert`, **Alert Filter** = `First Place Lost`, and **Split Alert Products** = `true`.
2. Connect a **Slack** node using fields from each item: `sku`, `title`, `result.own.rank`, `result.competitors[0].shopName`, `result.competitors[0].totalCents`, `result.competitors[0].gapCents`.
3. Activate the workflow.

## Compatibility

- Tested against n8n `n8n-workflow` v2.x (`n8nNodesApiVersion: 1`).
- Zero runtime dependencies.

## License

[MIT](./LICENSE)
