# Live POS and ERP sales — 29 November 2026

The mobile Sales tab now has Today, **Yesterday**, 7 days, Month and Custom as
primary date filters. It shows invoice net sales, tax-inclusive sales, invoice and
return counts, average basket, Cash, Card, Bank and Other payments, individual
payment methods, POS/ERP source totals, and sales by shift with CSV export.

Sales appear as soon as a POS Invoice or direct Sales Invoice is submitted.
There is no dependency on POS Closing Entry, a closed register, or GL entries.
Draft and cancelled invoices are excluded. Sales Invoices marked
`is_consolidated` are excluded because their original POS Invoices remain in the
report. Closing a shift therefore changes its status without adding its sales
again. The existing child-table fix recognizes `parent`, `parenttype` and
`parentfield` as Frappe system columns and remains included in the release.

Invoice and shift changes trigger a refresh after the transaction commits,
including ERP changes absent from older saved POS-only dashboards. The visible
app also refreshes every 15 seconds and when connectivity or visibility returns.
These are live **server-submitted** sales; a sale held only on an offline POS
device becomes visible after the POS syncs it to the server.

## Amounts and scope

- Net sales, returns, source totals and shift sales use company-currency amounts
  before tax. Average basket uses non-return sales and non-return invoice count.
- Invoice payments use company currency, include tax, and subtract cash change.
  Mixed payments remain split across their actual methods. Card names are
  recognized before ERPNext's Bank type, since card modes commonly use that type.
  Credit payments recorded later through Payment Entry are outside this report.
- Category/product totals include only readable products and may differ from the
  invoice summary. The summary remains for the selected dates/outlet while a
  category is drilled into.
- Shift totals cover the selected posting dates. The invoice's readable register
  or POS opening link identifies a shift. Invoices without such a link appear as
  **No shift linked**. Shift status is shown only if the viewer may read it.
- Every source uses the current viewer's document and field permissions. Child
  payment/item queries use the permitted invoice names and explicit parent type
  and table-field constraints. Unavailable payment totals display **—**. Excluded
  sources carry a message. Different company currencies cannot be added together.
- At most 20,000 invoices per source are included; capped scopes show a partial
  warning. The existing category grouping limit also reports partial results.

ERPNext schema references: [POS Invoice](https://github.com/frappe/erpnext/blob/version-15/erpnext/accounts/doctype/pos_invoice/pos_invoice.json),
[Sales Invoice](https://github.com/frappe/erpnext/blob/version-15/erpnext/accounts/doctype/sales_invoice/sales_invoice.json),
and [Sales Invoice Payment](https://github.com/frappe/erpnext/blob/version-15/erpnext/accounts/doctype/sales_invoice_payment/sales_invoice_payment.json).

## Deploy

Deploy the full updated reports app using the site's normal Frappe Cloud release
workflow. The server modules, realtime hook implementation and built frontend
must travel together. Restart the web/workers and clear site cache through that
workflow so the server and page use the same release. Existing dashboard
definitions are preserved; no new database field or APK reinstall is required.
The source workspace and ZIP package do not themselves deploy the live site.

The separate Sales-Hotfix ZIP addresses the original child-table failure. Use
the **Server-Update ZIP** for this complete live-sales interface.

## Validation

Run `python -m unittest discover -s tests -v`, `npm test` and `npm run build`
(the npm commands run from `frontend`). Standalone Python needs
`tests/requirements.txt`. The real query/report/payment SQL runs against SQLite
fixtures containing open shifts, POS/ERP invoices, a consolidation, returns,
cash change, mixed methods, hidden invoices/items, wrong child parent types,
different currencies, draft/cancelled records and denied fields.

`node tests/live-sales-browser.mjs` from `frontend` exercises the built interface
with fixture API responses and socket invalidations: Yesterday, payments,
outlets, ERP/shift refresh, CSV export, denied payment access, offline clearing,
320/390/1440 px screens, and Arabic/dark appearance. Set `PLAYWRIGHT_MODULE` if
Playwright is supplied outside the project. Fixture results are not a live-site
reconciliation; after deployment, submit an authorized sale during an open shift,
confirm it appears, then close the shift and confirm its total is unchanged.
