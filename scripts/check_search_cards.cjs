// Compare packed queries with the original provider and verify every published pack.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => JSON.parse(fs.readFileSync(path.join(root, 'data', file), 'utf8'));
const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const manifest = read('manifest.json');
const config = manifest.personSearch;
const people = new Map(), histories = new Map(), postings = new Map();
for (const name of fs.readdirSync(path.join(root, 'data/people')))
  for (const raw of read(`people/${name}`)) people.set(raw[0], raw);
for (const name of fs.readdirSync(path.join(root, 'data/details')))
  for (const [pid, rows] of read(`details/${name}`)) histories.set(pid, rows);
for (const name of fs.readdirSync(path.join(root, 'data/search')))
  for (const [token, rows] of read(`search/${name}`)) postings.set(token, rows);
function hash(token, count) {
  let value = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) value = Math.imul(value ^ token.charCodeAt(i), 0x01000193);
  return (value >>> 0) % count;
}
const prefixSet = new Set();
for (let i = 0; i < config.prefixShards; i++) {
  for (const prefix of read(`search_cards/prefixes/${i.toString(16).padStart(2, '0')}.json`)) {
    assert.equal(hash(`p:${prefix.slice(0, 2)}`, config.prefixShards), i);
    prefixSet.add(prefix);
  }
}
const seen = new Set();
let cards = 0;
for (let i = 0; i < config.shards; i++) {
  const pack = read(`search_cards/${i.toString(16).padStart(3, '0')}.json`);
  const ids = new Set();
  for (const raw of pack.people) {
    assert(!ids.has(raw[0])); ids.add(raw[0]); cards++;
    assert.deepEqual(raw.slice(0, 13), people.get(raw[0]));
    assert.deepEqual(raw[13], histories.get(raw[1]));
  }
  for (const [token, deltas] of Object.entries(pack.postings)) {
    assert(!seen.has(token)); seen.add(token);
    assert(postings.has(token));
    let head = token;
    if (token.startsWith('p:')) {
      const prefix = [...Array(token.length - 3)].map((_, j) => token.slice(2, j + 4)).find(p => prefixSet.has(p));
      assert(prefix); head = `p:${prefix}`;
    }
    assert.equal(hash(head, config.shards), i);
    if (deltas === null) { assert(postings.get(token).length > 256); continue; }
    assert.deepEqual(deltas, postings.get(token));
    let row = 0;
    for (const delta of deltas) { row += delta; assert(ids.has(row), `Missing card ${row} for ${token}`); }
  }
}
for (const [token, rows] of postings) {
  const selectivePinyin = token.startsWith('p:') && token.length >= 4 && rows.length <= 256;
  if (token.startsWith('n:') || selectivePinyin) assert(seen.has(token), `Missing posting ${token}`);
}
console.log(`PASS: ${seen.size} packed postings and ${cards} identity/history copies match authoritative data.`);

const broad = config.broad;
const subjects = new Map(read('dict.json').subjects.map(r => [r[0], {language:r[1], group:r[2]}]));
const expand = deltas => {let row=0; return deltas.map(delta => row+=delta);};
assert.deepEqual(broad.tokens, [...postings].filter(([token, rows]) => token.startsWith('p:') && rows.length>256)
  .map(([token])=>token.slice(2)).sort());
const broadRoots = [...new Set(broad.tokens.map(q => q.slice(0,2)))];
for (const selection of ['latest','history']) for (const [language, code] of Object.entries(broad.languages)) {
  for (const root of broadRoots) {
    const pack = read(`search_broad/${selection}/${code}/${root}.json`);
    const expectedRows = expand(postings.get(`p:${root}`)).filter(row => histories.get(people.get(row)[1])
      .some(r => subjects.get(r[5]).language===language && (selection==='history' || r[0]===broad.latestEdition)));
    assert.deepEqual(pack.people.map(raw=>raw[0]),expectedRows);
    const allowed = new Set(expectedRows);
    for (const raw of pack.people) {
      assert.deepEqual(raw.slice(0,13), people.get(raw[0]));
      assert.deepEqual(raw[13], histories.get(raw[1]).filter(r => subjects.get(r[5]).language===language &&
        (selection==='history' || r[0]===broad.latestEdition)));
    }
    const expectedTokens = broad.tokens.filter(q => q!==root && q.slice(0,2)===root);
    assert.deepEqual(Object.keys(pack.postings).sort(),expectedTokens.sort());
    for (const [token, deltas] of Object.entries(pack.postings))
      assert.deepEqual(expand(deltas),expand(postings.get(`p:${token}`)).filter(row=>allowed.has(row)));
  }
}
console.log(`PASS: all ${broadRoots.length*6} broad packs preserve every identity, record and prefix match by language/edition.`);

function provider(packed) {
  const dataManifest = structuredClone(manifest);
  if (!packed) delete dataManifest.personSearch;
  const requests = [];
  const context = vm.createContext({URLSearchParams, manifest: dataManifest,
    async fetchJson(url) { requests.push(url); return read(url.slice(6)); }
  });
  vm.runInContext(`
    const PAGE_SIZE=50, DEFAULT_PERSON_EDITIONS=[17];
    const PERSON_LANGUAGES=['C/C++','Java','Python'], DEFAULT_PERSON_LANGUAGE='C/C++', STATIC_LOAD_CONCURRENCY=8;
    const columns=[['nationalFirst'],['nationalSecond'],['nationalThird'],['provincialFirst'],['provincialSecond'],['provincialThird'],['total']];
    let dataProvider;
    ${source.slice(source.indexOf('function normalizeClientText('), source.indexOf('async function createDataProvider('))}
    ${source.slice(source.indexOf('class StaticDataProviderV2 '), source.indexOf('function setEmpty('))}
    dataProvider=new StaticDataProviderV2(manifest); globalThis.provider=dataProvider;
  `, context);
  return {value: context.provider, requests};
}
const plain = value => JSON.parse(JSON.stringify(value));
(async () => {
  const current = provider(true), legacy = provider(false);
  // Surname aliases must survive both the compact packs and the base index.
  // Use known Chinese identities as the independent oracle, not the new pinyin postings.
  const surnameCases = [
    ['曾令涵', ['zlh','zenglinghan','clh','cenglinghan']],
    ['单一凡', ['syf','shanyifan']], ['解一博', ['xyb','xieyibo']],
    ['区俊杰', ['ojj','oujunjie']], ['仇一帆', ['qyf','qiuyifan']],
    ['查乾', ['zq','zhaqian']], ['翟一伟', ['zyw','zhaiyiwei']],
    ['覃一哲', ['qyz','qinyizhe']], ['缪一鸣', ['mym','miaoyiming']],
    ['单于婧', ['cyj','chanyujing']],
  ];
  for (const [name, queries] of surnameCases) {
    const identities = [...people.values()].filter(raw=>raw[3]===name);
    assert(identities.length, `Missing test identity ${name}`);
    for (const q of queries) for (const candidate of [current,legacy]) {
      const rows = new Set(await candidate.value.candidateIds(q));
      for (const raw of identities) assert(rows.has(raw[0]), `${q} must find ${name}`);
    }
  }
  const zeng = [...people.values()].find(raw=>raw[3]==='曾令涵');
  const school = read('dict.json').schools.find(raw=>raw[0]===zeng[4])[1];
  for (const q of ['zlh','ZLH','ｚｌｈ','zenglinghan','clh']) {
    const params = new URLSearchParams({q,school,editions:'all'});
    const result = await current.value.search(params,1);
    assert(result.items.some(person=>person.id===zeng[2]), `${q} must display 曾令涵`);
    assert.deepEqual(plain(result),plain(await legacy.value.search(params,1)));
  }
  const aliasQuery = provider(true);
  await aliasQuery.value.search(new URLSearchParams({q:'zenglinghan'}),1);
  assert.equal(aliasQuery.requests.length,3,'Surname full pinyin must retain the 3-request fast path');
  assert(aliasQuery.requests.every(url=>!/\/(people|details|person_filters)\//.test(url)));
  console.log('PASS: surname full pinyin/initials find real identities, retain old aliases, and use compact query packs.');
  const cases = [
    {q:'fcy'}, {q:'FCY'}, {q:'ｆｃｙ'}, {q:'fangchengye'}, {q:'fangchengyex'},
    {q:'孙涛'}, {q:'王伟'}, {q:'张'}, {q:'notaname'}, {q:'x'},
    {q:'fcy', editions:'15,16,17'}, {q:'fcy', editions:'all'},
    {q:'fcy', editions:'15,17'}, {q:'fcy', editions:''},
    {q:'fcy', group:'大学B组'}, {q:'fcy', group:'大学A组,大学B组'},
    {q:'fcy', group:''}, {q:'fcy', province:'北京'}, {q:'fcy', province:'不存在的省'},
    {q:'fcy', school:'北京信息科技大学'}, {q:'fcy', school:'bjxxkjdx'},
    {q:'fcy', language:'Java'}, {q:'fcy', language:'Python'}, {q:'fcy', language:'all'},
    {q:'fcy', editions:'all', offset:'10', limit:'7'}, {q:'孙涛', offset:'1', limit:'1'},
    {q:'fcy', offset:'1000'}, {q:'fcy', school:'不存在的学校'},
  ];
  for (const values of cases) {
    const params = new URLSearchParams(values);
    const actual = await current.value.search(params, 1);
    const expected = await legacy.value.search(params, 1);
    assert.deepEqual(plain(actual), plain(expected), JSON.stringify(values));
  }
  for (const q of ['jx','jm','li','zh','zhang','j','x']) {
    const params=new URLSearchParams({q});
    assert.deepEqual(plain(await current.value.search(params,1)),plain(await legacy.value.search(params,1)),q);
    const fast=provider(true);
    const page=await fast.value.search(params,1);
    assert.equal(fast.requests.length,2,`${q} must use dictionary + one language/edition pack`);
    assert(fast.requests.every(url=>url==='/data/dict.json' || url.startsWith('/data/search_broad/')));
    let recomputations=0;
    const scoped=fast.value.scopedPerson.bind(fast.value);
    fast.value.scopedPerson=(...args)=>{recomputations++;return scoped(...args);};
    params.set('offset','50');const next=await fast.value.search(params,1);
    const oldNext=await legacy.value.search(params,1);
    assert.deepEqual(plain(next),plain(oldNext));
    assert.equal(fast.requests.length,2,`${q} pagination should reuse its pack`);
    assert.equal(recomputations,0,`${q} pagination should reuse filtered and sorted results`);
    assert.equal(page.total,next.total);
  }
  const groupOrder = new Map([['大学A组',0],['本科A组',0],['大学B组',1],['本科B组',1],
    ['大学C组',2],['高职组',2],['高职高专组',2],['研究生组',3]]);
  const cmp = (a,b) => {for(let i=0;i<a.length;i++) if(a[i]!==b[i])return a[i]-b[i];return 0;};
  const key = record => [record[1]===2?0:1,groupOrder.get(subjects.get(record[5]).group)??4,record[4],-record[0],record[5]];
  for (const q of ['jx','jm','li','zhang']) for (const language of ['C/C++','Java','Python']) {
    for (const editions of ['17','15,16,17','15,17','all','16']) {
      for (const group of [null,'大学A组,大学B组','研究生组']) {
        const params=new URLSearchParams({q,language,editions});
        if(group)params.set('group',group);
        const years=editions==='all'?null:editions.split(',').map(Number);
        const expected=[];
        for(const row of expand(postings.get(`p:${q}`))) {
          const records=histories.get(people.get(row)[1]).filter(r => subjects.get(r[5]).language===language &&
            (!years || years.includes(r[0])) && (!group || group.split(',').includes(subjects.get(r[5]).group)));
          if(!records.length)continue;
          const best=records.slice().sort((a,b)=>cmp(key(a),key(b)))[0],counts=[0,0,0,0,0,0];
          records.forEach(r=>counts[(r[1]===2?0:3)+Math.max(r[6],1)-1]++);
          expected.push({row,counts,ranking:[best[1],best[5],best[4],best[0]],key:[...key(best),row]});
        }
        expected.sort((a,b)=>cmp(a.key,b.key));
        const actual=await current.value.search(params,1);
        assert.equal(actual.total,expected.length,params.toString());
        assert.deepEqual(plain(actual.items.map(p=>({row:p.rowNo,counts:[p.nationalFirst,p.nationalSecond,p.nationalThird,
          p.provincialFirst,p.provincialSecond,p.provincialThird],ranking:p.ranking}))),
          expected.slice(0,50).map(({row,counts,ranking})=>({row,counts,ranking})),params.toString());
      }
    }
  }
  for(const values of [{q:'JX'},{q:'ｊｍ'},{q:'jx',province:'北京'},{q:'jm',school:'北京'},
    {q:'jx',editions:''},{q:'jx',group:''},{q:'jm',school:'bj',editions:'all'}]) {
    const params=new URLSearchParams(values);
    assert.deepEqual(plain(await current.value.search(params,1)),plain(await legacy.value.search(params,1)),JSON.stringify(values));
  }
  console.log('PASS: broad pinyin requests, cached pagination, and 180 raw-history edition/language/group combinations.');
  // Full Chinese names take the same compact route as their leading bigram.
  const fullName = (await current.value.search(new URLSearchParams({q:'fangchengye'}), 1)).items[0].name;
  for (const q of [fullName, fullName.slice(1)]) {
    const params = new URLSearchParams({q, editions:'all'});
    assert.deepEqual(plain(await current.value.search(params, 1)), plain(await legacy.value.search(params, 1)));
  }
  // A name cache must never replace full-history totals used by detail pages.
  const match = (await current.value.search(new URLSearchParams({q:'fcy'}), 1)).items[0];
  assert.deepEqual(plain(await current.value.contestant(match.id)), plain(await legacy.value.contestant(match.id)));
  const competitionParams = new URLSearchParams({scope:'national', group:'大学B组', q:fullName});
  const fresh = provider(true), old = provider(false);
  assert.deepEqual(plain(await fresh.value.competition(competitionParams, 1)), plain(await old.value.competition(competitionParams, 1)));
  assert(!fresh.requests.some(url => url.startsWith('/data/people/')));
  console.log(`PASS: ${cases.length + 4} query, paging, filter, detail and competition regressions.`);
  const fast = provider(true);
  const params = new URLSearchParams({q:'fcy'});
  const first = await fast.value.search(params, 1);
  assert.equal(first.total, 10);
  assert.equal(fast.requests.length, 3);
  assert(fast.requests.every(url => !/\/(people|details|person_filters)\//.test(url)));
  await fast.value.search(params, 1); assert.equal(fast.requests.length, 3);
  params.set('editions', 'all'); await fast.value.search(params, 1); assert.equal(fast.requests.length, 3);
  console.log('PASS: fcy uses 3 cold requests and no additional requests for repetition or edition changes.');
})().catch(error => {console.error(error); process.exitCode = 1;});
