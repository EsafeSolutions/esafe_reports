# Item valuation rates — 29 November 2026

Products and Inventory show **Valuation rate** beneath each item name, alongside
the existing selling price and stock. Item details show each warehouse's recorded
rate. CSV exports include valuation currency, minimum/maximum rate and stock UOM.

The source is the permission-checked `Bin.valuation_rate`, expressed per Item stock
unit, with currency read from the visible warehouse's company. This is the recorded
stock valuation rate, not a supplier quotation or a calculated checkout price.
ERPNext defines the [Bin valuation field](https://raw.githubusercontent.com/frappe/erpnext/version-15/erpnext/stock/doctype/bin/bin.json)
and the [warehouse company link](https://raw.githubusercontent.com/frappe/erpnext/version-15/erpnext/stock/doctype/warehouse/warehouse.json).

- A single recorded rate is shown directly. Different warehouse rates appear as a
  minimum–maximum range, with exact rates available in item details. Inventory's
  warehouse filter narrows the displayed rate too.
- Different currencies stay separate; the app does not average rates or assume an
  exchange rate. Selling UOM and valuation stock UOM are shown independently.
- A recorded zero remains zero. Missing, non-finite, incomplete or inaccessible
  valuation is shown as a dash. No buying-price fallback is fabricated. The display
  supports up to six decimal places for small unit rates; CSV retains numeric data.
- Cost access requires read access to the Bin valuation field, warehouse company
  and company currency. Existing Item/Bin/Warehouse row restrictions apply. Denying
  cost access does not remove otherwise readable stock quantities.
- CSV has one row per item and valuation currency; an item without valuation still
  has a row with blank cost cells. Rates are per stock UOM, not the selling UOM.

## Deployment

The changed files are in the workspace. The optional
`downloads/Esafe-BLABS-Valuation-Source-Update.zip` contains the valuation source
files and tests for applying to the existing reports-app release checkout. It is
a source update, not a complete server installation or prebuilt frontend package.
Apply it through the normal source/release workflow, build the frontend using
`cd frontend` and `npm run build`, and deploy/restart the updated reports app.
The built frontend is also regenerated in this checkout, following repository
conventions. No database migration or APK reinstall is required. Nothing was
deployed to the live Osaka site from this workspace.

## Verification

Python permission/data checks cover company currency, inaccessible warehouses,
hidden valuation fields, zero/missing values, separate currency ranges and capped
stock results. Node tests check labels, small rates and numeric export/UOM handling.
Chrome checks the production bundle's list, item details, warehouse changes, denied
cost access, CSV and responsive layouts, including the supplied 510×908 screenshot
size, plus 320×740, 390×844 and 1440×1000. Light/dark and Arabic layouts are checked.

Browser/IAB could not reach Windows loopback (`ERR_CONNECTION_TIMED_OUT`), so local
Chrome through Playwright was used. Browser data is an isolated fixture, not real
ERP inventory. Live-rate reconciliation remains a post-deployment check.

Visual comparison uses the user's supplied Products screenshot as the reference.
The current layout, Jakarta Sans, white/navy/teal palette, dividers, controls and
selling-price/stock column are retained. The requested valuation line and details
are intentional additions. The shared checkout's separate Home/accounting work is
preserved. Captures are inspected at native browser scale using `view_image`.
