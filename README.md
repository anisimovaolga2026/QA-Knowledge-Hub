# QA Knowledge Hub
Guest-only deployment source, v0.7.9. Learning content is maintained separately in Google Sheets/Drive, not in this repository. The build excludes demonstration content, account access and private API routes. No real content, credentials or configuration values are stored here.

## Cloudflare Workers (guest preview)
Node 22.16+; npm ci; npm run test:cloudflare; npm run build:cloudflare. To validate packaging without deploying, run npx wrangler deploy --dry-run. For Git-based deployment, use build command npm run build:cloudflare and deploy command npx wrangler deploy. Configure runtime variables QAH_PREVIEW_CONFIRM=YES and QAH_PREVIEW_SHEET_URL (published single-tab CSV URL) in the hosting dashboard. Without configuration, the public API fails closed. Use the free plan only. The Worker does not serve private API routes. The refresh cache is best-effort and data-center-local.

## Local Node preview
npm run build:preview; npm run test:preview. Run npm run serve:preview with explicit QAH_PREVIEW_CONFIRM=YES, QAH_PREVIEW_ORIGIN (exact origin), QAH_PREVIEW_CONTENT=sheet, QAH_PREVIEW_SHEET_URL (published single-tab CSV URL), and PORT. Set content mode to disabled for an empty smoke preview. The full development suite and private workspace implementation checkpoints are maintained separately.
