# QA Knowledge Hub

A web-based knowledge hub for software quality assurance, technical interview preparation, and professional development toward QA Lead and QA Manager roles.

[Open the live guest preview](https://hub.qa-learn.workers.dev/)

## About

QA Knowledge Hub is designed to keep learning material organized and easy to maintain without rebuilding the application whenever a topic changes. It separates the educational content from the application code: content is managed in Google Sheets, while the site provides navigation, search, reading and appearance preferences.

This repository contains the application source for the public guest preview. It does not contain the actual learning corpus or personal documents.

## Current features

- Browse topics grouped by category, with dedicated topic pages.
- Search the available knowledge base.
- Adjust the theme, font size, and color palette; appearance preferences are stored locally in the browser.
- Read publicly published Google Sheets content through a server-side CSV adapter.
- Automatic demand-driven refresh with a best-effort, location-local cache (up to 15 minutes per cached snapshot).
- Guest-only deployment with private routes disabled.

The live preview currently contains a synthetic synchronization test record, not the final educational content. The glossary is available in the UI, but the initial Sheets CSV format does not supply glossary entries.

## Architecture

```mermaid
flowchart LR
    A[Google Sheets: published public tab] -->|Read-only CSV| B[Cloudflare Worker]
    B -->|Validate and cache| C[Public content API]
    C --> D[React guest interface]
    E[GitHub: application source] -->|Build and deploy| B
    E -->|Static assets| D
```

The Worker accepts only a configured published single-tab Google Sheets CSV source. It validates content and returns a public snapshot. The guest build deliberately excludes personal workspace access. Real content, source configuration, and credentials stay outside Git.

## Technology stack

- React, TypeScript, React Router and Vite
- Node.js and Wrangler for building and deployment
- Cloudflare Workers and static assets for the public preview
- Google Sheets for separately maintained public learning content

## Run locally

Use Node.js 22.16 or later.

```bash
npm ci
npm run build:preview
npm run test:preview
```

For a local guest preview, set these environment variables and run `npm run serve:preview`:

| Variable | Value |
| --- | --- |
| `QAH_PREVIEW_CONFIRM` | `YES` |
| `QAH_PREVIEW_ORIGIN` | `http://127.0.0.1:4185` |
| `PORT` | `4185` |
| `QAH_PREVIEW_CONTENT` | `sheet` or `disabled` |
| `QAH_PREVIEW_SHEET_URL` | Published single-tab CSV URL, required in sheet mode |

## Cloudflare deployment

```bash
npm run test:cloudflare
npm run build:cloudflare
npx wrangler deploy --dry-run
```

Connect the repository to a Cloudflare Worker on the free plan. The build command is `npm run build:cloudflare` and the deploy command is `npx wrangler deploy`. Match the Worker name to `wrangler.jsonc`. Set `QAH_PREVIEW_CONFIRM=YES` and `QAH_PREVIEW_SHEET_URL` in runtime variables, not the repository.

For the public source, publish only the intended tab. Never publish personal documents or private content. The CSV schema is:

`id, category_slug, category_title, category_description, title, summary, body, keywords`

Use stable IDs; separate keywords with semicolons. The initial importer supports plain text rather than rich documents. Refresh timing depends on Google publication and the cache; it is not an instantaneous or globally guaranteed update.

## Testing and status

The hosted guest interface has been checked for category and topic navigation, search, theme switching and persistence. HTTP checks confirmed the public content API, health endpoint, and rejection of selected private/internal routes. The repository contains guest-preview smoke and Worker adapter tests using synthetic fixtures. Full development regression tests are maintained separately. Live update propagation across the entire cache interval and real publication revocation still need verification.

## Roadmap

- Populate the reviewed public learning corpus and deepen the learning experience.
- Complete live refresh, removal and revocation verification.
- Enable personal workspaces only after authentication, per-user isolation, and private storage are validated for deployment.

**Current release:** v0.7.9, public guest preview. Personal workspace functionality is not available on the public site.
