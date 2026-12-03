"""Draw reproducible typography artwork for the Luogu contest promotion.

No AI generation or API calls. Uses Pillow and installed Chinese fonts.
Run from the repository root: python scripts/create_contest_promo.py
"""
from pathlib import Path
import json
import math
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets/promos"
INFO = json.loads((OUT / "lanqiao-372249.json").read_text(encoding="utf-8"))
FONT_DIR = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
WHITE = "#f6f7fa"
MUTED = "#b0c1d3"
GOLD = "#f5bf77"
TEAL = "#79ced2"


def font(size, bold=False, mono=False):
    filename = "consolab.ttf" if mono else "msyhbd.ttc" if bold else "msyh.ttc"
    return ImageFont.truetype(str(FONT_DIR / filename), size)


def text(draw, xy, value, size, fill=WHITE, bold=False, mono=False):
    draw.text(xy, value, font=font(size, bold, mono), fill=fill, anchor="lt")


def ring(draw, center, radius, fill=GOLD, width=3):
    cx, cy = center
    points = [(cx + radius * math.sin(i * math.pi / 3), cy - radius * math.cos(i * math.pi / 3)) for i in range(6)]
    draw.line(points + [points[0]], fill=fill, width=width, joint="curve")
    inner = radius * .53
    draw.ellipse((cx-inner, cy-inner, cx+inner, cy+inner), outline=fill, width=max(2, width-1))


def edition(draw, xy, size, fill=GOLD):
    # Draw the uncommon U+232C benzene symbol explicitly so it never becomes tofu.
    x, y = xy
    prefix = "第二届「"
    text(draw, (x, y), prefix, size, fill=fill, bold=True)
    x += draw.textlength(prefix, font=font(size, True))
    ring(draw, (x+size*.47, y+size*.49), size*.36, fill=fill, width=max(2, size//13))
    text(draw, (x+size, y), "杯」", size, fill=fill, bold=True)


def backdrop(size):
    width, height = size
    image = Image.new("RGB", size)
    pixels = image.load()
    for y in range(height):
        for x in range(width):
            t = x / width
            glow = max(0, 1 - math.hypot((x-width*.77)/width, (y-height*.25)/height)*1.1)
            pixels[x, y] = (int(14+9*t+3*glow), int(25+8*t+11*glow), int(40+12*t+13*glow))
    overlay = Image.new("RGBA", size)
    d = ImageDraw.Draw(overlay)
    step = max(32, height // 12)
    for x in range(0, width, step):
        d.line((x, 0, x, height), fill=(161, 197, 212, 10))
    for y in range(0, height, step):
        d.line((0, y, width, y), fill=(161, 197, 212, 10))
    for i in range(3):
        radius = height * (.7 + i*.27)
        cx, cy = width*.82, height*.47
        d.ellipse((cx-radius, cy-radius, cx+radius, cy+radius), outline=(119, 191, 199, 18), width=2)
    return Image.alpha_composite(image.convert("RGBA"), overlay).convert("RGB")


def arrow(draw, xy, scale, fill):
    x,y = xy
    draw.line((x, y+scale, x+scale, y), fill=fill, width=max(2, scale//8))
    draw.line((x+scale*.25,y,x+scale,y,x+scale,y+scale*.75), fill=fill, width=max(2, scale//8))


def desktop():
    image = backdrop((2240, 264))
    d = ImageDraw.Draw(image)
    d.rounded_rectangle((62, 68, 182, 188), radius=30, fill="#243b4b", outline="#526369", width=2)
    ring(d, (122,128), 39, width=4)
    edition(d, (232, 34), 25)
    text(d, (232,82), "蓝桥杯省赛模拟赛", 58, bold=True)
    text(d, (234,170), "8 道题 · 4 小时 · C++ / Python / Java", 25, MUTED)
    d.line((1266,51,1266,206), fill="#526272", width=2)
    text(d, (1338,24), "12.13", 88, GOLD, mono=True)
    text(d, (1613,50), INFO["weekday"], 26, MUTED)
    text(d, (1340,126), f'{INFO["start"]}–{INFO["end"]}', 43, bold=True, mono=True)
    text(d, (1342,185), "2026 · 北京时间", 22, MUTED)
    d.rounded_rectangle((1835,74,2162,162), radius=16, fill=GOLD)
    text(d, (1866,101), "前往洛谷参赛", 33, "#172635", bold=True)
    arrow(d, (2111,102), 24, "#172635")
    text(d, (1855,184), "CONTEST #372249", 23, MUTED, mono=True)
    return image


def mobile():
    image=backdrop((780,320))
    d=ImageDraw.Draw(image)
    edition(d,(40,27),23)
    text(d,(450,31),"2026 · 北京时间",18,MUTED)
    text(d,(40,73),"蓝桥杯省赛模拟赛",44,bold=True)
    text(d,(42,138),"12.13 周日  14:00–18:00",32,GOLD,bold=True)
    text(d,(42,188),"8 道题 / 4 小时 · C++ / Python / Java",21,MUTED)
    d.rounded_rectangle((40,238,294,294),radius=10,fill=GOLD)
    text(d,(58,252),"前往洛谷参赛",24,"#172635",bold=True)
    arrow(d,(266,253),16,"#172635")
    ring(d,(702,58),23,width=3)
    return image


def poster():
    image=backdrop((1600,900))
    d=ImageDraw.Draw(image)
    text(d,(84,64),"LANQIAO CUP / ONLINE MOCK CONTEST",22,TEAL,mono=True)
    edition(d,(80,126),39)
    text(d,(72,221),"蓝桥杯",118,bold=True)
    text(d,(80,365),"省赛模拟赛",86,bold=True)
    text(d,(84,498),"8 道题 · 4 小时 · 蓝桥赛制",32,GOLD,bold=True)
    text(d,(84,559),"C++ / Python / Java · 不限组别",28,MUTED)
    d.line((84,634,868,634),fill="#3d5161",width=2)
    text(d,(84,667),"举办者  vegetableYe",24,MUTED)
    d.rounded_rectangle((992,134,1512,660),radius=30,fill="#f4e9d7")
    text(d,(1030,174),"2026 / DECEMBER",27,"#646b70",mono=True)
    text(d,(1024,245),"12.13",132,"#192d3d",mono=True)
    text(d,(1033,411),"周日 · 一起上场",29,"#52616a",bold=True)
    d.line((1033,479,1470,479),fill="#ccbfad",width=2)
    text(d,(1030,521),"14:00–18:00",51,"#192d3d",bold=True,mono=True)
    text(d,(1033,596),"北京时间（UTC+8）",23,"#646b70")
    d.rounded_rectangle((80,754,1512,836),radius=17,fill=GOLD)
    text(d,(110,778),"前往洛谷参赛",30,"#172635",bold=True)
    text(d,(510,781),"luogu.com.cn/contest/372249",29,"#172635",mono=True)
    arrow(d,(1440,777),29,"#172635")
    return image


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    for suffix,image in [("desktop",desktop()),("mobile",mobile()),("poster",poster())]:
        name=OUT/f"lanqiao-372249-{suffix}"
        image.save(name.with_suffix(".png"),optimize=True)
        if suffix!="poster":
            image.save(name.with_suffix(".webp"),quality=91,method=6)
        print(name.with_suffix('.png'),image.size)


if __name__=="__main__":
    main()
