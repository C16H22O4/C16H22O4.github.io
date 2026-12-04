// Verify frontend queries and generated rankings independently from complete award history.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const data = path.resolve(process.argv[2] || path.join(root, 'data'));
const read = file => JSON.parse(fs.readFileSync(path.join(data, file), 'utf8'));
const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const dict = read('dict.json'), manifest = read('manifest.json'), index = read('person_filters/index.json');
const languages = ['C/C++', 'Java', 'Python'];
const subjects = new Map(dict.subjects.map(row => [row[0], {language: row[1], group: row[2]}]));
const people = new Map(), records = new Map();
for (const name of fs.readdirSync(path.join(data, 'people'))) for (const raw of read(`people/${name}`)) people.set(raw[0], raw);
for (const name of fs.readdirSync(path.join(data, 'details'))) for (const [pid, rows] of read(`details/${name}`)) records.set(pid, rows);
// Legacy naming aliases keep historical entries in the corresponding modern group.
const groupBuckets = new Map([['大学A组',0],['本科A组',0],['大学B组',1],['本科B组',1],
  ['大学C组',2],['高职组',2],['高职高专组',2],['研究生组',3]]);
function rankKey(record) {
  const subject = subjects.get(record[5]);
  return [record[1] === 2 ? 0 : 1, groupBuckets.get(subject.group) ?? 4, record[4], -record[0], record[5]];
}
function compareKeys(a,b) { for (let i=0;i<a.length;i++) if (a[i]!==b[i]) return a[i]-b[i]; return 0; }
function expectedFor(years,language,groups) {
  const result = new Map();
  for (const [row,person] of people) {
    const matching = records.get(person[1]).filter(r => (!years || years.includes(r[0])) &&
      (!language || subjects.get(r[5]).language===language) && (!groups || groups.includes(subjects.get(r[5]).group)));
    if (!matching.length) continue;
    const counts=[0,0,0,0,0,0]; let flags=0;
    for (const r of matching) {
      counts[(r[1]===2 ? 0 : 3)+Math.max(r[6],1)-1]++;
      if (r[4]===1) flags |= r[1]===2 ? 2 : 1;
    }
    const best=matching.slice().sort((a,b)=>compareKeys(rankKey(a),rankKey(b)))[0];
    result.set(row,{counts,total:matching.length,flags,ranking:[best[1],best[5],best[4],best[0]],key:[...rankKey(best),row]});
  }
  return result;
}
const expectedCache=new Map();
function expected(years,language,groups=null) {
  const key=JSON.stringify([years,language,groups]);
  if (!expectedCache.has(key)) expectedCache.set(key,expectedFor(years,language,groups));
  return expectedCache.get(key);
}
const sorted = values => [...values].sort((a,b)=>compareKeys(a[1].key,b[1].key));
function checkPerson(person,value) {
  assert(value,`Unexpected person ${person.rowNo}`);
  assert.deepEqual([person.nationalFirst,person.nationalSecond,person.nationalThird,person.provincialFirst,
    person.provincialSecond,person.provincialThird],value.counts);
  assert.equal(person.total,value.total);
  assert.equal(person.hasProvincialChampion,Boolean(value.flags&1));
  assert.equal(person.hasNationalChampion,Boolean(value.flags&2));
  assert.deepEqual(Array.from(person.ranking),value.ranking);
  assert.equal(person.group,subjects.get(value.ranking[1]).group);
  assert.equal(person.bestRank,value.ranking[2]);
}
const stale = new Map([
  ['/data/person_filters/index.json?v=20261204-person-groups',{schema:'person_medals_v2'}],
  ['/data/schools/index.json?v=20261203-query-performance',[]],
]);
const requests=[];
const context=vm.createContext({URLSearchParams,console,manifest,
  async fetch(url,options) {
    requests.push(url);
    const value=options.cache==='force-cache' && stale.has(url) ? stale.get(url) : read(url.split('?')[0].slice(6));
    stale.set(url,value);return {ok:true,status:200,json:async()=>value};
  }
});
vm.runInContext(`
  const PAGE_SIZE=50, DEFAULT_PERSON_EDITIONS=[17], RECENT_PERSON_EDITIONS=[15,16,17];
  const PERSON_LANGUAGES=['C/C++','Java','Python'], DEFAULT_PERSON_LANGUAGE='C/C++', STATIC_LOAD_CONCURRENCY=8;
  ${source.match(/^const STATIC_DATA_VERSION = .+;$/m)[0]}
  const columns=[['nationalFirst'],['nationalSecond'],['nationalThird'],['provincialFirst'],['provincialSecond'],['provincialThird'],['total']];
  let selectedLanguage='C/C++', dataProvider;
  ${source.slice(source.indexOf('function apiParams('),source.indexOf('function hasSearchInputKey('))}
  ${source.slice(source.indexOf('function versionedStaticUrl('),source.indexOf('async function createDataProvider('))}
  ${source.slice(source.indexOf('class StaticDataProviderV2 '),source.indexOf('function setEmpty('))}
  dataProvider=new StaticDataProviderV2(manifest); globalThis.provider=dataProvider;
`,context);
(async()=>{
  const provider=context.provider;
  await provider.dictionaries();
  assert.equal(index.schema,'person_rank_v1');
  // Every summary, preset and school page must encode actual stage/group/rank, not medal totals.
  for (const presetGroup of [index.latest,index.recent]) {
    for (const language of ['',...languages]) {
      const exp=expected(presetGroup.editions,language), order=sorted(exp), preset=presetGroup.presets[language];
      const cards=[];
      for (let shard=0;shard<Math.ceil(preset.total/preset.shardSize);shard++) cards.push(...read(`person_filters/presets/${preset.directory}/${shard}.json`));
      assert.equal(cards.length,order.length);
      cards.forEach((card,i)=>{
        const value=order[i][1];assert.equal(card[0],order[i][0]);
        assert.deepEqual(card.slice(0,5),people.get(card[0]).slice(0,5));
        assert.deepEqual(card.slice(5),[...value.counts,value.total,value.flags,...value.ranking]);
      });
      if (language) for (const offset of [0,50,475,Math.max(0,order.length-25)]) {
        const params=new URLSearchParams({language,editions:presetGroup.editions.join(','),offset:String(offset)});
        const result=await provider.search(params,1);
        assert.equal(result.total,order.length);
        assert.deepEqual(Array.from(result.items,p=>p.rowNo),order.slice(offset,offset+50).map(([row])=>row));
        result.items.forEach(person=>checkPerson(person,exp.get(person.rowNo)));
      }
    }
    for (const sid of presetGroup.schools) {
      const cards=read(`person_filters/${presetGroup.schoolDirectory}/${sid}.json`);
      for (const card of cards) {
        const all=expected(presetGroup.editions,'').get(card[0]);
        assert.equal(card[4],sid);
        assert.deepEqual(card.slice(5,13),[...all.counts,all.total,all.flags]);
        for (let i=0;i<languages.length;i++) {
          const value=expected(presetGroup.editions,languages[i]).get(card[0]);
          assert.deepEqual(card[13+i],value ? [...value.counts,value.flags,...value.ranking] : Array(11).fill(0));
        }
      }
    }
    console.log('PASS: every precomputed page and school summary for',presetGroup.editions.join(','),'matches raw rank and medal history.');
  }
  const selections=[
    {years:[17],language:'C/C++'}, {years:[17],language:'Java'}, {years:[17],language:'Python'},
    {years:[15,17],language:'Python'}, {years:null,language:'C/C++'}, {years:null,language:'Java'}, {years:null,language:'Python'},
    {years:[17],language:'C/C++',groups:['大学A组','大学B组']},
    {years:[15,16,17],language:'Python',groups:['大学B组','研究生组']},
    {years:null,language:'Java',groups:['本科组','高职高专组']},
    {years:[17],language:'C/C++',groups:[]}, {years:[1],language:'Python'},
  ];
  for (const selection of selections) {
    const {years,language,groups=null}=selection,exp=expected(years,language,groups),order=sorted(exp);
    const params=new URLSearchParams({language,editions:years ? years.join(',') : 'all'});
    if(groups)params.set('group',groups.join(','));
    const scope=await provider.personScope(years,language,groups);
    assert.equal(scope.summaries.size,exp.size);
    for (const [row,summary] of scope.summaries) {
      const v=exp.get(row);assert.deepEqual(Array.from(summary),[row,...v.counts,v.total,v.flags,...v.ranking]);
    }
    for (const offset of [0,50]) {
      params.set('offset',String(offset));const result=await provider.search(params,1);
      assert.equal(result.total,order.length);
      assert.deepEqual(Array.from(result.items,p=>p.rowNo),order.slice(offset,offset+50).map(([row])=>row));
      result.items.forEach(p=>checkPerson(p,exp.get(p.rowNo)));
    }
    if(order.length) {
      const person=people.get(order[0][0]);params.set('q',person[3]);params.set('school',dict.schools.find(s=>s[0]===person[4])[1]);params.set('offset','0');
      const result=await provider.search(params,1);assert(result.items.some(p=>p.rowNo===person[0]));
      result.items.forEach(p=>checkPerson(p,exp.get(p.rowNo)));
    }
    console.log('PASS: rank sorting, counts, filters, name/school search and pagination',JSON.stringify(selection));
  }
  for (const language of languages) {
    const code={'C/C++':'cpp',Java:'java',Python:'python'}[language], lifetime=expected(null,language);
    const schoolExpected=new Map();
    for (const [row,v] of lifetime) {
      const sid=people.get(row)[4];if(!schoolExpected.has(sid))schoolExpected.set(sid,{counts:[0,0,0,0,0,0],best:[null,null],rows:[]});
      const school=schoolExpected.get(sid);school.rows.push(row);v.counts.forEach((count,i)=>school.counts[i]+=count);
      for(const r of records.get(people.get(row)[1]))if(subjects.get(r[5]).language===language) {
        const pos=r[1]===1?0:1;if(school.best[pos]===null || r[4]<school.best[pos])school.best[pos]=r[4];
      }
    }
    const schools=await provider.allSchools(language);assert.equal(schools.length,schoolExpected.size);
    const expectedSchoolOrder=[...schoolExpected].sort((a,b)=>{
      for(let i=0;i<6;i++)if(a[1].counts[i]!==b[1].counts[i])return b[1].counts[i]-a[1].counts[i];
      return dict.schools.find(s=>s[0]===a[0])[1]<dict.schools.find(s=>s[0]===b[0])[1]?-1:1;
    });
    // All school totals and contestant cards are compared, independently of generator code.
    for (const school of schools) {
      const v=schoolExpected.get(school.sid);
      assert.deepEqual([school.nationalFirst,school.nationalSecond,school.nationalThird,school.provincialFirst,school.provincialSecond,school.provincialThird],v.counts);
      assert.deepEqual([school.provincialBestRank,school.nationalBestRank],v.best);
      assert.equal(school.contestantCount,v.rows.length);assert.equal(school.total,v.counts.reduce((a,b)=>a+b,0));
      const cards=read(`school_languages/${code}/${school.sid}.json`),order=sorted(new Map(v.rows.map(row=>[row,lifetime.get(row)])));
      assert.deepEqual(cards.map(card=>card[0]),order.map(([row])=>row));
      for(const card of cards){const item=lifetime.get(card[0]);assert.deepEqual(card.slice(5),[...item.counts,item.total,item.flags,...item.ranking]);}
    }
    for(const schoolName of ['南京理工大学','南京理工大学紫金学院']) {
      const detail=await provider.schoolDetail(schoolName,1,language);
      detail.items.forEach(p=>{assert.equal(p.school,schoolName);checkPerson(p,lifetime.get(p.rowNo));});
      const last=await provider.schoolDetail(schoolName,Math.max(1,Math.ceil(detail.total/50)),language);
      assert.equal(last.items.length,detail.total ? (detail.total-1)%50+1:0);
      const search=await provider.search(new URLSearchParams({school:schoolName,language}),1);
      const exp=expected([17],language);search.items.forEach(p=>checkPerson(p,exp.get(p.rowNo)));
    }
    const sample=schools[0];
    const schoolPage=await provider.schools(new URLSearchParams({language,q:sample.school}),1);
    assert(schoolPage.items.some(s=>s.sid===sample.sid));
    const national=await provider.competition(new URLSearchParams({scope:'national',language}),1);
    assert(national.items.length>0 && national.items.every(p=>p.language===language&&p.edition===17));
    const allNational=[];
    for(const [key] of Object.entries(read('competitions/index.json'))) {
      const [scope,,edition,subject]=key.split('_');
      if(scope==='N' && edition==='17' && subjects.get(Number(subject)).language===language)
        for(const row of read(`competitions/${key}.json`))allNational.push({rank:row[2],subject:Number(subject)});
    }
    allNational.sort((a,b)=>(groupBuckets.get(subjects.get(a.subject).group)??4)-(groupBuckets.get(subjects.get(b.subject).group)??4)||a.rank-b.rank);
    assert.equal(national.total,allNational.length);
    assert.deepEqual(Array.from(national.items,p=>[p.group,p.rank]),allNational.slice(0,50).map(p=>[subjects.get(p.subject).group,p.rank]));
    const person=people.get(sorted(lifetime)[0][0]);
    const detail=await provider.contestant(person[2],language);
    assert(detail.records.every(r=>r.subject.includes(language)));
    assert.equal(detail.contestant.total,lifetime.get(person[0]).total);
    console.log('PASS:',language,'schools, language-specific totals and best ranks, school contestants, details and competition order.');
  }
  const cpp=await provider.search(new URLSearchParams({language:'C/C++'}),1);
  for(const language of ['', 'all', 'C/C++,Python','unknown']) {
    const result=await provider.search(new URLSearchParams({language}),1);
    assert.deepEqual(Array.from(result.items,p=>p.rowNo),Array.from(cpp.items,p=>p.rowNo));
    const competition=await provider.competition(new URLSearchParams({scope:'national',language}),1);
    assert(competition.items.every(p=>p.language==='C/C++'));
  }
  const named=await provider.search(new URLSearchParams({q:'张永辉',school:'南京理工大学',editions:'all'}),1);
  assert(named.items.some(p=>p.name==='张永辉'));
  const pinyin=await provider.search(new URLSearchParams({q:'zyh',school:'南京理工大学',editions:'all'}),1);
  assert(pinyin.items.some(p=>p.id===named.items[0].id));
  assert.equal((await provider.search(new URLSearchParams({editions:''}),1)).total,0);
  assert.equal((await provider.competition(new URLSearchParams({scope:'national',edition:'16'}),1)).total,0);
  assert(requests.every(url=>!url.includes('v=20261204-person-groups')&&!url.includes('v=20261203-query-performance')));
  assert.equal(vm.runInContext('homeQueryParams("person",{}).get("language")',context),'C/C++');
  for(const file of ['index.html','404.html']) {
    const html=fs.readFileSync(path.join(root,file),'utf8');
    assert(html.includes('id="global-language-select"'));
    assert(!html.includes('全部语言'));
    assert(html.includes('<th>组别</th>')&&html.includes('<th>名次</th>'));
  }
  console.log('PASS: required/default C/C++, legacy mixed-language links normalize, Chinese/pinyin queries and cache migration.');
})().catch(error=>{console.error(error);process.exitCode=1;});
