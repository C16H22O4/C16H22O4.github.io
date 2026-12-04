// Profile the real static data provider; bytes are JSON sizes before HTTP compression.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'data/manifest.json'), 'utf8'));
const queries = [
  ['default-17-first-page', 'search', {}],
  ['default-17-name', 'search', { q: '孙涛' }],
  ['initials-fcy', 'search', { q: 'fcy' }],
  ['initials-jx', 'search', { q: 'jx' }],
  ['initials-jm', 'search', { q: 'jm' }],
  ['initials-li', 'search', { q: 'li' }],
  ['initials-zh', 'search', { q: 'zh' }],
  ['initials-jx-recent', 'search', { q: 'jx', editions: '15,16,17' }],
  ['initials-jm-java', 'search', { q: 'jm', language: 'Java' }],
  ['full-pinyin', 'search', { q: 'fangchengye' }],
  ['name-recent', 'search', { q: 'fcy', editions: '15,16,17' }],
  ['name-all-editions', 'search', { q: 'fcy', editions: 'all' }],
  ['name-group', 'search', { q: 'fcy', group: '大学B组' }],
  ['name-province', 'search', { q: 'fcy', province: '北京' }],
  ['default-17-school', 'search', { school: '南京理工大学' }],
  ['group-multi', 'search', {group:'大学A组,大学B组'}],
  ['recent-shortcut', 'search', {editions:'15,16,17'}],
  ['school-ranking', 'schools', { q: '南京理工大学' }],
  ['competition-first-page', 'competition', { scope: 'national', edition: '17', language: 'C/C++', group: '大学B组' }],
  ['competition-name', 'competition', { scope: 'national', edition: '17', language: 'C/C++', group: '大学B组', q: '张' }],
];

(async () => {
  const results = [];
  for (const [name, method, values] of queries) {
    let bytes = 0, requests = [], decodes = 0;
    const context = vm.createContext({ URLSearchParams, manifest, console,
      async fetchJson(url) {
        const content = fs.readFileSync(path.join(root, url), 'utf8');
        const length = Buffer.byteLength(content);
        bytes += length; requests.push({ url, bytes: length });
        return JSON.parse(content);
      },
    });
    vm.runInContext(`
      const PAGE_SIZE = 50;
      const DEFAULT_PERSON_EDITIONS = [17];
      const PERSON_LANGUAGES = ["C/C++", "Java", "Python"];
      const DEFAULT_PERSON_LANGUAGE = "C/C++";
      const STATIC_LOAD_CONCURRENCY = 8;
      const columns = [['nationalFirst'],['nationalSecond'],['nationalThird'],['provincialFirst'],['provincialSecond'],['provincialThird'],['total']];
      let dataProvider;
      ${source.slice(source.indexOf('function normalizeClientText('), source.indexOf('async function createDataProvider('))}
      ${source.slice(source.indexOf('class StaticDataProviderV2 '), source.indexOf('function setEmpty('))}
      dataProvider = new StaticDataProviderV2(manifest);
      globalThis.provider = dataProvider;
    `, context);
    const provider = context.provider;
    const decode = provider.decodePerson.bind(provider);
    provider.decodePerson = raw => { decodes++; return decode(raw); };
    const params = new URLSearchParams({ limit: '50', offset: '0', ...values });
    const start = performance.now();
    const result = await provider[method](params, 1);
    const elapsed = Math.round(performance.now() - start);
    const initialBytes = bytes, initialRequests = requests.length, initialDecodes = decodes;
    const warmStart = performance.now();
    await provider[method](params, 1);
    const directories = {};
    for (const request of requests) {
      const key = request.url.split('/')[2];
      directories[key] = (directories[key] || 0) + request.bytes;
    }
    const item = { name, total: result.total, cold: { bytes: initialBytes, requests: initialRequests,
      decodes: initialDecodes, localMs: elapsed }, warm: { bytes: bytes - initialBytes,
      requests: requests.length - initialRequests, decodes: decodes - initialDecodes,
      localMs: Math.round(performance.now() - warmStart) }, directories };
    results.push(item);
    console.log(JSON.stringify(item));
  }
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(results, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
