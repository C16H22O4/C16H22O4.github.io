// Exercise the real frontend data provider against a rebuilt data directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const data = path.resolve(process.argv[2] || path.join(root, 'data'));
const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(data, 'manifest.json'), 'utf8'));
const helperStart = source.indexOf('function normalizeClientText(');
const helperEnd = source.indexOf('async function createDataProvider(');
const providerStart = source.indexOf('class StaticDataProviderV2 ');
const providerEnd = source.indexOf('function setEmpty(', providerStart);
const context = vm.createContext({
  URLSearchParams,
  console,
  manifest,
  async fetchJson(url) {
    assert(url.startsWith('/data/'));
    return JSON.parse(fs.readFileSync(path.join(data, url.slice(6)), 'utf8'));
  },
});
vm.runInContext(`
  const PAGE_SIZE = 50;
  const STATIC_LOAD_CONCURRENCY = 8;
  const columns = [['nationalFirst'], ['nationalSecond'], ['nationalThird'],
    ['provincialFirst'], ['provincialSecond'], ['provincialThird'], ['total']];
  let dataProvider;
  ${source.slice(source.indexOf('function apiParams('), source.indexOf('function hasSearchInputKey('))}
  ${source.slice(helperStart, helperEnd)}
  ${source.slice(providerStart, providerEnd)}
  dataProvider = new StaticDataProviderV2(manifest);
  globalThis.provider = dataProvider;
`, context);

(async () => {
  const provider = context.provider;
  const home = await provider.home();
  assert.equal(home.meta.recordCount, manifest.meta.recordCount);
  const queries = ['南京理工大学', '南京理工大学紫金学院', '电子科技大学', '电子科技大学成都学院'];
  for (const school of queries) {
    const detail = await provider.schoolDetail(school, 1);
    assert(detail.total > 0);
    assert(detail.items.every(person => person.school === school));
    const lastPage = Math.ceil(detail.total / 50);
    const last = await provider.schoolDetail(school, lastPage);
    assert.equal(last.items.length, detail.total - (lastPage - 1) * 50);
    assert(last.items.every(person => person.school === school));
    console.log(school, detail.total, 'people; exact school detail and pagination passed');
  }
  const params = new URLSearchParams({ q: '张永辉', school: '南京理工大学', limit: '50', offset: '0' });
  const search = await provider.search(params, 1);
  const person = search.items.find(item => item.name === '张永辉' && item.school === '南京理工大学');
  assert(person);
  const detail = await provider.contestant(person.id);
  assert.equal(detail.contestant.school, '南京理工大学');
  assert(detail.records.some(r => r.edition === 4 && r.scope === 'provincial'));
  const pinyin = await provider.search(new URLSearchParams({ q: 'zyh', school: '南京理工大学' }), 1);
  assert(pinyin.items.some(item => item.id === person.id));
  const competition = await provider.competition(new URLSearchParams({
    scope: 'provincial', edition: '4', province: '江苏', q: '张永辉',
  }), 1);
  assert(competition.items.some(item => item.name === '张永辉' && item.school === '南京理工大学'));
  const national = await provider.competition(new URLSearchParams({
    scope: 'national', edition: '17', language: 'C/C++', group: '大学A组',
  }), 1);
  assert.equal(national.total, 1233);
  assert(national.items.length === 50 && national.items[0].rank === 1);
  const missing = await provider.competition(new URLSearchParams({ scope: 'national', edition: '16' }), 1);
  assert.equal(missing.total, 0);
  console.log('PASS: home, Chinese search, pinyin, person detail, provincial and national lists.');
})().catch(error => { console.error(error); process.exitCode = 1; });
