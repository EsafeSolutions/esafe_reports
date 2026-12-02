"""Build a focused server hotfix without changing earlier release downloads."""
import hashlib
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "downloads/Esafe-BLABS-Accounting-SELECT-Hotfix.zip"
FILES = [
    "lumen_reports/mobile_accounting.py",
    "lumen_reports/query_engine.py",
    "tests/test_mobile_accounting.py",
    "docs/ACCOUNTING-SELECT-HOTFIX.md",
    "scripts/package-accounting-hotfix.py",
    "license.txt",
]


if __name__ == "__main__":
    OUTPUT.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(OUTPUT, "w", zipfile.ZIP_DEFLATED) as archive:
        for relative in FILES:
            source = ROOT / relative
            assert source.is_file() and not source.is_symlink()
            assert source.resolve().is_relative_to(ROOT)
            archive.write(source, "esafe_reports/" + relative)
    with zipfile.ZipFile(OUTPUT) as archive:
        assert archive.testzip() is None
        assert len(archive.namelist()) == len(FILES)
        for relative in FILES:
            assert archive.read("esafe_reports/" + relative) == (ROOT / relative).read_bytes()
    checksum = hashlib.sha256(OUTPUT.read_bytes()).hexdigest()
    OUTPUT.with_name(OUTPUT.name + ".sha256").write_text(f"{checksum}  {OUTPUT.name}\n", encoding="ascii")
    print(f"PASS: {OUTPUT.name}; {OUTPUT.stat().st_size:,} bytes; {len(FILES)} files; CRC and exact contents verified")
    print(f"SHA256 {checksum}")
