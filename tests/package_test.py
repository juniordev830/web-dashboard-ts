import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("release", Path(__file__).resolve().parents[1] / "scripts/package.py")
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)

class PackagingTests(unittest.TestCase):
    def test_preserves_existing_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "archive.zip"
            target.write_bytes(b"existing")
            with self.assertRaises(FileExistsError):
                release.pack(target)
            self.assertEqual(target.read_bytes(), b"existing")

    def test_refuses_source_tree(self):
        with self.assertRaises(ValueError):
            release.pack(release.ROOT / "README.md")

    def test_refuses_symlink_ancestor(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            actual = root / "actual"
            actual.mkdir()
            linked = root / "linked"
            linked.symlink_to(actual, target_is_directory=True)
            with self.assertRaises(ValueError):
                release.pack(linked / "archive.zip")
            self.assertFalse((actual / "archive.zip").exists())

    def test_refuses_source_symlink_before_creating_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "source"
            source.mkdir()
            (root / "secret.txt").write_text("synthetic fixture")
            (source / "linked").symlink_to(root, target_is_directory=True)
            original_root, original_files = release.ROOT, release.FILES
            try:
                release.ROOT, release.FILES = source, ("linked/secret.txt",)
                target = root / "new.zip"
                with self.assertRaises(ValueError):
                    release.pack(target)
                self.assertFalse(target.exists())
            finally:
                release.ROOT, release.FILES = original_root, original_files
