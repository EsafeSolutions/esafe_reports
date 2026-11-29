"""Invoice/shift invalidation does not depend on a legacy dashboard's widgets."""

import importlib.util
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import Mock, patch


class SalesRealtimeTests(unittest.TestCase):
    def setUp(self):
        frappe = self.frappe = ModuleType("frappe")
        frappe.flags = SimpleNamespace(in_migrate=False, in_install=False, in_patch=False)
        frappe.cache = Mock(return_value=Mock(get_value=Mock(return_value={})))
        frappe.publish_realtime = Mock()
        modules = patch.dict(sys.modules, {"frappe": frappe})
        modules.start(); self.addCleanup(modules.stop)
        spec = importlib.util.spec_from_file_location("realtime_under_test", Path(__file__).resolve().parents[1] / "lumen_reports/realtime.py")
        self.realtime = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.realtime)

    def test_live_sources_emit_only_invalidation_after_commit_without_registered_widgets(self):
        for doctype in ("POS Invoice", "Sales Invoice", "POS Register Session", "POS Opening Entry"):
            self.realtime.notify_doc_change(SimpleNamespace(doctype=doctype))
            self.frappe.publish_realtime.assert_called_with(
                "lumen_reports:invalidate", message={"doctype": doctype, "dashboards": []}, doctype=doctype, after_commit=True)
            self.frappe.cache().delete_keys.assert_called_with(f"lumen_res|{doctype}|")

    def test_migrations_and_unrelated_documents_do_not_emit_mobile_updates(self):
        self.realtime.notify_doc_change(SimpleNamespace(doctype="Item"))
        self.frappe.flags.in_migrate = True
        self.realtime.notify_doc_change(SimpleNamespace(doctype="Sales Invoice"))
        self.frappe.publish_realtime.assert_not_called()
