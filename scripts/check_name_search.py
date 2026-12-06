"""Regression cases for name-specific pinyin and unchanged school tokenization."""
import unittest

from search_tokens import tokens


class NameSearchTests(unittest.TestCase):
    def test_surname_full_pinyin_and_initials(self):
        cases = [
            ("曾令涵", "zenglinghan", "zlh"),
            ("单天宇", "shantianyu", "sty"),
            ("解雨涵", "xieyuhan", "xyh"),
            ("仇明", "qiuming", "qm"),
            ("区俊杰", "oujunjie", "ojj"),
            ("查明", "zhaming", "zm"),
            ("翟宇", "zhaiyu", "zy"),
            ("翟宇", "diyu", "dy"),
            ("覃雨", "qinyu", "qy"),
            ("覃雨", "tanyu", "ty"),
            ("乐佳", "yuejia", "yj"),
            ("朴东哲", "piaodongzhe", "pdz"),
            ("缪一鸣", "miaoyiming", "mym"),
            ("盖世佳", "geshijia", "gsj"),
            ("种天宇", "chongtianyu", "cty"),
            ("员佳俊", "yunjiajun", "yjj"),
            ("秘振博", "bizhenbo", "bzb"),
            ("单于婧", "chanyujing", "cyj"),
            ("尉迟明", "yuchiming", "ycm"),
            ("长孙明", "zhangsunming", "zsm"),
            ("万俟明", "moqiming", "mqm"),
            ("澹台明", "tantaiming", "ttm"),
            ("乐正扬", "yuezhengyang", "yzy"),
        ]
        for name, full, initials in cases:
            with self.subTest(name=name, reading=full):
                indexed = tokens(name, person=True)
                for query in (full, initials):
                    for length in range(1, len(query) + 1):
                        self.assertIn("p:" + query[:length], indexed)

    def test_keep_existing_word_readings_and_chinese(self):
        for name in ("曾令涵", "单天宇", "查明", "区俊杰", "万俟明", "张宇航"):
            with self.subTest(name=name):
                self.assertLessEqual(tokens(name), tokens(name, person=True))
        indexed = tokens("曾令涵", person=True)
        self.assertIn("p:cenglinghan", indexed)
        self.assertIn("p:clh", indexed)
        self.assertIn("n:曾令", indexed)
        self.assertIn("n:令涵", indexed)

    def test_school_names_keep_word_readings(self):
        self.assertIn("p:cengjingdaxue", tokens("曾经大学"))
        self.assertNotIn("p:zengjingdaxue", tokens("曾经大学"))
        self.assertIn("p:cha", tokens("查理大学"))
        self.assertNotIn("p:zha", tokens("查理大学"))

    def test_normalization_and_prefix_limit(self):
        self.assertEqual(tokens(" 曾 令涵 ", person=True), tokens("曾令涵", person=True))
        self.assertEqual(tokens("ＡＢＣ", person=True), tokens("abc", person=True))
        self.assertEqual(tokens("", person=True), set())
        self.assertTrue(all(len(t[2:]) <= 24 for t in tokens("曾" + "涵" * 40, person=True)
                            if t.startswith("p:")))


if __name__ == "__main__":
    unittest.main()
