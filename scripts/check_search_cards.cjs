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
