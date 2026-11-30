"""Package the current reports-app source and built frontend for the mobile AI update."""
import hashlib
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "downloads/Esafe-BLABS-Ask-AI-Update.zip"
INPUTS = [
    "lumen_reports", "frontend/src", "frontend/tests", "frontend/package.json",
    "frontend/yarn.lock", "frontend/index.html", "frontend/vite.config.js",
    "frontend/postcss.config.js", "frontend/tailwind.config.js", "tests", "docs",
    "scripts/package-mobile-ai.py", "package.json", "pyproject.toml", "README.md",
    "license.txt", "TRADEMARKS.md",
]
NOTES = """ESAFE BLABS — Mobile Ask AI update

This archive contains the reports-app source and matching production frontend,
including the earlier iPhone Home Screen requirement and item valuation changes.
It is a server update, not an APK or an iPhone installer.

Apply to the existing reports-app checkout and deploy through the normal Frappe
or Frappe Cloud workflow. Review docs/MOBILE-ASK-AI.md and docs/MOBILE-APP.md.
Reopen ESAFE, choose Ask AI, then tap a sample, edit if needed, and Send.
AI requires the existing personal or shared Gemini key and reporting access.
Configure it through the AI settings link if needed. No APK reinstall is required.

Local validation uses fixture provider replies, not real Osaka data or live AI.
This archive has not been deployed to Osaka by the packaging script.
"""


def files():
    found = set()
    for relative in INPUTS:
        source = ROOT / relative
        assert source.exists(), relative
        for item in sorted(source.rglob("*") if source.is_dir() else [source]):
            if not item.is_file() or item.is_symlink():
                continue
            if not item.resolve().is_relative_to(ROOT):
                raise ValueError(f"Archive source outside workspace: {item}")
            if any(part in {"node_modules", "__pycache__", ".git", ".qa"} for part in item.parts):
                continue
            if item.suffix in {".pyc", ".map", ".jks", ".keystore", ".idsig", ".key", ".pem", ".p12", ".pfx"} or item.name.startswith(".env"):
                continue
            found.add(item)
    return sorted(found)


if __name__ == "__main__":
    OUTPUT.parent.mkdir(exist_ok=True)
    sources = files()
    with zipfile.ZipFile(OUTPUT, "w", zipfile.ZIP_DEFLATED) as archive:
        for item in sources:
            archive.write(item, "esafe_reports/" + item.relative_to(ROOT).as_posix())
        archive.writestr("esafe_reports/RELEASE-NOTES.txt", NOTES)
    with zipfile.ZipFile(OUTPUT) as archive:
        assert archive.testzip() is None
        assert len(archive.namelist()) == len(sources) + 1
        for item in sources:
            assert archive.read("esafe_reports/" + item.relative_to(ROOT).as_posix()) == item.read_bytes(), item
    checksum = hashlib.sha256(OUTPUT.read_bytes()).hexdigest()
    OUTPUT.with_name(OUTPUT.name + ".sha256").write_text(f"{checksum}  {OUTPUT.name}\n", encoding="ascii")
    print(f"PASS: {OUTPUT.name}; {OUTPUT.stat().st_size:,} bytes; {len(sources)} source/asset files; CRC and exact contents verified")
    print(f"SHA256 {checksum}")
