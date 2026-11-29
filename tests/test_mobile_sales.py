"""Real SQL against SQLite: live invoices, returns, payments and open shifts."""

from unittest.mock import Mock

import test_report_engine_child_fields as child_tests


class MobileSalesTests(child_tests.ReportEngineChildFieldTests):
    def setUp(self):
        super().setUp()
        self.connection.executescript('''
            CREATE TABLE "tabSales Invoice Item" (
                name TEXT, parent TEXT, parenttype TEXT, parentfield TEXT,
                item_code TEXT, base_net_amount REAL, stock_qty REAL
            );
            INSERT INTO "tabSales Invoice Item" VALUES
                ('erp', 'DIRECT', 'Sales Invoice', 'items', 'TEA', 40, 1),
                ('double', 'CONSOLIDATED', 'Sales Invoice', 'items', 'TEA', 75, 1.5);
            CREATE TABLE "tabSales Invoice Payment" (
                parent TEXT, parenttype TEXT, parentfield TEXT, mode_of_payment TEXT,
                type TEXT, base_amount REAL
            );
            INSERT INTO "tabSales Invoice Payment" VALUES
                ('VISIBLE', 'POS Invoice', 'payments', 'Cash', 'Cash', 120),
                ('RETURN', 'POS Invoice', 'payments', 'Cash', 'Cash', -25),
                ('DIRECT', 'Sales Invoice', 'payments', 'Visa Card', 'Bank', 30),
                ('DIRECT', 'Sales Invoice', 'payments', 'Wire', 'Bank', 10),
                ('DIRECT', 'Sales Invoice', 'payments', 'Wallet', 'General', 4),
                ('CONSOLIDATED', 'Sales Invoice', 'payments', 'Cash', 'Cash', 75),
                ('HIDDEN', 'POS Invoice', 'payments', 'Cash', 'Cash', 900),
                ('VISIBLE', 'Sales Invoice', 'payments', 'Cash', 'Cash', 999),
                ('VISIBLE', 'POS Invoice', 'other_table', 'Cash', 'Cash', 999);
        ''')
        for doctype in ("POS Invoice", "Sales Invoice"):
            self.metadata[doctype] = child_tests.Meta(
                posting_date=("Date", None), pos_profile=("Link", "POS Profile"), company=("Link", "Company"),
                base_net_total=("Currency", None), base_grand_total=("Currency", None),
                base_change_amount=("Currency", None), is_return=("Check", None),
                is_consolidated=("Check", None), esafepos_session=("Link", "POS Register Session"),
            )
        self.metadata["Sales Invoice Item"] = self.metadata["POS Invoice Item"]
        self.metadata["Company"] = child_tests.Meta(default_currency=("Data", None))
        self.metadata["Sales Invoice Payment"] = child_tests.Meta(True, mode_of_payment=("Link", "Mode of Payment"), type=("Data", None), base_amount=("Currency", None))
        self.metadata["POS Register Session"] = child_tests.Meta(status=("Data", None))
        self.frappe.db.exists = lambda kind, dt: dt in ("POS Invoice", "Sales Invoice")
        self.records = {
            "POS Invoice": [
                {"name": "VISIBLE", "company": "Shop", "docstatus": 1, "posting_date": "2026-11-28", "pos_profile": "Till", "base_net_total": 100, "base_grand_total": 110, "base_change_amount": 10, "is_return": 0, "esafepos_session": "OPEN-SHIFT"},
                {"name": "RETURN", "company": "Shop", "docstatus": 1, "posting_date": "2026-11-28", "pos_profile": "Till", "base_net_total": -25, "base_grand_total": -25, "base_change_amount": 0, "is_return": 1, "esafepos_session": "OPEN-SHIFT"},
                {"name": "DRAFT", "docstatus": 0, "posting_date": "2026-11-28", "pos_profile": "Till", "base_net_total": 999},
                {"name": "CANCELLED", "docstatus": 2, "posting_date": "2026-11-28", "pos_profile": "Till", "base_net_total": 999},
            ],
            "Sales Invoice": [
                {"name": "DIRECT", "company": "Shop", "docstatus": 1, "posting_date": "2026-11-28", "pos_profile": "Till", "is_consolidated": 0, "base_net_total": 40, "base_grand_total": 44, "base_change_amount": 0, "is_return": 0, "esafepos_session": "OPEN-SHIFT"},
                {"name": "CONSOLIDATED", "company": "Shop", "docstatus": 1, "posting_date": "2026-11-28", "pos_profile": "Till", "is_consolidated": 1, "base_net_total": 75},
            ],
            "Company": [{"name": "Shop", "default_currency": "LKR"}],
            "POS Register Session": [{"name": "OPEN-SHIFT", "status": "Open"}],
            "Item": [{"name": "TEA", "item_name": "Tea", "item_group": "Beverages", "stock_uom": "Nos"}],
        }
        self.frappe.get_list = Mock(side_effect=self.get_list)

    def get_list(self, doctype, **kwargs):
        rows = self.records[doctype]
        filters = kwargs.get("filters", [])
        if isinstance(filters, list):
            for field, op, value in filters:
                if op == "=":
                    rows = [row for row in rows if row.get(field) == value]
                elif op == "between":
                    rows = [row for row in rows if value[0] <= row.get(field, "") <= value[1]]
        return [{field: row.get(field) for field in kwargs["fields"]} for row in rows][:kwargs.get("limit_page_length", 100)]

    def test_live_summary_nets_returns_and_change_without_closing_shift_or_duplicate_erp(self):
        result = self.mobile_sales.get_summary("2026-11-28", "2026-11-28", "Till")
        self.assertEqual((result["net_sales"], result["total_sales"], result["returns"]), (115, 129, 25))
        self.assertEqual((result["invoices"], result["return_count"], result["average_basket"]), (2, 1, 70))
        self.assertEqual(result["payment_totals"], {"cash": 85, "card": 30, "bank": 10, "other": 4})
        self.assertEqual((result["shifts"][0]["status"], result["shifts"][0]["net_sales"]), ("Open", 115))
        self.assertEqual([row["net_sales"] for row in result["sources"]], [75, 40])
        self.assertFalse(result["partial"])

    def test_category_and_product_sales_execute_with_permitted_invoice_scope(self):
        for group, label in (("category", "Beverages"), ("product", "Tea")):
            result = self.mobile_catalog.get_sales("2026-11-28", "2026-11-28", group_by=group)
            self.assertEqual(result["net_sales"], 115)
            self.assertEqual((result["rows"][0]["label"], result["rows"][0]["quantity"]), (label, 2.5))

    def test_denied_payment_fields_show_unknown_and_keep_sales_readable(self):
        read = self.mobile_sales._read
        def restricted(dt, fields, parent=None):
            if dt == "Sales Invoice Payment":
                raise PermissionError()
            return read(dt, fields, parent)
        self.mobile_sales._read = restricted
        result = self.mobile_sales.get_summary("2026-11-28", "2026-11-28")
        self.assertEqual(result["net_sales"], 115)
        self.assertFalse(result["payments_available"])
        self.assertIsNone(result["payment_totals"]["cash"])
        self.assertEqual(result["payments"], [])
        self.assertEqual(self.statements, [])

    def test_denied_erp_source_is_excluded_with_visible_message(self):
        self.frappe.has_permission.side_effect = lambda dt, *args: dt != "Sales Invoice"
        result = self.mobile_sales.get_summary("2026-11-28", "2026-11-28")
        self.assertEqual(result["net_sales"], 75)
        self.assertTrue(any("Sales Invoice" in message for message in result["messages"]))
        self.assertFalse(any(call.args[0] == "Sales Invoice" for call in self.frappe.get_list.call_args_list))

    def test_date_and_outlet_filters_apply_to_both_sources(self):
        for first, outlet in (("2026-11-27", "Till"), ("2026-11-28", "Other")):
            result = self.mobile_sales.get_summary(first, first, outlet)
            self.assertEqual(result["net_sales"], 0)
            self.assertEqual(result["invoices"], 0)
            self.assertEqual(result["shifts"], [])

    def test_shift_close_does_not_change_totals(self):
        before = self.mobile_sales.get_summary("2026-11-28", "2026-11-28")
        self.records["POS Register Session"][0]["status"] = "Closed"
        self.records["Sales Invoice"].append({**self.records["Sales Invoice"][1], "name": "ANOTHER-CONSOLIDATION"})
        after = self.mobile_sales.get_summary("2026-11-28", "2026-11-28")
        self.assertEqual(after["net_sales"], before["net_sales"])
        self.assertEqual(after["payment_totals"], before["payment_totals"])
        self.assertEqual(after["shifts"][0]["status"], "Closed")

    def test_gift_cards_and_wallets_remain_other_methods(self):
        for mode, kind, expected in (("Visa Card", "Bank", "card"), ("Gift Card", "General", "other"), ("Wallet", "Phone", "other"), ("Store Credit", "General", "other"), ("Wire transfer", "Bank", "bank"), ("Notes", "Cash", "cash")):
            self.assertEqual(self.mobile_sales.payment_bucket(mode, kind), expected)

    def test_multi_currency_scope_is_rejected_before_payment_sql(self):
        self.records["Sales Invoice"][0]["company"] = "Other"
        self.records["Company"].append({"name": "Other", "default_currency": "USD"})
        with self.assertRaises(ValueError):
            self.mobile_sales.get_summary("2026-11-28", "2026-11-28")
        self.assertEqual(self.statements, [])
