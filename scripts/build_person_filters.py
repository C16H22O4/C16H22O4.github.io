"""Build small award summaries by edition/language for contestant filtering."""
import argparse
from collections import defaultdict
import json
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def build_person_filters(data, update_manifest=True):
    data = Path(data)
    languages = {row[0]: row[1] for row in read(data / "dict.json")["subjects"]}
    codes = {"C/C++": "cpp", "Java": "java", "Python": "python"}
    summaries = defaultdict(dict)
    for path in sorted((data / "competitions").glob("[NP]_*.json")):
        scope, _, edition, subject = path.stem.split("_")
        language = languages[int(subject)]
        group = summaries[int(edition), language]
        for _, row, rank, _, _, award in read(path):
            summary = group.setdefault(row, [row, 0, 0, 0, 0, 0, 0, 0])
            column = (1 if scope == "N" else 4) + max(award, 1) - 1
            summary[column] += 1
            if rank == 1:
                summary[7] |= 2 if scope == "N" else 1
    index = {"schema": "person_medals_v1", "shards": []}
    for (edition, language), rows in sorted(summaries.items()):
        filename = f"{edition}_{codes[language]}.json"
        write(data / "person_filters" / filename, [rows[row] for row in sorted(rows)])
        index["shards"].append({"edition": edition, "language": language, "file": filename, "rows": len(rows)})
    write(data / "person_filters/index.json", index)
    if update_manifest:
        manifest = read(data / "manifest.json")
        manifest["personFilters"] = {"schema": index["schema"], "index": "/data/person_filters/index.json"}
        files = [p for p in data.rglob("*.json") if p.name != "manifest.json"]
        report = manifest["sizeReport"]
        report["bytes"] = sum(p.stat().st_size for p in files)
        report["files"] = len(files)
        shards = list((data / "person_filters").glob("*.json"))
        report["directories"]["person_filters"] = {"bytes": sum(p.stat().st_size for p in shards), "files": len(shards)}
        write(data / "manifest.json", manifest)
    print(f"Built {len(summaries)} edition/language summaries", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("data", type=Path)
    build_person_filters(parser.parse_args().data)
