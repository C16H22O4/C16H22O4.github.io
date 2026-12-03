"""Extract exact school cells from the official award PDFs, never prefix-match schools."""
from __future__ import annotations

import argparse
import bisect
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
import gzip
import hashlib
import json
from pathlib import Path
import re
import unicodedata

import fitz


def clean(value):
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", value)).strip()


def cell_text(characters):
    # Latin and Chinese glyph bounding boxes have slightly different tops even
    # on the same baseline. Group by baseline before sorting horizontally so
    # "大学A组" cannot become "A大学组".
    lines=[]
    for char in sorted(characters,key=lambda c:(c[5],c[0])):
        if not lines or char[5]-lines[-1][0]>3:
            lines.append((char[5],[char]))
        else:
            lines[-1][1].append(char)
    return clean("".join(char[4] for _,line in lines for char in sorted(line,key=lambda c:c[0])))


HEADERS = {
    "学校名称": "school", "所在学校": "school", "学校": "school",
    "考生姓名": "name", "选手姓名": "name", "姓名": "name", "参赛选手": "name", "考生姓": "name",
    "科目名称": "subject", "比赛科目": "subject", "比赛科目名称": "subject", "已考试科目": "subject", "科目组别": "subject",
    "奖项": "award", "奖次": "award", "获奖等级": "award",
    "省份": "region", "所属赛区": "region", "赛区": "region",
    "准考证号": "ticket", "序号": "ordinal", "排名": "ordinal",
    "指导老师": "teacher", "是否进入决赛": "final", "是否进": "final", "进入决赛": "final",
}
AWARDS = {"特等奖": 0, "一等奖": 1, "二等奖": 2, "三等奖": 3}
ROW_AWARDS = set(AWARDS) | {"优秀奖", "优胜奖", "三秀奖", "优等奖"}
DIGITS = dict(zip("一二三四五六七八九", range(1, 10)))


def edition_number(path):
    text = re.search(r"第([一二三四五六七八九十\d]+)届", str(path))[1]
    if text.isdigit():
        return int(text)
    if text == "十":
        return 10
    if text.startswith("十"):
        return 10 + DIGITS[text[1:]]
    return DIGITS[text]


def subject_key(text):
    text = clean(text).upper()
    if "PYTHON" in text:
        language = "Python"
    elif "JAVA" in text:
        language = "Java"
    elif "C" in text and any(x in text for x in ["语言", "程序", "本科", "高职", "大学"]):
        language = "C/C++"
    else:
        return None
    for group in ["研究生组", "大学A组", "大学B组", "大学C组", "本科A组", "本科B组", "高职高专组", "高职组", "本科组", "大学组"]:
        if group.upper() in text or text.endswith(group.upper().removesuffix("组")):
            return language, group
    if "高职高专" in text:
        return language, "高职高专组"
    if "高职" in text:
        return language, "高职组"
    if "本科" in text:
        return language, "本科组"
    return None


def grid_lines(page, min_y):
    vertical, horizontal = [], []
    for drawing in page.get_cdrawings():
        for item in drawing["items"]:
            if item[0] == "re":
                x0, y0, x1, y1 = item[1]
                if y1 < min_y:
                    continue
                if x1 - x0 < 1 and y1 - y0 > 8:
                    vertical.append(((x0+x1)/2,y0,y1))
                if y1 - y0 < 1 and x1 - x0 > 15:
                    horizontal.append(((y0+y1)/2,x0,x1))
            elif item[0] == "l":
                (x0, y0), (x1, y1) = item[1:]
                if max(y0, y1) < min_y:
                    continue
                if abs(x1 - x0) < .6 and abs(y1 - y0) > 8:
                    vertical.append(((x0+x1)/2,min(y0,y1),max(y0,y1)))
                if abs(y1 - y0) < .6 and abs(x1 - x0) > 15:
                    horizontal.append(((y0+y1)/2,min(x0,x1),max(x0,x1)))
    return vertical,horizontal


def distinct(values):
    result=[]
    for v in sorted(values):
        if not result or v-result[-1]>1:
            result.append(v)
    return result


def extract_one(args):
    source, root, cache = map(Path, args)
    relative = source.relative_to(root).as_posix()
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    cache_file = cache / (digest + ".v6.json.gz")
    if cache_file.exists():
        with gzip.open(cache_file, "rt", encoding="utf-8") as f:
            result = json.load(f)
            result["source"] = relative
            return result
    result = {"source": relative, "sha256": digest, "rows": [], "issues": [], "pages": 0}
    if any(x in str(source) for x in ["优胜学校", "优秀组织", "团队", "电子类", "网络安全", "创新赛", "设计赛"]):
        result["excluded"] = "outside individual C/C++, Java and Python awards"
        return result
    edition = edition_number(relative)
    scope = 2 if any(x in relative for x in ["国赛", "决赛"]) else 1
    previous_headers = None
    with fitz.open(source) as document:
        result["pages"] = len(document)
        for page_no, page in enumerate(document, 1):
            words = page.get_text("words")
            headers = []
            for word in words:
                text = clean(word[4])
                key = HEADERS.get(text)
                if key:
                    headers.append(((word[0] + word[2]) / 2, key, word[1], word[3]))
                elif text == "准考证号选手姓名":
                    width=(word[2]-word[0])/2
                    headers.extend([(word[0]+width/2,"ticket",word[1],word[3]),(word[0]+width*1.5,"name",word[1],word[3])])
                elif text == "省份学校名称":
                    width=(word[2]-word[0])/6
                    headers.extend([(word[0]+width,"region",word[1],word[3]),(word[0]+width*4,"school",word[1],word[3])])
            # A school cell may itself contain a standalone word "学校".
            # Only words on the table-header band may define a column.
            award_headers=[h for h in headers if h[1]=="award"]
            if award_headers:
                header_y=min(h[2] for h in award_headers)
                headers=[h for h in headers if abs(h[2]-header_y)<18]
                unique=[]
                for header in sorted(headers):
                    if not any(h[1]==header[1] and abs(h[0]-header[0])<12 for h in unique):
                        unique.append(header)
                headers=unique
            required = {"school", "name", "award"} | ({"subject"} if edition != 1 or scope != 2 else set())
            if not required.issubset({h[1] for h in headers}):
                if previous_headers is None:
                    if edition == 13 and "山西" in source.name and scope == 1:
                        headers=[(x,k,0,0) for x,k in [(49,"region"),(100,"ticket"),(204,"school"),(310,"name"),(412,"subject"),(501,"award"),(550,"final")]]
                    else:
                        if any(clean(w[4]) in AWARDS for w in words):
                            result["issues"].append([page_no, "missing table headers"])
                        continue
                else:
                    headers = [(x, k, 0, 0) for x, k, *_ in previous_headers]
            else:
                previous_headers = headers
            headers.sort()
            header_bottom = max(h[3] for h in headers)
            vertical, horizontal = grid_lines(page, header_bottom)
            vx = distinct(v[0] for v in vertical)
            edges = []
            for left, right in zip(headers, headers[1:]):
                midpoint = (left[0] + right[0]) / 2
                candidates = [x for x in vx if left[0] + 8 < x < right[0] - 8]
                edges.append(min(candidates, key=lambda x: abs(x-midpoint)) if candidates else midpoint)
            anchors = sorted([(w[1]+w[3])/2 for w in words if clean(w[4]) in ROW_AWARDS and w[1] > header_bottom])
            row_edges=[]
            row_bounds=[]
            award_x=next(h[0] for h in headers if h[1]=="award")
            hy=distinct(y for y,x0,x1 in horizontal if x0 < award_x < x1)
            for i,y in enumerate(anchors):
                active=distinct(x for x,y0,y1 in vertical if y0-.5<=y<=y1+.5)
                row_edges.append(active[1:-1] if len(active)==len(headers)+1 else edges)
                top=max([v for v in hy if v<y-2],default=(anchors[i-1]+y)/2 if i else header_bottom)
                bottom=min([v for v in hy if v>y+2],default=(anchors[i+1]+y)/2 if i+1<len(anchors) else page.rect.height)
                row_bounds.append((top,bottom))
            cells = [[[] for h in headers] for y in anchors]
            # Character positions preserve cell boundaries even when the PDF extractor
            # joins adjacent columns into one word (e.g. province + school).
            characters=[]
            for block in page.get_text("rawdict")["blocks"]:
                for line in block.get("lines",[]):
                    for span in line["spans"]:
                        for char in span["chars"]:
                            characters.append((*char["bbox"],char["c"],char["origin"][1]))
            continuation=[[] for _ in headers]
            for w in characters:
                y, x = (w[1] + w[3]) / 2, (w[0] + w[2]) / 2
                if w[1] <= header_bottom or not anchors:
                    continue
                if y < row_bounds[0][0] and header_bottom==0 and result["rows"]:
                    # A wrapped cell can continue onto the next PDF page before
                    # that page's first complete award row.
                    active=distinct(v for v,y0,y1 in vertical if y0-.5<=y<=y1+.5)
                    current_edges=active[1:-1] if len(active)==len(headers)+1 else row_edges[0]
                    continuation[bisect.bisect_right(current_edges,x)].append(w)
                    continue
                pos = bisect.bisect_left(anchors, y)
                row = min(range(max(0,pos-1), min(len(anchors),pos+1)), key=lambda i: abs(anchors[i]-y))
                if not row_bounds[row][0] < y < row_bounds[row][1]:
                    continue
                cells[row][bisect.bisect_right(row_edges[row], x)].append(w)
            for header,col in zip(headers,continuation):
                tail=cell_text(col)
                if tail and header[1] in {"school","name"}:
                    result["rows"][-1][3 if header[1]=="school" else 4]+=tail
            for row_no, cols in enumerate(cells):
                values = {header[1]: cell_text(col) for header,col in zip(headers,cols)}
                if values.get("award") in ROW_AWARDS - set(AWARDS):
                    continue
                subject = subject_key(values.get("subject", "") if "subject" in values else source.name.replace("C本科", "C语言本科组").replace("C高职", "C语言高职组").replace("JAVA本科", "JAVA本科组").replace("JAVA高职", "JAVA高职组"))
                if not subject:
                    result["issues"].append([page_no, "unrecognized subject", values])
                    continue
                award = next((v for k,v in AWARDS.items() if values.get("award","").startswith(k)),None)
                # This one PDF positions the name inside the school column. Keep
                # the source glyphs verbatim; do not infer a school by a prefix.
                if edition == 9 and scope == 2 and values.get("ticket") == "10362386" and values.get("school") == "嘉应学院张王\ue863" and not values.get("name"):
                    values["school"],values["name"] = "嘉应学院","张王\ue863"
                if award is None or not values.get("school") or not values.get("name"):
                    result["issues"].append([page_no, "incomplete row", values])
                    continue
                result["rows"].append([edition,scope,values.get("region",""),values["school"],values["name"],*subject,award,values.get("ticket",""),page_no,row_no+1])
    cache_file.parent.mkdir(parents=True,exist_ok=True)
    with gzip.open(cache_file,"wt",encoding="utf-8") as f:
        json.dump(result,f,ensure_ascii=False,separators=(",",":"))
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--workers",type=int,default=6)
    args = parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    files = sorted(args.source.rglob("*.pdf"))
    all_results=[]
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        for i,result in enumerate(pool.map(extract_one,[(p,args.source,args.output/"cache") for p in files]),1):
            # The first-edition PDF prints an unmapped square for the final 院
            # in this one cell. This explicit row repair is not a school alias
            # or prefix rule and is recorded with its source coordinates.
            for row in result["rows"]:
                if row[:2]==[1,2] and row[3:5]==["浙江纺织服装职业技术学","项翔翔"]:
                    result.setdefault("cellRepairs",[]).append({"page":row[9],"name":row[4],"before":row[3],"after":"浙江纺织服装职业技术学院","reason":"unmapped final glyph in the PDF school cell"})
                    row[3]="浙江纺织服装职业技术学院"
            all_results.append(result)
            if i%25==0:
                print(f'{i}/{len(files)} PDFs; {sum(len(r["rows"]) for r in all_results)} rows',flush=True)
    temporary=args.output/"extracted.tmp.json.gz"
    with gzip.open(temporary,"wt",encoding="utf-8") as f:
        json.dump(all_results,f,ensure_ascii=False,separators=(",",":"))
    temporary.replace(args.output/"extracted.json.gz")
    counts=Counter((row[0],row[1]) for r in all_results for row in r["rows"])
    print('COUNTS',sorted(counts.items()))
    print('ISSUES',sum(len(r['issues']) for r in all_results))
    (args.output/"issues.json").write_text(json.dumps([{k:v for k,v in r.items() if k!='rows'} for r in all_results],ensure_ascii=False,indent=2),encoding="utf-8")


if __name__ == "__main__":
    main()
