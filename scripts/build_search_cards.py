"""Pack selective name postings with identities and history for static queries.

Pinyin descendants share their first selective prefix's pack, so long names do
not duplicate the same history once per typed character. Broad pinyin tokens
use language-specific packs. No new transliteration dependency is
needed: the authoritative search postings are reused verbatim.
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path
from build_broad_search import build_broad_search

SHARDS = 2048
PREFIX_SHARDS = 64
MAX_CANDIDATES = 256


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def token_hash(token):
    value = 0x811c9dc5
    raw = token.encode("utf-16-le")
    for i in range(0, len(raw), 2):
        value = ((value ^ (raw[i] | raw[i + 1] << 8)) * 0x01000193) & 0xffffffff
    return value


def rows_from_deltas(deltas):
    row = 0
    for delta in deltas:
        row += delta
        yield row


def build_search_cards(data, update_manifest=True):
    data = Path(data)
    postings = {token: rows for path in sorted((data / "search").glob("*.json"))
                for token, rows in read(path)}
    # A descendant is always a subset of its prefix. Keep only the shortest
    # selective prefix; it can answer every longer prefix from the same pack.
    prefixes = set()
    for token in sorted((t for t in postings if t.startswith("p:") and len(t) >= 4), key=lambda t: (len(t), t)):
        if len(postings[token]) <= MAX_CANDIDATES and not any(token[:i] in prefixes for i in range(4, len(token))):
            prefixes.add(token)
    buckets = defaultdict(dict)
    for token, deltas in postings.items():
        if token.startswith("c:"):
            continue  # Single-character queries keep their existing broad path.
        if token.startswith("p:"):
            head = next((token[:i] for i in range(4, len(token) + 1) if token[:i] in prefixes), None)
            if head is None:
                continue
        else:
            head = token
        buckets[token_hash(head) % SHARDS][token] = deltas if len(deltas) <= MAX_CANDIDATES else None
    people = {row[0]: row for path in (data / "people").glob("*.json") for row in read(path)}
    histories = {pid: rows for path in (data / "details").glob("*.json") for pid, rows in read(path)}
    out = data / "search_cards"
    for shard in range(SHARDS):
        tokens = buckets.get(shard, {})
        rows = sorted({row for deltas in tokens.values() if deltas is not None for row in rows_from_deltas(deltas)})
        # Full identity counts are retained for existing detail/competition code.
        cards = [[*people[row], histories[people[row][1]]] for row in rows]
        write(out / f"{shard:03x}.json", {"postings": dict(sorted(tokens.items())), "people": cards})
    routes = defaultdict(list)
    for token in sorted(prefixes):
        routes[token_hash(token[:4]) % PREFIX_SHARDS].append(token[2:])
    for shard in range(PREFIX_SHARDS):
        write(out / "prefixes" / f"{shard:02x}.json", routes[shard])
    config = {"schema": "person_search_v1", "directory": "/data/search_cards", "shards": SHARDS,
              "prefixShards": PREFIX_SHARDS,
              "broadBigrams": sorted(t for t, rows in postings.items() if t.startswith("n:") and len(rows) > MAX_CANDIDATES)}
    config["broad"] = build_broad_search(data, postings, people, histories, update_manifest=False)
    if update_manifest:
        manifest = read(data / "manifest.json")
        manifest["personSearch"] = config
        files = [p for p in data.rglob("*.json") if p != data / "manifest.json"]
        packed = list(out.rglob("*.json"))
        manifest["sizeReport"]["bytes"] = sum(p.stat().st_size for p in files)
        manifest["sizeReport"]["files"] = len(files)
        manifest["sizeReport"]["directories"]["search_cards"] = {
            "bytes": sum(p.stat().st_size for p in packed), "files": len(packed)}
        broad = list((data / "search_broad").rglob("*.json"))
        manifest["sizeReport"]["directories"]["search_broad"] = {
            "bytes": sum(p.stat().st_size for p in broad), "files": len(broad)}
        write(data / "manifest.json", manifest)
    print(f"Built {SHARDS} name packs and {len(prefixes)} selective pinyin prefixes", flush=True)
    return config


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("data", type=Path)
    build_search_cards(parser.parse_args().data)
