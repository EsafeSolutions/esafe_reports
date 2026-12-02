"""Accounting arithmetic, complete scopes, and read permissions without a live site."""
import importlib.util
import re
import sqlite3
import sys
import unittest
from pathlib import Path
from types import ModuleType, SimpleNamespace
from unittest.mock import Mock, patch


class AccountingTests(unittest.TestCase):
    def setUp(self):
        f = self.frappe = ModuleType("frappe")
        f.__version__ = "16.0.0"
        f._ = lambda s: s
        f.whitelist = lambda **kw: lambda fn: fn
        f.PermissionError = PermissionError
        f.ValidationError = ValueError
        f.throw = lambda message, error=ValueError: (_ for _ in ()).throw(error(message))
        f.session = SimpleNamespace(user="viewer@example.com")
        f.get_roles = Mock(return_value=["Lumen Viewer"])
        f.has_permission = Mock(return_value=True)
        f.get_list = Mock(return_value=[])
        f.utils = SimpleNamespace(nowdate=lambda: "2026-11-29")
        model = ModuleType("frappe.model")
        self.allowed = {"name", "default_currency", "default_finance_book", "company", "is_group", "root_type", "account_type", "account", "posting_date", "debit", "credit", "is_cancelled", "finance_book", "voucher_type", "is_opening", "warehouse", "item_code", "stock_value"}
        model.get_permitted_fields = Mock(side_effect=lambda *a, **kw: list(self.allowed))
        package = ModuleType("lumen_reports")
        integrations = ModuleType("lumen_reports.integrations")
        integrations.lumenpos = SimpleNamespace()
        patched = patch.dict(sys.modules, {"frappe": f, "frappe.model": model, "lumen_reports": package, "lumen_reports.integrations": integrations})
        patched.start()
        self.addCleanup(patched.stop)
        root = Path(__file__).resolve().parents[1] / "lumen_reports"
        def load(name, filename):
            spec = importlib.util.spec_from_file_location(name, root / filename)
            module = importlib.util.module_from_spec(spec)
            sys.modules[name] = module
            spec.loader.exec_module(module)
            return module
        package.query_engine = load("lumen_reports.query_engine", "query_engine.py")
        load("lumen_reports.mobile_catalog", "mobile_catalog.py")
        self.api = load("accounting_under_test", "mobile_accounting.py")
        self.company = {"name": "Esafe", "default_currency": "LKR", "default_finance_book": "Standard"}

    def summary(self):
        return self.api.get_summary("Esafe", "2026-11-01", "2026-11-29")

    def test_guest_and_non_reporting_user_cannot_read_accounts(self):
        self.frappe.session.user = "Guest"
        with self.assertRaises(PermissionError): self.api.get_companies()
        self.frappe.session.user = "staff@example.com"
        self.frappe.get_roles.return_value = ["Sales User"]
        with self.assertRaises(PermissionError): self.summary()
        self.frappe.get_list.assert_not_called()

    def test_company_visibility_and_currency_are_required(self):
        with self.assertRaises(PermissionError): self.summary()
        self.allowed.remove("default_currency")
        self.frappe.get_list.reset_mock()
        with self.assertRaises(PermissionError): self.api.get_companies()
        self.frappe.get_list.assert_not_called()

    def test_invalid_dates_fail_before_reads(self):
        for first, last in [("2026-12-01", "2026-11-01"), ("2026-02-30", "2026-03-01"), ("2024-01-01", "2026-01-01")]:
            with self.subTest(first=first), self.assertRaises(ValueError):
                self.api.get_summary("Esafe", first, last)
        self.frappe.get_list.assert_not_called()

    def test_profit_loss_uses_credit_income_and_debit_expenses_with_returns(self):
        self.frappe.get_list.side_effect = [
            [{"name": "Sales", "root_type": "Income", "account_type": "Income Account"}, {"name": "Cost", "root_type": "Expense", "account_type": "Cost of Goods Sold"}, {"name": "Rent", "root_type": "Expense", "account_type": "Expense Account"}],
            [{"account": "Sales", "debit": 100, "credit": 1100}, {"account": "Cost", "debit": 650, "credit": 50}, {"account": "Rent", "debit": 150, "credit": 0}],
        ]
        result = self.api._profit_loss("Esafe", "2026-11-01", "2026-11-29", "Standard")
        self.assertEqual(result, {"revenue": 1000, "cost_of_goods_sold": 600, "gross_profit": 400, "expenses": 150, "net_profit": 250, "net_margin": 25})
        query = self.frappe.get_list.call_args.kwargs
        for condition in [["company", "=", "Esafe"], ["is_cancelled", "=", 0], ["is_opening", "=", "No"], ["voucher_type", "!=", "Period Closing Voucher"], ["posting_date", ">=", "2026-11-01"], ["posting_date", "<=", "2026-11-29"], ["account", "in", ["Sales", "Cost", "Rent"]]]:
            self.assertIn(condition, query["filters"])
        self.assertEqual(query["or_filters"], [["finance_book", "is", "not set"], ["finance_book", "=", "Standard"]])

    def test_no_income_has_no_percentage_and_losses_stay_negative(self):
        self.frappe.get_list.side_effect = [[{"name": "Rent", "root_type": "Expense", "account_type": "Expense Account"}], [{"account": "Rent", "debit": "0.3", "credit": "0.1"}]]
        result = self.api._profit_loss("Esafe", "2026-11-01", "2026-11-29", "")
        self.assertEqual(result["net_profit"], -0.2)
        self.assertIsNone(result["net_margin"])

    def test_balances_include_opening_entries_and_history_before_the_period(self):
        self.frappe.get_list.side_effect = [
            [{"name": "Cash", "account_type": "Cash"}, {"name": "Bank", "account_type": "Bank"}, {"name": "Debtors", "account_type": "Receivable"}, {"name": "Creditors", "account_type": "Payable"}],
            [{"account": "Cash", "debit": 500, "credit": 100}, {"account": "Bank", "debit": 0, "credit": 50}, {"account": "Debtors", "debit": 200, "credit": 80}, {"account": "Creditors", "debit": 25, "credit": 225}],
        ]
        self.assertEqual(self.api._balances("Esafe", "2026-11-29", ""), {"cash_and_bank": 350, "receivables": 120, "payables": 200})
        query = self.frappe.get_list.call_args.kwargs
        self.assertFalse(any(c[0] == "is_opening" or c[0] == "posting_date" and c[1] == ">=" for c in query["filters"]))

    def test_inventory_uses_valuation_and_explicit_permitted_items_and_warehouses(self):
        self.frappe.get_list.side_effect = [[{"name": "Allowed warehouse"}], [{"name": "TEA"}], [{"value": "1250.75"}]]
        self.assertEqual(self.api._inventory("Esafe"), {"value": 1250.75})
        queries = self.frappe.get_list.call_args_list
        self.assertEqual(queries[0].kwargs["filters"]["company"], "Esafe")
        self.assertEqual(queries[-1].kwargs["filters"], {"warehouse": ["in", ["Allowed warehouse"]], "item_code": ["in", ["TEA"]]})
        self.assertEqual(queries[-1].kwargs["fields"], [{"SUM": "stock_value", "as": "value"}])

    def test_restricted_valuation_field_is_never_read(self):
        self.allowed.remove("stock_value")
        with self.assertRaises(PermissionError): self.api._inventory("Esafe")
        self.assertFalse(any(call.args[0] == "Bin" for call in self.frappe.get_list.call_args_list))

    def test_unavailable_sections_are_null_and_other_sections_still_load(self):
        self.frappe.get_list.return_value = [self.company]
        with patch.object(self.api, "_profit_loss", side_effect=PermissionError), patch.object(self.api, "_balances", return_value={"cash_and_bank": 0}), patch.object(self.api, "_inventory", return_value={"value": 500}):
            result = self.summary()
        self.assertIsNone(result["profit_loss"])
        self.assertIn("profit_loss", result["errors"])
        self.assertEqual(result["balances"]["cash_and_bank"], 0)
        self.assertEqual(result["inventory"]["value"], 500)
        self.assertEqual(result["currency"], "LKR")
        self.assertEqual(result["inventory_as_of"], "2026-11-29")

    def test_scope_caps_do_not_return_incomplete_totals(self):
        self.api.MAX_SCOPE = 2
        self.frappe.get_list.return_value = [{"name": str(i)} for i in range(3)]
        with self.assertRaises(ValueError): self.api._scope("Item", ["name"], {})

    def test_ledger_reads_are_batched_without_truncating_accounts(self):
        names = [f"Account {i}" for i in range(501)]
        self.api._ledger("Esafe", names, "2026-11-29", "")
        queries = self.frappe.get_list.call_args_list
        self.assertEqual(len(queries), 2)
        self.assertEqual(len(queries[0].kwargs["filters"][2][2]), 500)
        self.assertEqual(queries[1].kwargs["filters"][2][2], ["Account 500"])

    def test_summary_executes_on_old_and_new_select_grammars_with_scope_and_row_permissions(self):
        """Reject the screenshot's SQL strings on v16, then execute real sums in SQLite.

        The adapter substitutes Frappe's get_list boundary, including SELECT grammar
        and a row-visibility condition. All accounting code and arithmetic are real.
        """
        connection = sqlite3.connect(":memory:")
        connection.row_factory = sqlite3.Row
        self.addCleanup(connection.close)
        connection.executescript('''
            CREATE TABLE Company (name TEXT, default_currency TEXT, default_finance_book TEXT, visible INT DEFAULT 1);
            INSERT INTO Company (name, default_currency, default_finance_book) VALUES ('Esafe', 'LKR', 'Standard');
            CREATE TABLE Account (name TEXT, company TEXT DEFAULT 'Esafe', is_group INT DEFAULT 0, root_type TEXT, account_type TEXT, visible INT DEFAULT 1);
            INSERT INTO Account (name, root_type, account_type) VALUES
                ('Sales', 'Income', 'Income Account'), ('Cost', 'Expense', 'Cost of Goods Sold'), ('Rent', 'Expense', 'Expense Account'),
                ('Cash', 'Asset', 'Cash'), ('Bank', 'Asset', 'Bank'), ('Debtors', 'Asset', 'Receivable'), ('Creditors', 'Liability', 'Payable');
            CREATE TABLE "GL Entry" (name TEXT, account TEXT, debit NUMERIC DEFAULT 0, credit NUMERIC DEFAULT 0,
                company TEXT DEFAULT 'Esafe', posting_date TEXT DEFAULT '2026-11-15', is_cancelled INT DEFAULT 0,
                finance_book TEXT DEFAULT 'Standard', is_opening TEXT DEFAULT 'No', voucher_type TEXT DEFAULT 'Journal Entry', visible INT DEFAULT 1);
            INSERT INTO "GL Entry" (account, debit, credit, finance_book) VALUES
                ('Sales', 100, 1100, 'Standard'), ('Cost', 650, 50, NULL), ('Rent', 150, 0, ''),
                ('Cash', 500, 100, 'Standard'), ('Bank', 0, 50, 'Standard'), ('Debtors', 200, 80, 'Standard'), ('Creditors', 25, 225, 'Standard');
            INSERT INTO "GL Entry" (account, credit, visible) VALUES ('Sales', 50000, 0), ('Cash', 50000, 0);
            INSERT INTO "GL Entry" (account, credit, company) VALUES ('Sales', 10000, 'Other');
            INSERT INTO "GL Entry" (account, credit, is_cancelled) VALUES ('Sales', 10000, 1);
            INSERT INTO "GL Entry" (account, credit, finance_book) VALUES ('Sales', 10000, 'Other');
            INSERT INTO "GL Entry" (account, credit, posting_date) VALUES ('Sales', 10000, '2026-10-01'), ('Sales', 10000, '2026-12-01');
            INSERT INTO "GL Entry" (account, credit, is_opening) VALUES ('Sales', 10000, 'Yes');
            INSERT INTO "GL Entry" (account, credit, voucher_type) VALUES ('Sales', 10000, 'Period Closing Voucher');
            CREATE TABLE Warehouse (name TEXT, company TEXT, is_group INT DEFAULT 0, visible INT DEFAULT 1);
            INSERT INTO Warehouse (name, company) VALUES ('Allowed warehouse', 'Esafe'), ('Other warehouse', 'Other');
            CREATE TABLE Item (name TEXT, visible INT DEFAULT 1);
            INSERT INTO Item VALUES ('TEA', 1), ('HIDDEN', 0);
            CREATE TABLE Bin (warehouse TEXT, item_code TEXT, stock_value NUMERIC, visible INT DEFAULT 1);
            INSERT INTO Bin VALUES ('Allowed warehouse', 'TEA', 1250.75, 1), ('Other warehouse', 'TEA', 10000, 1),
                ('Allowed warehouse', 'HIDDEN', 10000, 1), ('Allowed warehouse', 'TEA', 50000, 0);
        ''')

        def get_list(doctype, fields, filters, **options):
            self.assertFalse(options.get("ignore_permissions"))
            selects = []
            for field in fields:
                if isinstance(field, dict):
                    if int(self.frappe.__version__.split('.')[0]) < 16:
                        raise ValueError('This Frappe requires string aggregate SELECTs')
                    self.assertEqual(set(field), {'SUM', 'as'})
                    selects.append(f'SUM("{field["SUM"]}") AS "{field["as"]}"')
                elif match := re.fullmatch(r'sum\(([a-z_]+)\) as ([a-z_]+)', field):
                    if int(self.frappe.__version__.split('.')[0]) >= 16:
                        raise ValueError('SQL functions are not allowed as strings in SELECT')
                    selects.append(f'SUM("{match[1]}") AS "{match[2]}"')
                else:
                    self.assertRegex(field, r'^[a-z_]+$')
                    selects.append(f'"{field}"')
            parameters = []

            def condition(entry):
                field, operator, value = entry
                column = f'"{field}"'
                if operator == 'is' and value == 'not set':
                    return f'({column} IS NULL OR {column} = \'\')'
                if operator == 'in':
                    parameters.extend(value)
                    return f'{column} IN ({",".join("?" for _ in value)})'
                self.assertIn(operator, {'=', '!=', '>=', '<='})
                parameters.append(value)
                return f'{column} {operator} ?'

            if isinstance(filters, dict):
                filters = [[field, *(value if isinstance(value, list) else ['=', value])] for field, value in filters.items()]
            clauses = ['visible = 1', *[condition(entry) for entry in filters]]
            if options.get('or_filters'):
                clauses.append('(' + ' OR '.join(condition(entry) for entry in options['or_filters']) + ')')
            sql = f'SELECT {", ".join(selects)} FROM "{doctype}" WHERE ' + ' AND '.join(clauses)
            if options.get('group_by'):
                sql += f' GROUP BY "{options["group_by"]}"'
            if options.get('order_by'):
                sql += ' ORDER BY ' + options['order_by']
            sql += ' LIMIT ?'
            parameters.append(options.get('limit_page_length', 20))
            return [dict(row) for row in connection.execute(sql, parameters)]

        self.frappe.get_list.side_effect = get_list
        for version in ['14.0.0', '15.0.0', '16.0.0', '16.1.0-dev']:
            with self.subTest(version=version):
                self.frappe.__version__ = version
                result = self.summary()
                self.assertEqual(result['errors'], {})
                self.assertEqual(result['profit_loss'], {'revenue': 1000, 'cost_of_goods_sold': 600, 'gross_profit': 400, 'expenses': 150, 'net_profit': 250, 'net_margin': 25})
                self.assertEqual(result['balances'], {'cash_and_bank': 350, 'receivables': 120, 'payables': 200})
                self.assertEqual(result['inventory'], {'value': 1250.75})

    def test_restricted_ledger_amounts_fail_before_any_query(self):
        self.allowed.remove('credit')
        with self.assertRaises(PermissionError):
            self.api._ledger('Esafe', ['Sales'], '2026-11-29', 'Standard')
        self.frappe.get_list.assert_not_called()


if __name__ == "__main__":
    unittest.main()
