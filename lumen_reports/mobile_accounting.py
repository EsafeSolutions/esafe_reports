"""Read-only, company-currency accounting figures for the mobile home page."""

from decimal import Decimal

import frappe
from frappe import _

from lumen_reports import query_engine
from lumen_reports.mobile_catalog import _access, _range, _read, _text

MAX_SCOPE = 20000


def _scope(doctype, fields, filters):
	_read(doctype, fields + list(filters))
	rows = frappe.get_list(
		doctype, fields=fields, filters=filters, order_by="name asc", limit_page_length=MAX_SCOPE + 1
	)
	if len(rows) > MAX_SCOPE:
		frappe.throw(_("Too many records to show a complete total. Ask your administrator to narrow your access."))
	return rows


@frappe.whitelist(methods=["GET"])
def get_companies():
	_access()
	return _scope("Company", ["name", "default_currency"], {})


def _decimal(value):
	return Decimal(str(value or 0))


def _sum_select(field, alias):
	"""Fixed accounting columns in the SELECT format accepted by this Frappe."""
	if query_engine._dict_selects():
		return {"SUM": field, "as": alias}
	return f"sum({field}) as {alias}"


def _ledger(company, accounts, to_date, finance_book, from_date=None):
	"""Group on the server without bypassing GL Entry row or field permissions."""
	_read("GL Entry", ["account", "company", "posting_date", "debit", "credit", "is_cancelled", "finance_book", "voucher_type", "is_opening"])
	result = []
	for start in range(0, len(accounts), 500):
		filters = [
			["company", "=", company], ["is_cancelled", "=", 0],
			["account", "in", accounts[start:start + 500]],
			["posting_date", "<=", to_date],
		]
		if from_date:
			filters += [["posting_date", ">=", from_date], ["is_opening", "=", "No"], ["voucher_type", "!=", "Period Closing Voucher"]]
		rows = frappe.get_list(
			"GL Entry", fields=["account", _sum_select("debit", "debit"), _sum_select("credit", "credit")],
			filters=filters,
			or_filters=[["finance_book", "is", "not set"], ["finance_book", "=", finance_book or ""]],
			group_by="account", order_by="account asc", limit_page_length=501,
		)
		if len(rows) > 500:
			frappe.throw(_("Could not load complete ledger totals."))
		result.extend(rows)
	return result


def _profit_loss(company, first, last, finance_book):
	accounts = _scope("Account", ["name", "root_type", "account_type"], {"company": company, "is_group": 0, "root_type": ["in", ["Income", "Expense"]]})
	lookup = {row["name"]: row for row in accounts}
	revenue = costs = expenses = Decimal(0)
	for row in _ledger(company, list(lookup), last, finance_book, first):
		account = lookup[row["account"]]
		amount = _decimal(row["debit"]) - _decimal(row["credit"])
		if account["root_type"] == "Income":
			revenue -= amount
		elif account["account_type"] == "Cost of Goods Sold":
			costs += amount
		else:
			expenses += amount
	profit = revenue - costs - expenses
	return {key: float(value) for key, value in {
		"revenue": revenue, "cost_of_goods_sold": costs, "gross_profit": revenue - costs,
		"expenses": expenses, "net_profit": profit,
	}.items()} | {"net_margin": float(profit / revenue * 100) if revenue else None}


def _balances(company, last, finance_book):
	accounts = _scope("Account", ["name", "account_type"], {"company": company, "is_group": 0, "account_type": ["in", ["Cash", "Bank", "Receivable", "Payable"]]})
	lookup = {row["name"]: row["account_type"] for row in accounts}
	totals = {"cash_and_bank": Decimal(0), "receivables": Decimal(0), "payables": Decimal(0)}
	for row in _ledger(company, list(lookup), last, finance_book):
		kind = lookup[row["account"]]
		key = "receivables" if kind == "Receivable" else "payables" if kind == "Payable" else "cash_and_bank"
		amount = _decimal(row["debit"]) - _decimal(row["credit"])
		totals[key] += -amount if kind == "Payable" else amount
	return {key: float(value) for key, value in totals.items()}


def _inventory(company):
	warehouses = _scope("Warehouse", ["name"], {"company": company, "is_group": 0})
	items = _scope("Item", ["name"], {})
	_read("Bin", ["warehouse", "item_code", "stock_value"])
	if not warehouses or not items:
		return {"value": 0}
	rows = frappe.get_list("Bin", fields=[_sum_select("stock_value", "value")], filters={
		"warehouse": ["in", [row["name"] for row in warehouses]],
		"item_code": ["in", [row["name"] for row in items]],
	}, limit_page_length=1)
	return {"value": float(_decimal(rows[0].get("value"))) if rows else 0}


@frappe.whitelist(methods=["GET"])
def get_summary(company, from_date, to_date):
	_access()
	_range(from_date, to_date)
	company = _text(company, "company")
	_read("Company", ["name", "default_currency", "default_finance_book"])
	companies = frappe.get_list("Company", fields=["name", "default_currency", "default_finance_book"], filters={"name": company}, limit_page_length=1)
	if not company or not companies:
		frappe.throw(_("Choose a company you can access."), frappe.PermissionError)
	selected = companies[0]
	result = {"company": company, "currency": selected["default_currency"], "from_date": from_date, "to_date": to_date,
		"inventory_as_of": frappe.utils.nowdate(), "profit_loss": None, "balances": None, "inventory": None, "errors": {}}
	for key, read in (
		("profit_loss", lambda: _profit_loss(company, from_date, to_date, selected.get("default_finance_book"))),
		("balances", lambda: _balances(company, to_date, selected.get("default_finance_book"))),
		("inventory", lambda: _inventory(company)),
	):
		try:
			result[key] = read()
		except frappe.PermissionError:
			result["errors"][key] = _("Unavailable with your current permissions.")
		except frappe.ValidationError as error:
			result["errors"][key] = str(error)
	return result
