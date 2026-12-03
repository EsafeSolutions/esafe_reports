"""Live invoice sales and takings, independent of register closing or GL posting.

All child reads are restricted to a permission-filtered invoice allowlist. POS
consolidation Sales Invoices are excluded: their original POS Invoices survive.
"""

import re
from collections import defaultdict

import frappe
from frappe import _

from lumen_reports.integrations import lumenpos
from lumen_reports.mobile_catalog import MAX_SCOPE, _access, _range, _read, _text

SOURCES = ("POS Invoice", "Sales Invoice")
PAYMENT_FIELDS = ["mode_of_payment", "type", "base_amount"]


def invoice_scope(from_date, to_date, pos_profile="", *, totals=False, company=""):
	_access()
	_range(from_date, to_date)
	pos_profile = _text(pos_profile)
	company = _text(company)
	status = lumenpos.get_status()
	if not status["can_view"] or status["reason"]:
		frappe.throw(_("You do not have permission to view sales."), frappe.PermissionError)
	scopes, messages, partial = {}, [], False
	for doctype in SOURCES:
		if not frappe.db.exists("DocType", doctype):
			continue
		meta = frappe.get_meta(doctype)
		fields = ["name", "company"]
		filters = [["docstatus", "=", 1], ["posting_date", "between", [from_date, to_date]]]
		if company:
			filters.append(["company", "=", company])
		if pos_profile:
			filters.append(["pos_profile", "=", pos_profile])
		if doctype == "Sales Invoice":
			# Fail closed if a nonstandard schema cannot distinguish consolidations.
			if not meta.get_field("is_consolidated"):
				messages.append(_("ERP sales are unavailable because consolidation cannot be identified."))
				continue
			filters.append(["is_consolidated", "=", 0])
		if totals:
			fields += ["base_net_total", "base_grand_total", "base_change_amount", "is_return"]
		try:
			_read(doctype, list(dict.fromkeys(fields + ["posting_date", "pos_profile", "docstatus"] + (["is_consolidated"] if doctype == "Sales Invoice" else []))))
		except frappe.PermissionError:
			messages.append(_("{0} is unavailable with your current permissions.").format(doctype))
			continue
		if totals:
			# ESAFE links invoices to the register at submission, before it closes.
			for field in ("esafepos_session", "lumenpos_session", "pos_opening_entry"):
				if meta.get_field(field):
					try:
						_read(doctype, [field])
						fields.append(field)
					except frappe.PermissionError:
						pass
		rows = frappe.get_list(doctype, fields=fields, filters=filters, order_by="name asc", limit_page_length=MAX_SCOPE + 1)
		partial |= len(rows) > MAX_SCOPE
		scopes[doctype] = rows[:MAX_SCOPE]
	if not scopes:
		frappe.throw(_("You do not have permission to view invoice sales."), frappe.PermissionError)
	currency = frappe.db.get_single_value("Global Defaults", "default_currency") or ""
	companies = sorted({row["company"] for rows in scopes.values() for row in rows if row.get("company")})
	if company and company not in companies:
		companies.append(company)
	if companies:
		_read("Company", ["name", "default_currency"])
		visible = frappe.get_list("Company", fields=["name", "default_currency"], filters={"name": ["in", companies]}, limit_page_length=MAX_SCOPE * len(SOURCES) + 1)
		if {row["name"] for row in visible} != set(companies):
			frappe.throw(_("You need read access to the companies in this report."), frappe.PermissionError)
		currencies = {row["default_currency"] for row in visible}
		if len(currencies) != 1:
			frappe.throw(_("Select an outlet belonging to one company currency."))
		currency = currencies.pop()
	return scopes, currency, partial, messages


def payment_bucket(mode, kind):
	# ERPNext's Card modes commonly have type Bank; inspect the mode first.
	name = (mode or "").lower()
	if re.search(r"gift|voucher|store credit|loyalty|هدية", name):
		return "other"
	if re.search(r"card|visa|mastercard|amex|بطاق", name):
		return "card"
	if kind == "Cash":
		return "cash"
	if kind == "Bank":
		return "bank"
	return "other"


def _payments(doctype, invoices):
	_read("Sales Invoice Payment", PAYMENT_FIELDS, parent=doctype)
	table = frappe.qb.DocType("Sales Invoice Payment")
	rows = []
	for start in range(0, len(invoices), 1000):
		names = [row["name"] for row in invoices[start:start + 1000]]
		# System columns are SQL columns, not metadata DocFields. No resolver is
		# needed for this fixed query. Field access and parent row access are above.
		rows.extend(frappe.qb.from_(table).select(table.parent, table.mode_of_payment, table.type, table.base_amount)
			.where(table.parenttype == doctype).where(table.parentfield == "payments").where(table.parent.isin(names)).run(as_dict=True))
	return rows


def _shift(invoice, doctype):
	meta = frappe.get_meta(doctype)
	for field in ("esafepos_session", "lumenpos_session", "pos_opening_entry"):
		if invoice.get(field):
			return meta.get_field(field).options, invoice[field]
	return "", ""


@frappe.whitelist(methods=["GET"])
def get_summary(from_date, to_date, pos_profile="", company=""):
	scopes, currency, partial, messages = invoice_scope(from_date, to_date, pos_profile, totals=True, company=company)
	payments, shifts = {}, {}
	result = {"currency": currency, "partial": partial, "messages": messages, "net_sales": 0,
		"total_sales": 0, "returns": 0, "invoices": 0, "return_count": 0, "sources": [], "payments_available": True}
	for doctype, invoices in scopes.items():
		source = {"doctype": doctype, "net_sales": 0, "invoices": 0}
		by_name = {row["name"]: row for row in invoices}
		for invoice in invoices:
			amount = float(invoice.get("base_net_total") or 0)
			returned = bool(invoice.get("is_return"))
			result["net_sales"] += amount
			result["total_sales"] += float(invoice.get("base_grand_total") or 0)
			result["returns"] += abs(amount) if returned else 0
			result["return_count" if returned else "invoices"] += 1
			source["net_sales"] += amount
			source["invoices"] += 1
			shift_type, name = _shift(invoice, doctype)
			key = (shift_type, name)
			shift = shifts.setdefault(key, {"key": f"{shift_type}:{name}", "name": name, "status": "", "net_sales": 0, "invoices": 0, "returns": 0})
			shift["net_sales"] += amount
			shift["invoices"] += 1
			shift["returns"] += abs(amount) if returned else 0
		result["sources"].append(source)
		if not invoices:
			continue
		try:
			rows = _payments(doctype, invoices)
		except frappe.PermissionError:
			result["payments_available"] = False
			messages.append(_("Payment totals are unavailable with your current permissions."))
			continue
		invoice_payments = defaultdict(list)
		for row in rows:
			invoice_payments[row["parent"]].append(row)
		for name, rows in invoice_payments.items():
			change = float(by_name[name].get("base_change_amount") or 0)
			cash = next((row for row in rows if row.get("type") == "Cash"), None)
			if change and cash is None:
				# Never misstate tender as cash takings if the change mode is hidden.
				result["payments_available"] = False
				messages.append(_("Payment totals are unavailable because cash change cannot be allocated."))
			for row in rows:
				mode = row.get("mode_of_payment") or _("Other")
				bucket = payment_bucket(mode, row.get("type"))
				payment = payments.setdefault((mode, bucket), {"mode": mode, "bucket": bucket, "amount": 0})
				payment["amount"] += float(row.get("base_amount") or 0) - (change if row is cash else 0)
	for shift_type in {key[0] for key in shifts if key[0]}:
		try:
			_read(shift_type, ["name", "status"])
			names = [name for kind, name in shifts if kind == shift_type]
			for row in frappe.get_list(shift_type, fields=["name", "status"], filters={"name": ["in", names]}, limit_page_length=MAX_SCOPE * len(SOURCES) + 1):
				shifts[(shift_type, row["name"])]["status"] = row.get("status") or ""
		except frappe.PermissionError:
			pass
	result["average_basket"] = (result["net_sales"] + result["returns"]) / result["invoices"] if result["invoices"] else 0
	result["payments"] = sorted(payments.values(), key=lambda row: (-row["amount"], row["mode"])) if result["payments_available"] else []
	result["payment_totals"] = {key: sum(row["amount"] for row in payments.values() if row["bucket"] == key) if result["payments_available"] else None for key in ("cash", "card", "bank", "other")}
	result["shifts"] = sorted(shifts.values(), key=lambda row: (-row["net_sales"], row["key"]))
	result["messages"] = list(dict.fromkeys(messages))
	return result
