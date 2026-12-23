"""부모급여 · 첫만남이용권 · 아동수당 통합 계산기 — calc.js 단위 테스트와 문구 회귀 점검.

calc.js 테스트는 Node 내장 테스트 러너(`node --test`)로 실행합니다.
Node가 없는 환경에서는 이 테스트만 건너뜁니다.
"""
import shutil
import subprocess
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
TOOL = REPO / 'tools' / 'baby-benefit-calc'
CALC_TEST = REPO / 'tests' / 'baby_benefit_calc.test.cjs'
NODE_CANDIDATES = [shutil.which('node'), shutil.which('nodejs'), '/workspace/.local/node22/bin/node']


class BabyBenefitCalcEngineTest(unittest.TestCase):
    def test_calc_engine_unit_tests(self):
        node = next((p for p in NODE_CANDIDATES if p and Path(p).exists()), None)
        if not node:
            self.skipTest('node 실행 파일을 찾지 못해 calc.js 단위 테스트를 건너뜁니다')
        res = subprocess.run([node, '--test', str(CALC_TEST)], capture_output=True, text=True, timeout=120)
        self.assertEqual(res.returncode, 0, res.stdout[-3000:] + res.stderr[-1000:])


class BabyBenefitCalcTextTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (TOOL / 'index.html').read_text(encoding='utf-8')
        cls.calc = (TOOL / 'assets' / 'calc.js').read_text(encoding='utf-8')
        cls.app = (TOOL / 'assets' / 'app.js').read_text(encoding='utf-8')

    def test_class_and_region_inputs_exist(self):
        self.assertIn('id="pf-class"', self.html)
        self.assertIn('value="priorityVoucher"', self.html)
        self.assertIn("'pf-class'", self.app)

    def test_no_obsolete_24_86_or_auto_conversion_wording(self):
        self.assertNotIn('24~86개월 월 10만원', self.html)
        self.assertNotIn('가정양육수당은 24개월이 되기 전에 별도 신청', self.html)
        self.assertNotIn('0세반·1세반 모두 합계는', self.html)

    def test_legal_basis_updated(self):
        self.assertIn('제4조제5항', self.calc)
        self.assertIn('제10조제4항', self.calc)
        self.assertIn('제10조의2', self.calc)
        self.assertIn('제10조의3', self.calc)

    def test_asset_version_bumped(self):
        self.assertIn('calc.js?v=', self.html)
        self.assertNotIn('calc.js?v=20261221-1', self.html)


if __name__ == '__main__':
    unittest.main()
