"""Build language-specific packs for every nonselective pinyin prefix.

Prefixes share their first two letters' identities and history, rather than
copying records for every longer prefix. Latest-edition queries have separate
small packs; other edition selections reuse the corresponding history pack.
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def expand(deltas):
    row = 0
    for delta in deltas:
        row += delta
        yield row


def build_broad_search(data, postings=None, people=None, histories=None, update_manifest=True):
    data = Path(data)
    if postings is None:
        postings = {token: rows for path in (data / "search").glob("*.json") for token, rows in read(path)}
    if people is None:
        people = {row[0]: row for path in (data / "people").glob("*.json") for row in read(path)}
    if histories is None:
        histories = {pid: rows for path in (data / "details").glob("*.json") for pid, rows in read(path)}
    dictionary = read(data / "dict.json")
    languages = {row[0]: row[1] for row in dictionary["subjects"]}
    codes = {"C/C++": "cpp", "Java": "java", "Python": "python"}
    latest = read(data / "meta.json")["currentEdition"]
    roots = defaultdict(dict)
    for token, deltas in postings.items():
        if token.startswith("p:") and len(deltas) > 256:
            query = token[2:]
            roots[query[:2]][query] = list(expand(deltas))
    for root, tokens in sorted(roots.items()):
        # A broad descendant always has a broad two-letter ancestor (or is a
        # single letter itself), so the root's posting contains every identity.
        language_cards = defaultdict(list)
        for row in tokens[root]:
            person = people[row]
            by_language = defaultdict(list)
            for record in histories[person[1]]:
                by_language[languages[record[5]]].append(record)
            for language, records in by_language.items():
                language_cards[language].append([*person, records])
        for language, code in codes.items():
            for selection in ("latest", "history"):
                cards = []
                for card in language_cards[language]:
                    records = card[13] if selection == "history" else [r for r in card[13] if r[0] == latest]
                    if records:
                        cards.append([*card[:13], records])
                allowed = {card[0] for card in cards}
                selected_tokens = {}
                for query, rows in tokens.items():
                    if query == root:
                        continue
                    previous = 0
                    deltas = []
                    for row in rows:
                        if row in allowed:
                            deltas.append(row - previous)
                            previous = row
                    selected_tokens[query] = deltas
                write(data / "search_broad" / selection / code / f"{root}.json",
                      {"postings": selected_tokens, "people": cards})
    config = {"schema": "person_broad_v1", "directory": "/data/search_broad",
              "latestEdition": latest, "languages": codes,
              "tokens": sorted(query for tokens in roots.values() for query in tokens)}
    if update_manifest:
        manifest = read(data / "manifest.json")
        manifest["personSearch"]["broad"] = config
        files = [p for p in data.rglob("*.json") if p != data / "manifest.json"]
        packed = list((data / "search_broad").rglob("*.json"))
        manifest["sizeReport"]["bytes"] = sum(p.stat().st_size for p in files)
        manifest["sizeReport"]["files"] = len(files)
        manifest["sizeReport"]["directories"]["search_broad"] = {
            "bytes": sum(p.stat().st_size for p in packed), "files": len(packed)}
        write(data / "manifest.json", manifest)
    print(f"Built broad query packs for {len(config['tokens'])} prefixes in {len(roots)} shared roots", flush=True)
    return config


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("data", type=Path)
    build_broad_search(parser.parse_args().data)
