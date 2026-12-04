"""Build award summaries and fast contestant pages for edition/language/group filters."""
import argparse
from collections import defaultdict
import json
from pathlib import Path

RECENT_EDITIONS = (15, 16, 17)
PRESET_SHARD_SIZE = 500
GROUP_ORDER = {
    "大学A组": 0, "本科A组": 0,
    "大学B组": 1, "本科B组": 1,
    "大学C组": 2, "高职组": 2, "高职高专组": 2,
    "研究生组": 3,
}


def record_key(order, subjects):
    scope, subject, rank, edition = order
    if not scope or not rank:
        return (2, 99, float("inf"), 0, 0)
    return (0 if scope == 2 else 1, GROUP_ORDER.get(subjects[subject][1], 4), rank, -edition, subject)


def keep_best(target, offset, order, subjects):
    if record_key(order, subjects) < record_key(target[offset:offset + 4], subjects):
        target[offset:offset + 4] = order


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def build_recent_presets(data, summaries, codes, subjects, editions=RECENT_EDITIONS, prefix="recent"):
    people = {}
    for path in (data / "people").glob("*.json"):
        for raw in read(path):
            people[raw[0]] = raw
    recent = {"": {}}
    recent.update({language: {} for language in codes})
    for (edition, language), rows in summaries.items():
        if edition not in editions:
            continue
        for row, raw in rows.items():
            for selection in ("", language):
                counts = recent[selection].setdefault(row, [0] * 11)
                for column in range(6):
                    counts[column] += raw[column + 1]
                counts[6] |= raw[7]
                keep_best(counts, 7, raw[8:12], subjects)

    def person_card(row, counts):
        return [*people[row][:5], *counts[:6], sum(counts[:6]), counts[6], *counts[7:11]]

    def ranking(raw):
        return (*record_key(raw[13:17], subjects), raw[0])

    presets = {}
    for language, rows in recent.items():
        directory = prefix + "_" + (codes[language] if language else "all")
        cards = sorted((person_card(row, counts) for row, counts in rows.items()), key=ranking)
        for offset in range(0, len(cards), PRESET_SHARD_SIZE):
            write(data / "person_filters" / "presets" / directory / f"{offset // PRESET_SHARD_SIZE}.json",
                  cards[offset:offset + PRESET_SHARD_SIZE])
        presets[language] = {"directory": directory, "total": len(cards), "shardSize": PRESET_SHARD_SIZE}
    schools = defaultdict(list)
    for row, counts in recent[""].items():
        # One identity per person, followed by per-language counts and badges.
        card = person_card(row, counts)[:13]
        card.extend(recent[language].get(row, [0] * 11) for language in codes)
        card.extend(counts[7:11])
        schools[people[row][4]].append(card)
    for sid, cards in schools.items():
        write(data / "person_filters" / f"{prefix}_schools" / f"{sid}.json",
              sorted(cards, key=lambda raw: (*record_key(raw[13 + len(codes):17 + len(codes)], subjects), raw[0])))
    return {"editions": list(editions), "languages": list(codes), "presets": presets,
            "schoolDirectory": f"{prefix}_schools", "rankingOffset": 13 + len(codes),
            "schools": sorted(schools)}


def build_person_filters(data, update_manifest=True):
    data = Path(data)
    subjects = {row[0]: (row[1], row[2]) for row in read(data / "dict.json")["subjects"]}
    codes = {"C/C++": "cpp", "Java": "java", "Python": "python"}
    summaries = defaultdict(dict)
    group_summaries = defaultdict(dict)
    people = {row[0]: row for path in (data / "people").glob("*.json") for row in read(path)}
    school_names = {row[0]: row[1] for row in read(data / "dict.json")["schools"]}
    school_stats = defaultdict(dict)
    for path in sorted((data / "competitions").glob("[NP]_*.json")):
        scope, _, edition, subject = path.stem.split("_")
        language, group_name = subjects[int(subject)]
        group = summaries[int(edition), language]
        subject_group = group_summaries[int(edition), int(subject)]
        for _, row, rank, _, _, award in read(path):
            sid = people[row][4]
            stats = school_stats[language].setdefault(sid, {"counts": [0] * 6, "best": [None, None], "rows": set()})
            stats["counts"][(0 if scope == "N" else 3) + max(award, 1) - 1] += 1
            stats["rows"].add(row)
            stage = 1 if scope == "N" else 0
            if rank > 0 and (stats["best"][stage] is None or rank < stats["best"][stage]):
                stats["best"][stage] = rank
            for target in (group, subject_group):
                summary = target.setdefault(row, [row, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
                column = (1 if scope == "N" else 4) + max(award, 1) - 1
                summary[column] += 1
                if rank == 1:
                    summary[7] |= 2 if scope == "N" else 1
                keep_best(summary, 8, [2 if scope == "N" else 1, int(subject), rank, int(edition)], subjects)
    index = {"schema": "person_rank_v1", "shards": [], "groupShards": []}
    for (edition, language), rows in sorted(summaries.items()):
        filename = f"{edition}_{codes[language]}.json"
        write(data / "person_filters" / filename, [rows[row] for row in sorted(rows)])
        index["shards"].append({"edition": edition, "language": language, "file": filename, "rows": len(rows)})
    for (edition, subject), rows in sorted(group_summaries.items()):
        language, group_name = subjects[subject]
        filename = f"groups/{edition}_{subject}.json"
        write(data / "person_filters" / filename, [rows[row] for row in sorted(rows)])
        index["groupShards"].append({"edition": edition, "language": language, "group": group_name,
                                     "file": filename, "rows": len(rows)})
    index["recent"] = build_recent_presets(data, summaries, codes, subjects)
    index["latest"] = build_recent_presets(data, summaries, codes, subjects, editions=(17,), prefix="latest")
    for language, code in codes.items():
        lifetime = {}
        for (edition, lang), rows in summaries.items():
            if lang != language:
                continue
            for row, raw in rows.items():
                summary = lifetime.setdefault(row, [row, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
                for column in range(1, 7):
                    summary[column] += raw[column]
                summary[7] |= raw[7]
                keep_best(summary, 8, raw[8:12], subjects)
        schools = []
        for sid, stats in school_stats[language].items():
            counts, best = stats["counts"], stats["best"]
            total = sum(counts)
            schools.append([sid, school_names[sid], best[0], *counts, total, len(stats["rows"]), total, best[1]])
            cards = []
            for row in stats["rows"]:
                summary = lifetime[row]
                cards.append([*people[row][:5], *summary[1:7], sum(summary[1:7]), summary[7], *summary[8:12]])
            cards.sort(key=lambda raw: (*record_key(raw[13:17], subjects), raw[0]))
            write(data / "school_languages" / code / f"{sid}.json", cards)
        schools.sort(key=lambda raw: (*(-n for n in raw[3:10]), raw[1]))
        write(data / "school_languages" / code / "index.json", schools)
    write(data / "person_filters/index.json", index)
    if update_manifest:
        manifest = read(data / "manifest.json")
        manifest["personFilters"] = {"schema": index["schema"], "index": "/data/person_filters/index.json"}
        files = [p for p in data.rglob("*.json") if p.name != "manifest.json"]
        report = manifest["sizeReport"]
        report["bytes"] = sum(p.stat().st_size for p in files)
        report["files"] = len(files)
        for directory in ["person_filters", "school_languages"]:
            shards = list((data / directory).rglob("*.json"))
            report["directories"][directory] = {"bytes": sum(p.stat().st_size for p in shards), "files": len(shards)}
        write(data / "manifest.json", manifest)
    print(f"Built {len(summaries)} edition/language summaries and {len(group_summaries)} group summaries", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("data", type=Path)
    build_person_filters(parser.parse_args().data)
