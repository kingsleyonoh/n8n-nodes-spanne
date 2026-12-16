# Publishing `n8n-nodes-spanne` and submitting to the n8n catalogue

Kingsley approved publishing on 2026-12-16.

## Prerequisites

n8n's verified community node track requires:
1. A **public** GitHub repository containing only this package (e.g. `https://github.com/kingsleyonoh/n8n-nodes-spanne`), because verified nodes must be published from GitHub Actions with npm **provenance** (`--provenance`) — local `npm publish` is not accepted for verification.
2. Zero runtime `dependencies` in `package.json`, `MIT` license, `n8n-community-node-package` keyword, and clean `npm run lint` + `npm run scan`.

## Step 1 — Push this folder to the public repository

Never make the private Spanne monorepo public. Push only `integrations/n8n-nodes-spanne/` to a dedicated public repository `kingsleyonoh/n8n-nodes-spanne`:

```bash
# From a clean clone of kingsleyonoh/n8n-nodes-spanne:
# copy everything from integrations/n8n-nodes-spanne/ except node_modules/, dist/, *.tgz
git add -A
git commit -m "Initial release: n8n-nodes-spanne 0.1.0"
git push origin main
```

Before pushing, run the Spanne public guard in the monorepo:

```bash
npx tsx scripts/deploy/public-guard.ts
```

## Step 2 — Configure npm Trusted Publishing (OIDC)

1. Sign in to [npmjs.com](https://www.npmjs.com/) as the npm user that owns the package (`klevar`). 0.1.0 was published on 2026-12-16 with a one-off token, now deleted; every later version publishes through Trusted Publishing (OIDC).
2. For the first publish of a brand-new package name (`n8n-nodes-spanne`), either:
   - Publish `0.1.0` once via GitHub Actions with a short-lived granular npm Automation token in GitHub secret `NPM_TOKEN`, then switch to Trusted Publishing (OIDC) for `0.1.1+`; **or**
   - Register the Trusted Publisher directly on npmjs.com under package **Settings -> Publishing access -> Trusted Publisher -> GitHub Actions**:
     - Organization or user (GitHub): `kingsleyonoh`
     - Repository: `n8n-nodes-spanne`
     - Workflow filename: `publish.yml`
     - Environment: *(leave blank)*

## Step 3 — Publish via GitHub Actions (with provenance)

The workflow in `.github/workflows/publish.yml` builds, lints, scans, and publishes with `--provenance`:

```bash
git tag v0.1.0
git push origin v0.1.0
```

Verify on `https://www.npmjs.com/package/n8n-nodes-spanne` that:
- The **Provenance** badge ("Built and signed on GitHub Actions") is present.
- `Dependencies` shows **0**.

## Step 4 — Submit to the n8n Creator Portal (verified community node)

1. Open the [n8n Creator Portal](https://creators.n8n.io/) (or submit via the n8n Verified Community Nodes form).
2. Enter:
   - **npm package name:** `n8n-nodes-spanne`
   - **Repository URL:** `https://github.com/kingsleyonoh/n8n-nodes-spanne`
   - **Description:** Read idealo competitor prices, ranks, and price gaps, manage scheduled monitors, run catalogue checks, and trigger workflows on signed Spanne webhooks.
   - **Categories:** Sales, Analytics
   - **Test credentials (for n8n reviewer):** mint a dedicated test API key on staging or production with a small credit balance and share it privately in the reviewer notes; revoke it after review.
3. Confirm the automated scanner (`@n8n/scan-community-package`) and provenance check pass in the portal.
