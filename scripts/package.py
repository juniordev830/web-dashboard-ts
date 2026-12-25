"""Reproducible source package with explicit allowlist; never overwrite files."""
from pathlib import Path
import hashlib
import sys
import zipfile
ROOT = Path(__file__).resolve().parents[1]
FILES = (
    '.github/workflows/ci.yml',
    '.gitignore',
    'LICENSE',
    'README.md',
    'VSCODE_SETUP.md',
    'docs/ENGENHARIA_REVERSA.md',
    'docs/GUIA_DE_VALIDACAO.md',
    'docs/specs/estado-sem-dados.md',
    'docs/specs/fim-exclusivo-das-janelas.md',
    'package-lock.json',
    'package.json',
    'src/alerts.test.ts',
    'src/alerts.ts',
    'src/daily-cli.test.ts',
    'src/daily.test.ts',
    'src/health.test.ts',
    'src/index.test.ts',
    'src/index.ts',
    'src/metric-id.test.ts',
    'src/metric-id.ts',
    'src/statistics.test.ts',
    'src/statistics.ts',
    'src/trends.test.ts',
    'src/trends.ts',
    'src/windowed.test.ts',
    'src/windowed.ts',
    'tsconfig.json',
    'scripts/package.py',
    'tests/package_test.py',
    'scripts/benchmark.cjs',
)

def checked_path(path):
    path = path.absolute()
    if any(part.is_symlink() for part in (path, *path.parents)):
        raise ValueError("Symlinks are not allowed")
    return path.resolve()

def pack(output):
    output = checked_path(output)
    if output.is_relative_to(ROOT) or not output.parent.is_dir():
        raise ValueError("Choose a new path outside the repository")
    payloads = []
    for name in sorted(FILES):
        path = checked_path(ROOT / name)
        if not path.is_file() or not path.is_relative_to(ROOT):
            raise ValueError("Invalid source")
        payloads.append((name, path.read_bytes()))
    with zipfile.ZipFile(output, "x", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, content in payloads:
            info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, content, zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(output) as archive:
        if archive.testzip() is not None:
            raise ValueError("Archive integrity failed")
    print("ZIP", output.stat().st_size, "bytes SHA256", hashlib.sha256(output.read_bytes()).hexdigest())

if __name__ == "__main__":
    pack(Path(sys.argv[1]))
