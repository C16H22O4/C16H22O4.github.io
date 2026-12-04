"""Build static_v2 data solely from the supplied official PDF table cells.

Usage: python scripts/rebuild_data.py EXTRACTION_JSON_GZ OUTPUT --previous data
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import re

from pypinyin import lazy_pinyin

from pdf_awards import clean
from build_person_filters import build_person_filters
from build_search_cards import build_search_cards


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def deltas(values):
    values = sorted(set(values))
    return [v - (values[i-1] if i else 0) for i, v in enumerate(values)]


def token_shard(token):
    h = 0x811c9dc5
    raw = token.encode("utf-16-le")
    for i in range(0, len(raw), 2):
        h = ((h ^ (raw[i] | raw[i+1] << 8)) * 0x01000193) & 0xffffffff
    return h % 256


def tokens(text):
    text = clean(text).lower()
    result = {"c:"+c for c in text}
    result.update("n:"+text[i:i+2] for i in range(len(text)-1))
    syllables = lazy_pinyin(text, errors=lambda x: list(x))
    for value in {"".join(syllables), "".join(s[0] for s in syllables if s)}:
        value = re.sub("[^a-z0-9]", "", value)
        # Preserve the site's existing full-pinyin / initials prefix search.
        for length in range(1,min(len(value),24)+1):
            result.add("p:"+value[:length])
    return result


def write_tokens(out, directory, entries):
    shards = defaultdict(list)
    for token, ids in sorted(entries.items()):
        shards[token_shard(token)].append([token, deltas(ids)])
    for shard in range(256):
        write(out/directory/f"{shard:02x}.json", shards[shard])


def medal_key(row):
    return tuple(-int(v) for v in row)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("extraction", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--previous", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    out, previous = args.output.resolve(), args.previous.resolve()
    if out == previous or out.exists():
        raise SystemExit("Output must be a new directory, separate from previous data")
    with gzip.open(args.extraction, "rt", encoding="utf-8") as f:
        sources = json.load(f)
    relevant_issues = [(s["source"], i) for s in sources for i in s["issues"] if i[1] != "unrecognized subject" or not any(x in str(i) for x in ["Web", "软件测试"])]
    if relevant_issues:
        raise SystemExit(f"Resolve {len(relevant_issues)} extraction issues before rebuilding: {relevant_issues[:5]}")
    old_dict = read(previous/"dict.json")
    subjects = {(r[1], r[2]): r[0] for r in old_dict["subjects"]}
    old_school = {r[0]: r[1] for r in old_dict["schools"]}
    school_ids = {clean(r[1]): r[0] for r in old_dict["schools"] if r[1] != "未知学校"}
    province_ids = {r[1]: r[0] for r in old_dict["provinces"]}
    region_ids = {r[1]: r[0] for r in old_dict["regions"]}
    people, records, seen = {}, [], set()
    duplicated, source_counts, source_provinces = 0, Counter(), set()
    province_record_counts = Counter()
    source_manifest = []
    print("Building records and exact school identities", flush=True)
    for source in sources:
        ranks = Counter()
        for raw in source["rows"]:
            edition, scope, region, school, name, language, group, award, ticket, page, line = raw
            school, name = clean(school), clean(name)
            subject = subjects[language, group]
            # National PDFs sometimes include a province column, but national
            # competition lists remain a single nationwide list in static_v2.
            province = region if scope == 1 else ""
            if province and province not in province_ids:
                province_ids[province] = max(province_ids.values(), default=0)+1
            if region not in region_ids:
                region_ids[region] = max(region_ids.values(), default=0)+1
            if school not in school_ids:
                school_ids[school] = max(school_ids.values(), default=0)+1
            rank_key = (scope, edition, province, subject)
            ranks[rank_key] += 1
            rank = ranks[rank_key]
            # A ticket identifies an award row within a session; older PDFs have
            # no ticket. Preserve distinct same-name students when tickets differ.
            identity = (edition,scope,region,school,name,subject,award,ticket)
            if identity in seen:
                duplicated += 1
                continue
            seen.add(identity)
            person_key = (name,school)
            person = people.setdefault(person_key,{"counts":[0]*6,"total":0,"flags":0,"records":[],"provinces":set()})
            medal = (0 if scope == 2 else 3) + max(award,1)-1
            person["counts"][medal] += 1
            person["total"] += 1
            if rank == 1:
                person["flags"] |= 1 if scope == 1 else 2
            if province:
                person["provinces"].add(province)
                source_provinces.add(province)
            record = [edition,scope,region_ids[region],province_ids.get(province,0),rank,subject,award]
            person["records"].append(record)
            records.append((person_key,record,source["source"],page))
            source_counts[source["source"]] += 1
            province_record_counts[province] += 1
        source_manifest.append({"path":source["source"],"sha256":source["sha256"],"pages":source["pages"],"rows":source_counts[source["source"]],**({"excluded":source["excluded"]} if "excluded" in source else {}),**({"cellRepairs":source["cellRepairs"]} if "cellRepairs" in source else {})})
    print(f"{len(records)} awards; {len(people)} people; {duplicated} duplicate PDF rows removed",flush=True)

    old_people, old_ids = {}, {}
    for path in (previous/"people").glob("*.json"):
        for row in read(path):
            old_people[row[0]] = row
            old_ids[row[3],clean(old_school[row[4]])] = row[2]
    ordered = sorted(people, key=lambda k: (medal_key(people[k]["counts"]), -people[k]["total"], k[0], k[1]))
    person_rows, school_rows, province_rows, lookups, detail_shards = [], defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list)
    name_rows = defaultdict(list)
    used_ids = set()
    for row_no, key in enumerate(ordered,1):
        p = people[key]
        name, school = key
        pid = row_no
        public_id = old_ids.get(key) or hashlib.sha256((school+"\0"+name).encode("utf-8")).hexdigest()[:16]
        assert public_id not in used_ids, (key,public_id)
        used_ids.add(public_id)
        p.update(pid=pid,row=row_no,sid=school_ids[school])
        row = [row_no,pid,public_id,name,school_ids[school],*p["counts"],p["total"],p["flags"]]
        person_rows.append(row)
        school_rows[p["sid"]].append(row_no)
        name_rows[name].append(row_no)
        for province in p["provinces"]:
            province_rows[province_ids[province]].append(row_no)
        lookups[public_id[:2]].append([public_id,pid,row_no])
        p["records"].sort(key=lambda r:(-r[0],-r[1],r[5],r[4]))
        detail_shards[(pid-1)//5000].append([pid,p["records"]])
    for i in range(0,len(person_rows),1000):
        write(out/"people"/f"{i//1000}.json",person_rows[i:i+1000])
    for i, values in detail_shards.items():
        write(out/"details"/f"{i}.json",values)
    for i in range(256):
        write(out/"person_lookup"/f"{i:02x}.json",sorted(lookups[f"{i:02x}"]))
    for sid, rows in school_rows.items():
        write(out/"schools"/f"{sid}.json",rows)
    school_row_shards=defaultdict(list)
    for sid,rows in sorted(school_rows.items()):
        school_row_shards[(sid-1)//256].append([sid,deltas(rows)])
    for i in range((max(school_rows)-1)//256+1):
        write(out/"school_rows"/f"{i}.json",school_row_shards[i])
    for province_id, rows in province_rows.items():
        write(out/"province_rows"/f"{province_id}.json",deltas(rows))

    school_stats = {}
    for school, sid in school_ids.items():
        if sid not in school_rows:
            continue
        counts=[sum(person_rows[r-1][5+i] for r in school_rows[sid]) for i in range(6)]
        best=[None,None]
        for row in school_rows[sid]:
            for record in people[ordered[row-1]]["records"]:
                scope,rank=record[1]-1,record[4]
                if rank>0 and (best[scope] is None or rank<best[scope]):
                    best[scope]=rank
        total=sum(counts)
        # Keep medal/count offsets stable; provincial rank is at 2, national at 12.
        school_stats[sid]=[sid,school,best[0],*counts,total,len(school_rows[sid]),total,best[1]]
    schools=sorted(school_stats.values(), key=lambda r:(medal_key(r[3:9]),-r[9],r[1]))
    write(out/"schools"/"index.json",schools)
    competitions=defaultdict(list)
    current_by_key=defaultdict(set)
    for key,record,source,page in records:
        p=people[key]
        edition,scope,region,province,rank,subject,award=record
        index=f"{'P' if scope==1 else 'N'}_{province}_{edition}_{subject}"
        competitions[index].append([p["pid"],p["row"],rank,p["sid"],region,award])
        current_by_key[edition,scope,subject,province,key[0],award].add(key[1])
    for index,entries in competitions.items():
        entries.sort(key=lambda r:(r[2],r[4],r[1]))
        write(out/"competitions"/f"{index}.json",entries)
    write(out/"competitions"/"index.json",{k:len(v) for k,v in sorted(competitions.items())})
    now=datetime.now(timezone.utc).isoformat(timespec="seconds")
    meta={"recordCount":len(records),"contestantCount":len(people),"schoolCount":len(schools),"pdfCount":sum(v>0 for v in source_counts.values()),"currentEdition":max(r[0] for _,r,_,_ in records),"currentEditionLabel":"第十七届","lastImportedAt":now}
    write(out/"meta.json",meta)
    write(out/"home.json",{"meta":meta,"topContestants":person_rows[:10],"topSchools":schools[:10]})
    province_entries=[]
    for province in source_provinces:
        pid=province_ids[province]
        syllables=lazy_pinyin(province)
        count=province_record_counts[province]
        province_entries.append([pid,province,count,province.lower(),"".join(syllables),"".join(s[0] for s in syllables)])
    province_entries.sort(key=lambda r:(-r[2],r[1]))
    dictionary={"subjects":old_dict["subjects"],"schools":[[sid,school,school.lower()] for school,sid in sorted(school_ids.items(),key=lambda x:x[1]) if sid in school_rows],"provinces":province_entries,"regions":[[sid,name] for name,sid in sorted(region_ids.items(),key=lambda x:x[1])]}
    write(out/"dict.json",dictionary)
    options=read(previous/"options.json")
    options["provinces"]=[{"value":r[1],"label":r[1],"total":r[2]} for r in province_entries]
    write(out/"options.json",options)
    print("Building name and school search indexes",flush=True)
    search=defaultdict(list)
    for i,(name,rows) in enumerate(name_rows.items(),1):
        for token in tokens(name):
            search[token].extend(rows)
        if i%50000==0:print(f"Indexed {i}/{len(name_rows)} distinct names",flush=True)
    write_tokens(out,"search",search)
    del search
    school_search=defaultdict(list)
    for school,sid in school_ids.items():
        if sid in school_rows:
            for token in tokens(school):school_search[token].append(sid)
    write_tokens(out,"school_search_ids",school_search)
    build_person_filters(out, update_manifest=False)
    search_config = build_search_cards(out, update_manifest=False)
    manifest={"schema":"static_v2","generatedAt":now,"pageSize":50,"personShardSize":1000,"detailShardSize":5000,"schoolRowShardSize":256,"tokenShards":256,"lookupPrefixLength":2,"meta":meta,"competitionCount":len(competitions)}
    manifest["personFilters"]={"schema":"person_rank_v1","index":"/data/person_filters/index.json"}
    manifest["personSearch"] = search_config
    files=list(out.rglob("*.json"))
    dirs={}
    for d in out.iterdir():
        if d.is_dir():
            fs=list(d.rglob("*.json"));dirs[d.name]={"bytes":sum(f.stat().st_size for f in fs),"files":len(fs)}
    manifest["sizeReport"]={"bytes":sum(f.stat().st_size for f in files),"files":len(files),"directories":dirs,"rootFiles":{f.name:f.stat().st_size for f in out.glob("*.json")}}
    write(out/"manifest.json",manifest)

    corrections=Counter();unmatched=Counter();matched=0
    old_subject={r[0]:(r[1],r[2]) for r in old_dict["subjects"]}
    for path in (previous/"competitions").glob("[NP]_*.json"):
        scope,province,edition,subject=path.stem.split("_")
        for old in read(path):
            old_person=old_people[old[1]]
            key=(int(edition),1 if scope=="P" else 2,int(subject),int(province),clean(old_person[3]),old[5])
            correct=current_by_key.get(key,set())
            if len(correct)==1:
                matched+=1
                actual=next(iter(correct));before=clean(old_school[old[3]])
                if before!=actual:corrections[before,actual]+=1
            elif not correct:unmatched[int(edition),scope]+=1
    all_names=sorted(s[1] for s in schools)
    prefix_pairs=[(a,b) for a in all_names for b in all_names if len(a)<len(b) and b.startswith(a)]
    report={"generatedAt":now,"meta":meta,"sourcePdfCount":len(sources),"duplicateAwardRowsRemoved":duplicated,"matchedOldAwards":matched,"schoolAssignmentsCorrected":sum(corrections.values()),"schoolCorrections":[{"before":a,"after":b,"records":n} for (a,b),n in corrections.most_common()],"prefixSchoolPairs":[{"school":a,"distinctSchool":b,"schoolRecords":school_stats[school_ids[a]][11],"distinctSchoolRecords":school_stats[school_ids[b]][11]} for a,b in prefix_pairs],"oldAwardsWithoutUniqueSourceMatch":[{"edition":e,"scope":s,"records":n} for (e,s),n in sorted(unmatched.items())],"sourceManifest":source_manifest,"policy":"Exact normalized PDF cell text defines each school. No prefix, substring, fuzzy or alias school merges. Only supplied PDF award rows are published; uncovered old rows remain in Git history, not in the rebuilt data."}
    write(args.report,report)
    print(json.dumps({"meta":meta,"correctedAssignments":sum(corrections.values()),"prefixPairs":len(prefix_pairs)},ensure_ascii=False),flush=True)


if __name__ == "__main__":
    main()
