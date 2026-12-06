"""Search aliases; personal names need surname readings as well as word pinyin."""
import re

from pypinyin import lazy_pinyin

from pdf_awards import clean


# These are search aliases, not a claim about a particular person's pronunciation.
# Keep multiple established surname readings and the original word reading.
# Match compound surnames first so 单于 is chanyu rather than shanyu.
SURNAME_READINGS = {
    "单于": ("chan yu",), "尉迟": ("yu chi",), "长孙": ("zhang sun",),
    "万俟": ("mo qi",), "澹台": ("tan tai",), "乐正": ("yue zheng",),
    "曾": ("zeng",), "单": ("shan",), "解": ("xie",),
    "仇": ("qiu",), "区": ("ou",), "查": ("zha",),
    "翟": ("zhai", "di"), "覃": ("qin", "tan"), "乐": ("yue", "le"),
    "朴": ("piao", "pu", "po"), "缪": ("miao", "mou"),
    "种": ("chong", "zhong"), "盖": ("ge", "gai"),
    "折": ("she", "zhe"), "员": ("yun", "yuan"), "秘": ("bi", "mi"),
    "柏": ("bai", "bo"), "薄": ("bo", "bao"), "牟": ("mou", "mu"),
    "尉": ("wei", "yu"), "郇": ("huan", "xun"), "贲": ("ben", "bi"),
    "暴": ("bao", "pu"), "句": ("gou", "ju"), "召": ("shao",),
    "阿": ("e", "a"), "繁": ("po",), "隗": ("kui", "wei"),
    "乜": ("nie",), "过": ("guo",), "适": ("kuo",), "都": ("du",),
    "阚": ("kan",), "宓": ("mi", "fu"), "蔚": ("yu", "wei"),
    "粘": ("nian", "zhan"), "相": ("xiang",), "重": ("chong", "zhong"),
    "宿": ("su", "xiu"), "祭": ("zhai",), "镡": ("tan", "qin", "xin"),
}


def pinyin_prefixes(syllables):
    for value in {"".join(syllables), "".join(s[0] for s in syllables if s)}:
        value = re.sub("[^a-z0-9]", "", value)
        for length in range(1, min(len(value), 24) + 1):
            yield "p:" + value[:length]


def tokens(text, *, person=False):
    text = clean(text).lower()
    result = {"c:" + c for c in text}
    result.update("n:" + text[i:i + 2] for i in range(len(text) - 1))
    syllables = lazy_pinyin(text, errors=lambda x: list(x))
    result.update(pinyin_prefixes(syllables))
    if person:
        surname = next((text[:length] for length in (2, 1)
                        if len(text) > length and text[:length] in SURNAME_READINGS), None)
        if surname:
            given = lazy_pinyin(text[len(surname):], errors=lambda x: list(x))
            for reading in SURNAME_READINGS[surname]:
                result.update(pinyin_prefixes([*reading.split(), *given]))
    return result
