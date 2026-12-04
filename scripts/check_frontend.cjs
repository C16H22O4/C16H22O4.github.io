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
// Reproduce a returning visitor whose browser still holds pre-split summaries.
const legacyVersion = '20261203-query-performance';
const legacySchool = row => [row[0], row[1], Math.min(...[row[2], row[12]].filter(rank => rank !== null)), ...row.slice(3, 12)];
const legacySchools = JSON.parse(fs.readFileSync(path.join(data, 'schools/index.json'), 'utf8')).map(legacySchool);
const legacyHome = JSON.parse(fs.readFileSync(path.join(data, 'home.json'), 'utf8'));
legacyHome.topSchools = legacyHome.topSchools.map(legacySchool);
const browserCache = new Map([
  [`/data/schools/index.json?v=${legacyVersion}`, legacySchools],
  [`/data/home.json?v=${legacyVersion}`, legacyHome],
]);
const fetchRequests = [];
const context = vm.createContext({
  URLSearchParams,
  console,
  manifest,
  async fetch(url, options) {
    assert(url.startsWith('/data/'));
    fetchRequests.push({ url, options });
    const pathname = url.split('?')[0];
    const payload = options.cache === 'force-cache' && browserCache.has(url)
      ? browserCache.get(url)
      : JSON.parse(fs.readFileSync(path.join(data, pathname.slice(6)), 'utf8'));
    browserCache.set(url, payload);
    return { ok: true, status: 200, json: async () => payload };
  },
});
vm.runInContext(`
  const PAGE_SIZE = 50;
  const DEFAULT_PERSON_EDITIONS = [17];
  const RECENT_PERSON_EDITIONS = [15, 16, 17];
  const STATIC_LOAD_CONCURRENCY = 8;
  ${source.match(/^const STATIC_DATA_VERSION = .+;$/m)[0]}
  const columns = [['nationalFirst'], ['nationalSecond'], ['nationalThird'],
    ['provincialFirst'], ['provincialSecond'], ['provincialThird'], ['total']];
  let dataProvider;
  ${source.slice(source.indexOf('function versionedStaticUrl('), helperStart)}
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
  const params = new URLSearchParams({ q: '张永辉', school: '南京理工大学', editions: 'all', limit: '50', offset: '0' });
  const search = await provider.search(params, 1);
  const person = search.items.find(item => item.name === '张永辉' && item.school === '南京理工大学');
  assert(person);
  const detail = await provider.contestant(person.id);
  assert.equal(detail.contestant.school, '南京理工大学');
  assert(detail.records.some(r => r.edition === 4 && r.scope === 'provincial'));
  const pinyin = await provider.search(new URLSearchParams({ q: 'zyh', school: '南京理工大学', editions: 'all' }), 1);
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
  const competitionParams = new URLSearchParams({
    scope: 'national', edition: '15,17,17', language: 'C/C++,Python', group: '大学A组,大学B组',
  });
  const multiCompetition = await provider.competition(competitionParams, 1);
  const competitionIndex = JSON.parse(fs.readFileSync(path.join(data, 'competitions/index.json'), 'utf8'));
  const allowedSubjects = new Set([1, 2, 19, 20]);
  const expectedCompetitions = Object.entries(competitionIndex).filter(([key]) => {
    const [scope, , edition, subject] = key.split('_');
    return scope === 'N' && ['15', '17'].includes(edition) && allowedSubjects.has(Number(subject));
  }).reduce((total, [, count]) => total + count, 0);
  assert.equal(multiCompetition.total, expectedCompetitions);
  assert(multiCompetition.items.every(item => [15, 17].includes(item.edition) &&
    ['C/C++', 'Python'].includes(item.language) && ['大学A组', '大学B组'].includes(item.group)));
  const homePerson = vm.runInContext('homeQueryParams("person", {q:" 张三 & 李四 "})', context);
  assert.equal(homePerson.get('mode'), 'person');
  assert.equal(homePerson.get('q'), '张三 & 李四');
  const homeSchool = vm.runInContext('homeQueryParams("school", {q:"南京理工大学"})', context);
  assert.equal(homeSchool.get('q'), '南京理工大学');
  const homeCompetition = vm.runInContext('homeQueryParams("competition", {scope:"national", edition:[15,17], language:["C/C++","Python"], group:["大学B组"]})', context);
  assert.equal(homeCompetition.get('edition'), '15,17');
  assert.equal(homeCompetition.get('language'), 'C/C++,Python');
  console.log('PASS: home search routes and combined competition editions, languages and groups.');
  // Build expectations independently from raw award records, without using
  // the generated edition/language summaries.
  const dict = JSON.parse(fs.readFileSync(path.join(data, 'dict.json'), 'utf8'));
  const languageBySubject = new Map(dict.subjects.map(row => [row[0], row[1]]));
  const groupBySubject = new Map(dict.subjects.map(row => [row[0], row[2]]));
  const cases = [
    { editions: undefined, language: '', years: new Set([17]) },
    { editions: '17', language: 'C/C++', years: new Set([17]) },
    { editions: '15,17', language: 'Python', years: new Set([15, 17]) },
    { editions: 'all', language: 'Java', years: null },
    { editions: undefined, language: 'C/C++', years: new Set([17]) },
    { editions: undefined, language: 'Java', years: new Set([17]) },
    { editions: undefined, language: 'Python', years: new Set([17]) },
  ];
  for (const language of ['', 'C/C++', 'Java', 'Python']) {
    cases.push({ editions: '15,16,17', language, years: new Set([15,16,17]) });
  }
  for (const selection of [
    { editions: undefined, years: new Set([17]), language: '', groups: ['大学A组'] },
    { editions: undefined, years: new Set([17]), language: 'C/C++', groups: ['大学A组', '大学B组'] },
    { editions: '15,16,17', years: new Set([15,16,17]), language: 'Python', groups: ['大学B组', '研究生组'] },
    { editions: 'all', years: null, language: '', groups: ['本科组', '高职高专组'] },
    { editions: '17', years: new Set([17]), language: '', groups: [] },
    { editions: '17', years: new Set([17]), language: 'Java', groups: ['不存在的组别'] },
  ]) cases.push(selection);
  const expected = cases.map(() => new Map());
  const allMedals = new Map();
  const schoolByPid = new Map();
  for (const filename of fs.readdirSync(path.join(data, 'people'))) {
    for (const row of JSON.parse(fs.readFileSync(path.join(data, 'people', filename), 'utf8'))) {
      schoolByPid.set(row[1], row[4]);
    }
  }
  const schoolRanks = new Map(dict.schools.map(row => [row[0], [null, null]]));
  for (const filename of fs.readdirSync(path.join(data, 'details'))) {
    const entries = JSON.parse(fs.readFileSync(path.join(data, 'details', filename), 'utf8'));
    for (const [pid, records] of entries) {
      const all = [0, 0, 0, 0, 0, 0, 0, 0];
      const values = cases.map(() => [0, 0, 0, 0, 0, 0, 0, 0]);
      for (const record of records) {
        const [edition, scope, , , rank, subject, award] = record;
        const best = schoolRanks.get(schoolByPid.get(pid));
        if (rank > 0 && (best[scope - 1] === null || rank < best[scope - 1])) best[scope - 1] = rank;
        const medal = (scope === 2 ? 0 : 3) + Math.max(award, 1) - 1;
        all[medal]++; all[6]++;
        if (rank === 1) all[7] |= scope === 2 ? 2 : 1;
        cases.forEach((selection, i) => {
          if (selection.years && !selection.years.has(edition)) return;
          if (selection.language && selection.language !== languageBySubject.get(subject)) return;
          if (selection.groups && !selection.groups.includes(groupBySubject.get(subject))) return;
          values[i][medal]++; values[i][6]++;
          if (rank === 1) values[i][7] |= scope === 2 ? 2 : 1;
        });
      }
      allMedals.set(pid, all);
      values.forEach((value, i) => { if (value[6]) expected[i].set(pid, value); });
    }
  }
  const checkSchoolRanks = school => {
    assert.deepEqual([school.provincialBestRank, school.nationalBestRank], schoolRanks.get(school.sid), school.school);
    assert(!Object.hasOwn(school, 'bestRank'));
  };
  const schools = await provider.allSchools();
  assert.equal(schools.length, schoolRanks.size);
  schools.forEach(checkSchoolRanks);
  home.topSchools.forEach(checkSchoolRanks);
  assert(fetchRequests.some(request => request.url.startsWith('/data/home.json?v=')));
  assert(fetchRequests.some(request => request.url.startsWith('/data/schools/index.json?v=')));
  assert(fetchRequests.every(request => !request.url.endsWith(`v=${legacyVersion}`)), 'New frontend must bypass legacy data caches');
  console.log('PASS: real fetchJson bypasses cached legacy school and home data; national ranks remain available.');
  for (let offset = 0; offset < schools.length; offset += 50) {
    const page = await provider.schools(new URLSearchParams({ offset: String(offset) }), 1);
    assert.equal(page.total, schools.length);
    page.items.forEach(checkSchoolRanks);
  }
  const different = schools.find(s => s.provincialBestRank && s.nationalBestRank && s.provincialBestRank !== s.nationalBestRank);
  const provincialOnly = schools.find(s => s.provincialBestRank && s.nationalBestRank === null);
  assert(different && provincialOnly, 'Cover differing ranks and missing national records');
  for (const school of [different, provincialOnly]) {
    const result = await provider.schools(new URLSearchParams({ q: school.school }), 1);
    const match = result.items.find(s => s.sid === school.sid);
    assert(match);
    checkSchoolRanks(match);
    checkSchoolRanks((await provider.schoolDetail(school.school, 1)).school);
  }
  // Exercise the real renderers, including missing records for either stage.
  const element = () => ({ innerHTML: '', textContent: '', classList: { add() {}, remove() {} } });
  for (const key of ['schoolBody', 'schoolTableWrap', 'schoolEmpty', 'schoolDetailName', 'schoolDetailMeta',
    'schoolDetailStats', 'schoolDetailBody', 'schoolDetailTableWrap', 'schoolDetailEmpty']) context[key] = element();
  vm.runInContext(`
    ${source.slice(source.indexOf('function escapeHtml('), source.indexOf('function pageKey('))}
    ${source.slice(source.indexOf('function schoolUrl('), source.indexOf('async function loadMeta('))}
    ${source.slice(source.indexOf('function setEmpty('), source.indexOf('function showOnly('))}
    ${source.slice(source.indexOf('function renderSchools('), source.indexOf('async function showDetail('))}
    ${source.slice(source.indexOf('function renderSchoolDetail('), source.indexOf('function reserveQuerySlot('))}
  `, context);
  for (const [provincial, national] of [[3, 17], [3, null], [null, 17], [null, null]]) {
    const school = { ...different, provincialBestRank: provincial, nationalBestRank: national };
    context.renderSchools([school]);
    assert(context.schoolBody.innerHTML.includes(`<td>${provincial || '—'}</td>\n        <td>${national || '—'}</td>`));
    assert.equal((context.schoolBody.innerHTML.match(/<td>/g) || []).length, 11);
    context.renderSchoolDetail({ school, items: [] });
    assert(context.schoolDetailMeta.textContent.endsWith(`省赛最高 ${provincial || '—'} · 国赛最高 ${national || '—'}`));
  }
  for (const filename of ['index.html', '404.html']) {
    const html = fs.readFileSync(path.join(root, filename), 'utf8');
    assert(html.includes('<th>省赛最高</th>'));
    assert(html.includes('<th>国赛最高</th>'));
    assert(!html.includes('最高排名'));
  }
  console.log(`PASS: provincial/national best ranks for all ${schools.length} schools, home summaries, search, pagination, detail and missing-rank rendering.`);
  const sortExpected = values => [...values].sort((a, b) => {
    for (let i = 0; i <= 6; i++) if (a[1][i] !== b[1][i]) return b[1][i] - a[1][i];
    return a[0] - b[0];
  });
  for (let i = 0; i < cases.length; i++) {
    const selection = cases[i];
    const params = new URLSearchParams({ language: selection.language });
    if (selection.editions !== undefined) params.set('editions', selection.editions);
    if (selection.groups) params.set('group', selection.groups.join(','));
    const scope = await provider.personScope(selection.years ? [...selection.years] : null, selection.language, selection.groups || null);
    assert.equal(scope.summaries.size, expected[i].size);
    for (const [row, summary] of scope.summaries) {
      assert.deepEqual(Array.from(summary.slice(1)), expected[i].get(row));
    }
    const first = await provider.search(params, 1);
    const sorted = sortExpected(expected[i]);
    assert.equal(first.total, sorted.length);
    assert.deepEqual(Array.from(first.items, p => p.pid), sorted.slice(0, 50).map(([pid]) => pid));
    params.set('offset', '50');
    const second = await provider.search(params, 2);
    assert.deepEqual(Array.from(second.items, p => p.pid), sorted.slice(50, 100).map(([pid]) => pid));
    const sample = first.items[0];
    if (!sample) continue;
    const combined = new URLSearchParams(params);
    combined.set('offset', '0'); combined.set('q', sample.name); combined.set('school', sample.school);
    assert((await provider.search(combined, 1)).items.some(p => p.id === sample.id));
    console.log(selection.editions || 'default 17', selection.language || 'all languages', selection.groups || 'all groups', first.total, 'people; all award counts and pagination passed');
  }
  const aggregate = await provider.personScope(null, '');
  assert.equal(aggregate.summaries.size, allMedals.size);
  for (const [row, summary] of aggregate.summaries) {
    assert.deepEqual(Array.from(summary.slice(1)), allMedals.get(row));
  }
  const filtersIndex = JSON.parse(fs.readFileSync(path.join(data, 'person_filters/index.json'), 'utf8'));
  for (const recentIndex of [filtersIndex.latest, filtersIndex.recent]) {
    const presetCase = language => cases.findIndex(c => !c.groups && c.language === language && c.years && [...c.years].join(',') === recentIndex.editions.join(','));
    const rawPeople = new Map();
    for (const name of fs.readdirSync(path.join(data, 'people'))) {
      for (const row of JSON.parse(fs.readFileSync(path.join(data, 'people', name), 'utf8'))) rawPeople.set(row[0], row);
    }
    for (const [language, preset] of Object.entries(recentIndex.presets)) {
      const caseIndex = presetCase(language);
      const sorted = sortExpected(expected[caseIndex]);
      const cards = [];
      for (let shard = 0; shard < Math.ceil(preset.total / preset.shardSize); shard++) {
        cards.push(...JSON.parse(fs.readFileSync(path.join(data, 'person_filters/presets', preset.directory, `${shard}.json`), 'utf8')));
      }
      assert.equal(cards.length, sorted.length);
      cards.forEach((card, i) => {
        assert.deepEqual(card.slice(0, 5), rawPeople.get(card[0]).slice(0, 5));
        assert.equal(card[0], sorted[i][0]);
        assert.deepEqual(card.slice(5), sorted[i][1]);
      });
      // Exercise a query spanning a preset-file boundary and the last page.
      for (const offset of [preset.shardSize - 25, Math.max(0, preset.total - 25)]) {
        const page = await provider.search(new URLSearchParams({ editions: recentIndex.editions.join(','), language, offset: String(offset) }), 1);
        assert.deepEqual(Array.from(page.items, p => p.rowNo), sorted.slice(offset, offset + 50).map(([row]) => row));
      }
    }
    for (const sid of recentIndex.schools) {
      const cards = JSON.parse(fs.readFileSync(path.join(data, 'person_filters', recentIndex.schoolDirectory, `${sid}.json`), 'utf8'));
      for (const card of cards) {
        assert.equal(card[4], sid);
        assert.deepEqual(card.slice(0, 5), rawPeople.get(card[0]).slice(0, 5));
        assert.deepEqual(card.slice(5, 13), expected[presetCase('')].get(card[0]));
        recentIndex.languages.forEach((language, i) => {
          const caseIndex = presetCase(language);
          const counts = expected[caseIndex].get(card[0]);
          assert.deepEqual(card[13 + i], counts ? [...counts.slice(0, 6), counts[7]] : [0,0,0,0,0,0,0]);
        });
      }
    }
    for (const language of ['', ...recentIndex.languages]) {
      const caseIndex = presetCase(language);
      const allowedSchoolIds = new Set(dict.schools.filter(row => row[1].includes('南京理工大学')).map(row => row[0]));
      const sorted = sortExpected(expected[caseIndex]).filter(([row]) => allowedSchoolIds.has(rawPeople.get(row)[4]));
      const page = await provider.search(new URLSearchParams({ editions: recentIndex.editions.join(','), school: '南京理工大学', language }), 1);
      assert.equal(page.total, sorted.length);
      assert.deepEqual(Array.from(page.items, p => p.rowNo), sorted.slice(0, 50).map(([row]) => row));
      const byName = await provider.search(new URLSearchParams({ editions: recentIndex.editions.join(','), q: '蒋润浩', language }), 1);
      for (const person of byName.items) {
        assert.deepEqual([person.nationalFirst, person.nationalSecond, person.nationalThird, person.provincialFirst,
          person.provincialSecond, person.provincialThird, person.total], expected[caseIndex].get(person.pid).slice(0,7));
      }
    }
    console.log('PASS: every precomputed page and school summary matches raw award history; boundary pagination and language filters agree.');
  }
  const noYears = await provider.search(new URLSearchParams({ editions: '' }), 1);
  assert.equal(noYears.total, 0);
  const noResult = await provider.search(new URLSearchParams({ editions: '1', language: 'Python' }), 1);
  assert.equal(noResult.total, 0);
  const defaultPage = await provider.search(new URLSearchParams(), 1);
  const provinceRow = defaultPage.items[0].rowNo;
  const provinceEntry = dict.provinces.find(([id]) => {
    let row = 0;
    return JSON.parse(fs.readFileSync(path.join(data, 'province_rows', `${id}.json`), 'utf8'))
      .some(delta => (row += delta) === provinceRow);
  });
  if (provinceEntry) {
    const provinceResult = await provider.search(new URLSearchParams({ province: provinceEntry[1] }), 1);
    assert(provinceResult.items.some(p => p.rowNo === provinceRow));
    for (const person of provinceResult.items) assert(expected[0].has(person.pid));
  }
  // URL defaults, explicit all-years and multi-select values must round-trip
  // through the real UI serialization and hydration helpers.
  const controls = {
    qInput: { value: ' 张永辉 ' }, schoolInput: { value: ' 南京理工大学 ' },
    personProvinceValue: { value: '江苏' }, personLanguageSelect: { value: 'Python' },
    scopeSelect: {}, editionSelect: {}, languageSelect: {}, groupSelect: {},
    competitionSchool: {}, competitionKeyword: {}, schoolRankInput: {},
  };
  Object.assign(context, controls);
  context.testOptions = { editions: Array.from({ length: 17 }, (_, i) => ({ value: i + 1 })), languages: ['C/C++', 'Java', 'Python'], groups: ['大学A组','大学B组'] };
  vm.runInContext(`
    let personEditions = [...DEFAULT_PERSON_EDITIONS];
    let personGroups = null;
    const competitionOptions = testOptions;
    const state = {personPage: 3};
    ${source.slice(source.indexOf('function pageKey('), source.indexOf('function totalFromPager('))}
    ${source.slice(source.indexOf('function parsePage('), source.indexOf('function hasSearchInputKey('))}
    ${source.slice(source.indexOf('function availablePersonEditions('), source.indexOf('function syncPersonEditionButton('))}
    ${source.slice(source.indexOf('function personSearchParams('), source.indexOf('async function runSearch('))}
    globalThis.serialized = personSearchParams();
    globalThis.readEditions = parsePersonEditions;
    globalThis.routeState = state;
    globalThis.setEditions = value => { personEditions = value; };
    globalThis.setGroups = value => { personGroups = value; };
  `, context);
  assert.equal(context.serialized.get('editions'), '17');
  assert.equal(context.serialized.get('language'), 'Python');
  assert.equal(context.serialized.get('page'), '3');
  assert.equal(context.serialized.get('q'), '张永辉');
  assert.equal(context.readEditions(new URLSearchParams('editions=all')), null);
  assert.deepEqual(Array.from(context.readEditions(new URLSearchParams())), [17]);
  assert.deepEqual(Array.from(context.readEditions(new URLSearchParams('editions=17,15,17,invalid'))), [15, 17]);
  context.window = { location: { pathname: '/', search: '?mode=person&editions=1,3&language=Java&page=2' } };
  context.history = { state: {} };
  context.selectPersonProvince = value => { controls.personProvinceValue.value = value; };
  context.syncPersonEditionButton = () => {};
  context.renderPersonGroupOptions = () => {};
  context.syncProvinceControl = () => {};
  context.syncSubjectControls = () => {};
  // Select DOM behavior is verified in the live browser; this harness checks
  // route parsing and values independently of a rendering engine.
  context.setCompetitionSelection = (select, value) => { select.value = value || ''; };
  context.navigate = mode => { context.hydratedMode = mode; };
  vm.runInContext(`
    let detailReturnTarget;
    ${source.slice(source.indexOf('function hydrateFromUrl('), source.indexOf('homePersonForm.addEventListener('))}
    hydrateFromUrl();
    globalThis.restored = personSearchParams();
  `, context);
  assert.equal(context.hydratedMode, 'person');
  assert.equal(context.restored.get('editions'), '1,3');
  assert.equal(context.restored.get('language'), 'Java');
  assert.equal(context.restored.get('page'), '2');
  context.window.location.search = '?mode=person';
  vm.runInContext('hydrateFromUrl(); globalThis.restoredDefault = personSearchParams();', context);
  assert.equal(context.restoredDefault.get('editions'), '17');
  assert.equal(context.restoredDefault.has('language'), false);
  context.setGroups(['大学A组', '大学B组']);
  const groupParams = vm.runInContext('personSearchParams()', context);
  assert.equal(groupParams.get('group'), '大学A组,大学B组');
  context.window.location.search = '?mode=person&editions=15,16,17&group=' + encodeURIComponent('大学A组,大学B组');
  vm.runInContext('hydrateFromUrl(); globalThis.groupRestored = personSearchParams();', context);
  assert.equal(context.groupRestored.get('group'), '大学A组,大学B组');
  assert.equal(context.groupRestored.get('editions'), '15,16,17');
  context.window.location.search = '?mode=competition&scope=national';
  vm.runInContext('hydrateFromUrl()', context);
  assert.equal(controls.editionSelect.value, '17');
  const defaultCompetition = await provider.competition(new URLSearchParams({scope:'national'}), 1);
  assert(defaultCompetition.items.every(item => item.edition === 17));
  console.log('PASS: URL defaults, multi-select restoration, language, province and pagination state.');
  // Filtered search must not overwrite lifetime data in the shared person cache.
  assert.equal((await provider.contestant(person.id)).contestant.total, detail.contestant.total);
  console.log('PASS: home, Chinese search, pinyin, person detail, provincial and national lists.');
})().catch(error => { console.error(error); process.exitCode = 1; });
