"""Rebuild name search and its fast packs without changing award data or IDs."""
import argparse
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from build_search_cards import build_search_cards
from rebuild_data import read, write, write_tokens
from search_tokens import tokens


def build_name_search(data):
    data = Path(data)
    names = defaultdict(list)
    for path in sorted((data / "people").glob("*.json")):
        for row in read(path):
            names[row[3]].append(row[0])
    postings = defaultdict(list)
    aliases = 0
    for number, (name, rows) in enumerate(names.items(), 1):
        indexed = tokens(name, person=True)
        aliases += indexed != tokens(name)
        for token in indexed:
            postings[token].extend(rows)
        if number % 50000 == 0:
            print(f"Indexed {number}/{len(names)} distinct names", flush=True)
    write_tokens(data, "search", postings)
    del postings
    print(f"Added surname aliases for {aliases} distinct names", flush=True)
    build_search_cards(data)
    manifest = read(data / "manifest.json")
    manifest["nameSearch"] = {"schema": "surname_pinyin_v1", "generatedAt":
                              datetime.now(timezone.utc).isoformat(timespec="seconds")}
    # build_search_cards refreshes packed sizes; refresh the authoritative index too.
    shards = list((data / "search").glob("*.json"))
    manifest["sizeReport"]["directories"]["search"] = {
        "bytes": sum(p.stat().st_size for p in shards), "files": len(shards)}
    write(data / "manifest.json", manifest)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path)
    build_name_search(parser.parse_args().data)
