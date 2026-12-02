# Accounting dashboard SELECT compatibility hotfix

The Accounting home screen could show dashes and errors such as
`SQL functions are not allowed as strings in SELECT: sum(debit) as debit`
and the equivalent error for `sum(stock_value) as value`.

Frappe 16 rejects SQL functions in string SELECT fields. Its supported form is a
function dictionary with an alias, for example `{"SUM": "debit", "as": "debit"}`.
Frappe 14/15 use the older string format. See the
[Frappe 16 SELECT validator and function parser](https://github.com/frappe/frappe/blob/version-16/frappe/database/query.py).

The existing reports query engine already detects this difference. The accounting
endpoint now uses the same detection for all three sums: GL debit, GL credit and
Bin stock value. This restores the query path for profit/loss, cash/bank,
receivables, payables and inventory. The response format and accounting arithmetic
stay the same. Queries still use `frappe.get_list` with the existing document,
field and row permissions, allowed items/warehouses, company/date filters,
finance-book rules, cancellation/opening exclusions, and complete-scope limits.

## Apply

The download `Esafe-BLABS-Accounting-SELECT-Hotfix.zip` has an `esafe_reports/`
folder containing the corrected backend file, its existing query-engine helper,
regression tests, this guide and the license. Apply it to the existing reports-app
checkout through the normal release workflow; `esafe_reports/` is an archive root,
not an instruction to rename your installed app folder.

For Frappe Cloud, deploy the updated reports-app release and restart through the
normal bench deployment process. For a self-hosted bench, after updating the app
checkout, run from the bench directory:

```sh
bench --site <actual-site-name> clear-cache
bench restart
```

Use the real bench site name (which can differ from a custom domain). This patch
adds no schema or frontend change, so it requires no migration, frontend rebuild,
Android APK reinstall, or iPhone Home Screen reinstall.

Then reopen ESAFE, select Home, choose the company and date range, and tap Refresh.
Check a known period and compare its figures with the existing accounting reports.
An empty period should show zero figures, with no margin when there is no income.
Restricted figures must still show unavailable rather than a fabricated zero.

## Validation and limits

- 13 accounting tests passed, including a regression that rejects string SQL
  functions under the Frappe 16 contract and executes actual sums against SQLite.
  It also checks the older Frappe 14/15 format, row visibility, company/date and
  finance-book scope, cancellations, opening entries, and restricted amount fields.
- Full standalone suite: 87 tests, 85 passed, 2 unrelated optional transport/runtime
  tests skipped because pywebpush and Werkzeug are absent in the standalone runner.
- Production-bundle browser checks passed for Accounting home, company/date
  filters, CSV, losses, permission revocation, offline recovery, 320px, Arabic/dark
  mode and empty company access. Browser responses are local fixtures.

No Osaka deployment or live financial reconciliation was performed from this
workspace. Local tests substitute the Frappe permission/database boundary; the
compatibility rule was checked against the official framework source.
