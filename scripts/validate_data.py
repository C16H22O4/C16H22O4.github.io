"""Check every published award against official rows and all dependent summaries."""
import argparse
from collections import Counter, defaultdict
import gzip
from pathlib import Path

from rebuild_data import read, deltas, token_shard


def expand(values):
    total=0
    result=[]
    for v in values:
        total+=v
        result.append(total)
    return result


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("data",type=Path)
    parser.add_argument("extraction",type=Path)
    args=parser.parse_args()
    data=args.data
    dictionary=read(data/"dict.json")
    schools={r[0]:r[1] for r in dictionary["schools"]}
    subjects={r[0]:(r[1],r[2]) for r in dictionary["subjects"]}
    regions={r[0]:r[1] for r in dictionary["regions"]}
    provinces={r[0]:r[1] for r in dictionary["provinces"]}
    assert len(set(schools.values()))==len(schools)
    people={}
    school_rows=defaultdict(list)
    for p in (data/"people").glob("*.json"):
        for r in read(p):
            assert r[0] not in people and r[4] in schools
            people[r[0]]=r
            school_rows[r[4]].append(r[0])
    assert sorted(people)==list(range(1,len(people)+1))
    published=Counter()
    competition_details=defaultdict(list)
    medals=defaultdict(lambda:[0]*6)
    province_rows=defaultdict(set)
    edition_counts=Counter()
    index=read(data/"competitions/index.json")
    for key,count in index.items():
        scope,province,edition,subject=key.split("_")
        province,edition,subject=int(province),int(edition),int(subject)
        scope=1 if scope=="P" else 2
        entries=read(data/"competitions"/(key+".json"))
        assert len(entries)==count
        for pid,row,rank,sid,region,award in entries:
            person=people[row]
            assert person[1]==pid and person[4]==sid
            published[(edition,scope,regions[region],schools[sid],person[3],*subjects[subject],award)]+=1
            competition_details[pid].append([edition,scope,region,province,rank,subject,award])
            medals[row][(0 if scope==2 else 3)+max(award,1)-1]+=1
            edition_counts[edition,scope]+=1
            if province:province_rows[province].add(row)
    print(f"Read {sum(published.values())} published awards",flush=True)
    with gzip.open(args.extraction,"rt",encoding="utf-8") as f:
        sources=__import__('json').load(f)
    expected=Counter()
    seen=set()
    for source in sources:
        for row in source["rows"]:
            identity=tuple(row[:9])
            if identity in seen:continue
            seen.add(identity)
            expected[tuple(row[:8])]+=1
    assert expected==published, {"missing":(expected-published).most_common(5),"extra":(published-expected).most_common(5)}
    detail_count=0
    for path in (data/"details").glob("*.json"):
        for pid,records in read(path):
            assert sorted(records)==sorted(competition_details[pid])
            detail_count+=len(records)
    for row,person in people.items():
        assert person[5:11]==medals[row]
        assert sum(person[5:11])==person[11]
        shard=read(data/"person_lookup"/(person[2][:2]+".json")) if row<=10 else None
        if shard is not None:assert [person[2],person[1],row] in shard
    for sid,rows in school_rows.items():
        assert sorted(rows)==read(data/"schools"/f"{sid}.json")
    all_school_rows={}
    for path in (data/"school_rows").glob("*.json"):
        for sid,values in read(path):all_school_rows[sid]=expand(values)
    assert all_school_rows=={sid:sorted(rows) for sid,rows in school_rows.items()}
    summaries=read(data/"schools/index.json")
    for school in summaries:
        sid=school[0]
        counts=[sum(people[row][i] for row in school_rows[sid]) for i in range(5,11)]
        assert school[3:9]==counts
        assert school[9]==school[11]==sum(counts)
        assert school[10]==len(school_rows[sid])
        for scope,position in [(1,2),(2,12)]:
            ranks=(r[4] for row in school_rows[sid] for r in competition_details[people[row][1]] if r[1]==scope and r[4]>0)
            assert school[position]==min(ranks,default=None), (school[1],scope)
    assert read(data/"home.json")["topSchools"]==summaries[:10]
    for pid,rows in province_rows.items():
        assert sorted(rows)==expand(read(data/"province_rows"/f"{pid}.json"))
    by_name={name:sid for sid,name in schools.items()}
    for name in ["南京理工大学","南京理工大学紫金学院","南京理工大学泰州科技学院","电子科技大学","电子科技大学成都学院","电子科技大学中山学院","浙江大学","浙江大学城市学院","苏州大学","苏州大学文正学院"]:
        if name not in by_name:continue
        sid=by_name[name]
        rows=school_rows[sid]
        assert rows and all(schools[people[row][4]]==name for row in rows)
        for token in ["n:"+name[:2],"c:"+name[0]]:
            shard=read(data/"school_search_ids"/f"{token_shard(token):02x}.json")
            entry=next(e for e in shard if e[0]==token)
            assert sid in expand(entry[1])
        print(name,len(rows),'people',sum(people[row][11] for row in rows),'awards',flush=True)
    # A known source row on page 1 of the fourth Jiangsu provincial PDF must
    # belong to the parent university, including through the name index.
    example=[r for r in people.values() if r[3]=="张永辉" and schools[r[4]]=="南京理工大学"]
    assert len(example)==1
    assert any(r[0]==4 and r[1]==1 for r in competition_details[example[0][1]])
    for token in ["n:张永","c:张","p:zyh","p:zhangyonghui"]:
        entries=read(data/"search"/f"{token_shard(token):02x}.json")
        assert example[0][0] in expand(next(e[1] for e in entries if e[0]==token))
    meta=read(data/"meta.json")
    assert meta["recordCount"]==sum(published.values())==detail_count==sum(p[11] for p in people.values())
    assert meta["contestantCount"]==len(people)
    assert meta["schoolCount"]==len(summaries)==len(school_rows)
    assert edition_counts[17,2]>9000 and edition_counts[16,2]==0
    print('PASS: every PDF award, school identity, detail, total and row index agrees.',flush=True)


if __name__=="__main__":
    main()
