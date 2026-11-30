# Mobile Ask AI

**Ask AI** is the sixth mobile navigation option, between Inventory and Settings.
It uses the existing `lumen_reports.insights.discuss` read-only service. No new
provider, credentials, schema, or permissions are introduced. AI loads only after
opening its tab. A personal or shared Gemini key must already be configured; when
missing, the app links to the existing AI settings and previews the samples.

Seven sample questions cover today's POS sales, month comparisons, stock by item
or warehouse, minimum/maximum item prices, minimum/maximum valuation rates, and
current inventory value by warehouse. Tapping a sample fills the question box;
users may edit before Send. Samples request aggregates supported by the current
chat engine. Detailed category sales requiring child-table joins remain available
on Sales; the chat can clarify requests it cannot verify.

Questions are same-origin POST requests with the site's CSRF token. The existing
service checks reporting access, readable doctypes, field and row permissions,
and executes validated aggregates. It sends permitted metadata and aggregate
results to the configured Gemini provider. Answers include expandable Data used
evidence and disclose partial group lists. No business records are changed.
The last ten messages accompany a follow-up. Conversations persist in memory
while switching mobile tabs and clear on New chat or a page reload. They are
not written to local/session storage or the service-worker cache.

Offline mode disables sending. Failed requests preserve the question for retry.
Missing settings, session/permission failures, quota errors, and malformed replies
remain visible errors rather than business answers. Arabic, dark mode, and the
iPhone Home Screen requirement remain supported. No Android APK reinstall is
needed; this is a server/frontend update.

## Validation

Run `npm test` and `npm run build` from `frontend`, then run
`node frontend/tests/mobile-ai-browser.mjs` from the repository root with
`PLAYWRIGHT_MODULE` set to an available Playwright installation. Browser QA uses
the production bundle in local Chrome, fixture API/provider replies, and covers
sample editing, CSRF, evidence, follow-ups, tab persistence, storage, setup/retry,
permission/quota/malformed/offline handling, 320/390/510px widths, Arabic/dark mode,
and the existing desktop chat. Backend permission tests are in
`tests/test_insights.py`. No real provider answer, Osaka deployment, or physical
iPhone interaction is claimed by these local checks.

Preview: [sample questions](design/mobile-ai-samples.png),
[answer and evidence](design/mobile-ai-answer.png),
[Arabic and dark mode](design/mobile-ai-arabic-dark.png).

## Deployment

Apply the update to the reports-app checkout and deploy through the existing
Frappe/Frappe Cloud process. The release includes the current frontend source and
production assets, plus the earlier iPhone app-mode update. Use the existing
`lumen_reports/insights.py`, `ai.py`, and query engine from this checkout (included
in the full update archive). An older installed release must be updated together;
adding only the mobile component does not create the server AI service. After
deployment reopen the app, choose Ask AI, and configure a personal/shared key in
AI settings if needed. No migration is introduced by this change itself.
