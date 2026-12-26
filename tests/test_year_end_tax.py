"""Run the calculation regressions from the existing Pages unittest job."""
import shutil
import subprocess
import unittest
from pathlib import Path


class YearEndTaxTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "Node.js required")
    def test_engine(self):
        subprocess.run(
            ["node", "--test", "tests/year_end_tax.test.cjs"],
            cwd=Path(__file__).resolve().parents[1],
            check=True,
            timeout=30,
        )
