const state = {
  mode: "home",
  q: "",
  school: "",
  personPage: 1,
  competitionPage: 1,
  schoolPage: 1,
  schoolDetailPage: 1,
  currentSchool: "",
  currentPersonId: "",
};

const PAGE_SIZE = 50;
const DEFAULT_PERSON_EDITIONS = [17];
const RECENT_PERSON_EDITIONS = [15, 16, 17];
const PERSON_LANGUAGES = ["C/C++", "Java", "Python"];
const DEFAULT_PERSON_LANGUAGE = "C/C++";
const QUERY_RATE_WINDOW_MS = 1000;
const QUERY_RATE_MAX_REQUESTS = 10;
// Bump when published data or its schema changes so returning visitors reload it.
const STATIC_DATA_VERSION = "20261204-person-rank-order";
const STATIC_LOAD_CONCURRENCY = 8;
const THEME_STORAGE_KEY = "lanqiao-theme";
const DEFAULT_THEME = "light";

const columns = [
  ["nationalFirst", "国一"],
  ["nationalSecond", "国二"],
  ["nationalThird", "国三"],
  ["provincialFirst", "省一"],
  ["provincialSecond", "省二"],
  ["provincialThird", "省三"],
  ["total", "总计"],
];

const CHAMPION_BADGE_CONFIG = {
  provincial: {
    className: "champion-blue",
    tooltip: "曾获省赛第一名",
    image: "",
  },
  national: {
    className: "champion-gold",
    tooltip: "曾获国赛第一名",
    image: "",
  },
};

const views = {
  home: document.querySelector("#home-view"),
  search: document.querySelector("#search-view"),
  school: document.querySelector("#school-view"),
  detail: document.querySelector("#detail-view"),
  schoolDetail: document.querySelector("#school-detail-view"),
};

const startupLoading = document.querySelector("#startup-loading");
const form = document.querySelector("#search-form");
const schoolForm = document.querySelector("#school-form");
const navLinks = document.querySelectorAll(".nav-link[data-mode]");
const jumpButtons = document.querySelectorAll("[data-jump]");
const personControls = document.querySelector("#person-controls");
const competitionControls = document.querySelector("#competition-controls");
const qInput = document.querySelector("#q-input");
const schoolInput = document.querySelector("#school-input");
const personProvinceSearch = document.querySelector("#person-province-search");
const personProvinceValue = document.querySelector("#person-province-value");
const personProvinceMenu = document.querySelector("#person-province-menu");
const personEditionButton = document.querySelector("#person-edition-button");
const personEditionMenu = document.querySelector("#person-edition-menu");
const personEditionOptions = document.querySelector("#person-edition-options");
const personLanguageSelect = document.querySelector("#person-language-select");
const globalLanguageSelect = document.querySelector("#global-language-select");
let selectedLanguage = DEFAULT_PERSON_LANGUAGE;
const personGroupButton = document.querySelector("#person-group-button");
const personGroupMenu = document.querySelector("#person-group-menu");
const personGroupOptions = document.querySelector("#person-group-options");
const personFilterHelp = document.querySelector("#person-filter-help");
const resultsBody = document.querySelector("#results-body");
const emptyState = document.querySelector("#empty-state");
const personTableWrap = document.querySelector("#person-table-wrap");
const competitionTableWrap = document.querySelector("#competition-table-wrap");
const competitionBody = document.querySelector("#competition-body");
const competitionEmpty = document.querySelector("#competition-empty");
const scopeSelect = document.querySelector("#scope-select");
const provinceCombo = document.querySelector("#province-combo");
const provinceSearch = document.querySelector("#province-search");
const provinceValue = document.querySelector("#province-value");
const provinceMenu = document.querySelector("#province-menu");
const editionSelect = document.querySelector("#edition-select");
const languageSelect = document.querySelector("#language-select");
const groupSelect = document.querySelector("#group-select");
const competitionSchool = document.querySelector("#competition-school");
const competitionKeyword = document.querySelector("#competition-keyword");
const schoolRankInput = document.querySelector("#school-rank-input");
const schoolTableWrap = document.querySelector("#school-table-wrap");
const schoolBody = document.querySelector("#school-body");
const schoolEmpty = document.querySelector("#school-empty");
const schoolDetailTableWrap = document.querySelector("#school-detail-table-wrap");
const schoolDetailBody = document.querySelector("#school-detail-body");
const schoolDetailEmpty = document.querySelector("#school-detail-empty");
const schoolDetailName = document.querySelector("#school-detail-name");
const schoolDetailMeta = document.querySelector("#school-detail-meta");
const schoolDetailStats = document.querySelector("#school-detail-stats");
const homePersonForm = document.querySelector("#home-person-form");
const homeSchoolForm = document.querySelector("#home-school-form");
const homeCompetitionForm = document.querySelector("#home-competition-form");
const homeScope = document.querySelector("#home-scope");
const homeProvince = document.querySelector("#home-province");
const homeCompetitionPicker = document.querySelector("#home-competition-picker");
const backButton = document.querySelector("#back-button");
const schoolBackButton = document.querySelector("#school-back-button");
const homeLink = document.querySelector("[data-home]");
const themeToggle = document.querySelector("#theme-toggle");
const pagers = {
  person: {
    bar: document.querySelector("#person-pagination"),
    summary: document.querySelector("#person-page-summary"),
    input: document.querySelector("#person-page-input"),
    total: document.querySelector("#person-page-total"),
    prev: document.querySelector("#person-prev-page"),
    next: document.querySelector("#person-next-page"),
    goto: document.querySelector("#person-goto-page"),
  },
  competition: {
    bar: document.querySelector("#competition-pagination"),
    summary: document.querySelector("#competition-page-summary"),
    input: document.querySelector("#competition-page-input"),
    total: document.querySelector("#competition-page-total"),
    prev: document.querySelector("#competition-prev-page"),
    next: document.querySelector("#competition-next-page"),
    goto: document.querySelector("#competition-goto-page"),
  },
  school: {
    bar: document.querySelector("#school-pagination"),
    summary: document.querySelector("#school-page-summary"),
    input: document.querySelector("#school-page-input"),
    total: document.querySelector("#school-page-total"),
    prev: document.querySelector("#school-prev-page"),
    next: document.querySelector("#school-next-page"),
    goto: document.querySelector("#school-goto-page"),
  },
  schoolDetail: {
    bar: document.querySelector("#school-detail-pagination"),
    summary: document.querySelector("#school-detail-page-summary"),
    input: document.querySelector("#school-detail-page-input"),
    total: document.querySelector("#school-detail-page-total"),
    prev: document.querySelector("#school-detail-prev-page"),
    next: document.querySelector("#school-detail-next-page"),
    goto: document.querySelector("#school-detail-goto-page"),
  },
};
let recentQueryTimes = [];
let provinceOptions = [];
let competitionOptions = { languages: [], groups: [], subjectsByEdition: {} };
let dataProvider = null;
let personEditions = [...DEFAULT_PERSON_EDITIONS];
let personGroups = null;
let provinceMenuFrame = 0;
let detailReturnTarget = null;
let detailRequestVersion = 0;
const lastSearchInputKeys = { person: "", competition: "", school: "" };
const activeSearchRequestKeys = { person: "", competition: "", school: "" };
const lastCompletedSearchRequestKeys = { person: "", competition: "", school: "" };

function normalizeTheme(value) {
  return value === "dark" || value === "light" ? value : DEFAULT_THEME;
}

function setTheme(theme, persist = false) {
  const nextTheme = normalizeTheme(theme);
  document.documentElement.dataset.theme = nextTheme;
  if (themeToggle) {
    const nextLabel = nextTheme === "dark" ? "浅色" : "深色";
    themeToggle.textContent = nextLabel;
    themeToggle.setAttribute("aria-label", `切换到${nextLabel}主题`);
  }
  if (persist) {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Theme persistence is optional; keep the visible theme if storage is unavailable.
    }
  }
}

function initTheme() {
  let storedTheme = "";
  try {
    storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    storedTheme = "";
  }
  setTheme(storedTheme, false);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatInt(value) {
  return Number(value || 0).toLocaleString("zh-CN");
}

function pageKey(mode) {
  return `${mode}Page`;
}

function pageCount(total) {
  return Math.max(1, Math.ceil(Number(total || 0) / PAGE_SIZE));
}

function currentPage(mode) {
  return Math.max(1, Number(state[pageKey(mode)] || 1));
}

function setCurrentPage(mode, page) {
  state[pageKey(mode)] = Math.max(1, Number(page) || 1);
}

function totalFromPager(mode) {
  const summary = pagers[mode]?.summary?.textContent || "";
  const match = summary.match(/共\s*([\d,，]+)\s*条/);
  return match ? Number(match[1].replace(/[，,]/g, "")) : 0;
}

function restoreCachedPagination(mode) {
  const total = totalFromPager(mode);
  if (total > 0) {
    updatePagination(mode, total);
  }
}

function resetPage(mode) {
  if (["person", "competition", "school", "schoolDetail"].includes(mode)) {
    setCurrentPage(mode, 1);
  }
}

function parsePage(value) {
  const page = Number.parseInt(value || "1", 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

function addPageToUrl(params, page) {
  if (page > 1) {
    params.set("page", String(page));
  }
}

function apiParams(params, page) {
  const next = new URLSearchParams(params);
  next.set("limit", String(PAGE_SIZE));
  next.set("offset", String((page - 1) * PAGE_SIZE));
  return next;
}

function hasSearchInputKey(mode) {
  return Object.prototype.hasOwnProperty.call(lastSearchInputKeys, mode);
}

function currentSearchInputKey(mode) {
  if (mode === "person") {
    return `${qInput.value.trim()}\u0000${schoolInput.value.trim()}\u0000${personProvinceValue.value}\u0000${personEditions.join(",")}\u0000${personLanguageSelect.value}`;
  }
  if (mode === "competition") {
    return `${competitionSchool.value.trim()}\u0000${competitionKeyword.value.trim()}`;
  }
  if (mode === "school") {
    return schoolRankInput.value.trim();
  }
  return "";
}

function syncSearchInputKey(mode) {
  if (hasSearchInputKey(mode)) {
    lastSearchInputKeys[mode] = currentSearchInputKey(mode);
  }
}

function searchRequestKey(mode, params, page) {
  const keyParams = new URLSearchParams(params);
  keyParams.delete("mode");
  keyParams.set("page", String(page));
  return `${mode}:${keyParams.toString()}`;
}

function pushSearchUrl(mode, params, push) {
  if (push) {
    history.pushState({ view: "main", mode }, "", `/?${params.toString()}`);
  }
}

function currentRouteTarget() {
  const currentUrl = `${window.location.pathname}${window.location.search}`;
  if (!views.schoolDetail.hidden && state.currentSchool) {
    return {
      view: "schoolDetail",
      school: state.currentSchool,
      page: currentPage("schoolDetail"),
      url: currentUrl,
    };
  }
  if (!views.detail.hidden) return null;
  return {
    view: "main",
    mode: state.mode || "home",
    url: currentUrl || urlForMode(state.mode || "home"),
  };
}

function historyStateForTarget(target) {
  if (!target) return {};
  if (target.view === "schoolDetail") {
    return { view: "schoolDetail", school: target.school };
  }
  return { view: "main", mode: target.mode || "home" };
}

function restoreRouteTarget(target) {
  if (!target) {
    navigate(state.mode === "home" ? "person" : state.mode);
    return;
  }
  history.replaceState(historyStateForTarget(target), "", target.url || urlForMode(target.mode || "home"));
  hydrateFromUrl();
}

function returnFromDetail() {
  const target = history.state?.returnTo || detailReturnTarget;
  if (target && history.length > 1) {
    history.back();
    return;
  }
  restoreRouteTarget(target);
}

function isRepeatedSearchRequest(mode, key) {
  return activeSearchRequestKeys[mode] === key || lastCompletedSearchRequestKeys[mode] === key;
}

function markSearchRequestStarted(mode, key) {
  activeSearchRequestKeys[mode] = key;
}

function markSearchRequestFinished(mode, key, completed) {
  if (activeSearchRequestKeys[mode] === key) {
    activeSearchRequestKeys[mode] = "";
  }
  if (completed) {
    lastCompletedSearchRequestKeys[mode] = key;
  }
}

function hidePagination(mode) {
  pagers[mode].bar.hidden = true;
}

function hideOtherSearchPagination(mode) {
  if (mode !== "person") hidePagination("person");
  if (mode !== "competition") hidePagination("competition");
  if (mode !== "school") hidePagination("school");
  if (mode !== "schoolDetail") hidePagination("schoolDetail");
}

function updatePagination(mode, total) {
  const pager = pagers[mode];
  const page = currentPage(mode);
  const pages = pageCount(total);
  if (!Number(total || 0)) {
    hidePagination(mode);
    return;
  }
  pager.bar.hidden = false;
  pager.summary.textContent = `共 ${formatInt(total)} 条 · 每页 ${PAGE_SIZE} 条`;
  pager.input.value = String(page);
  pager.input.max = String(pages);
  pager.total.textContent = `/ ${formatInt(pages)} 页`;
  pager.prev.disabled = page <= 1;
  pager.next.disabled = page >= pages;
}

function ensurePageInRange(mode, total, rerun) {
  const pages = pageCount(total);
  if (Number(total || 0) > 0 && currentPage(mode) > pages) {
    setCurrentPage(mode, pages);
    rerun(false);
    return false;
  }
  return true;
}

function gotoPage(mode, rawPage) {
  const pager = pagers[mode];
  const max = Number(pager.input.max || 1);
  const page = Math.min(Math.max(1, parsePage(rawPage)), max);
  if (page === currentPage(mode)) {
    pager.input.value = String(page);
    return;
  }
  setCurrentPage(mode, page);
  if (mode === "schoolDetail") {
    showSchoolDetail(state.currentSchool, true);
  } else if (mode === "competition") {
    runCompetitionSearch();
  } else if (mode === "school") {
    runSchoolSearch();
  } else {
    runSearch();
  }
}

function bindPager(mode) {
  const pager = pagers[mode];
  pager.prev.addEventListener("click", () => gotoPage(mode, currentPage(mode) - 1));
  pager.next.addEventListener("click", () => gotoPage(mode, currentPage(mode) + 1));
  pager.goto.addEventListener("click", () => gotoPage(mode, pager.input.value));
  pager.input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      gotoPage(mode, pager.input.value);
    }
  });
}

function championBadges(item) {
  const badges = [];
  if (item.hasNationalChampion) {
    badges.push(championBadge(CHAMPION_BADGE_CONFIG.national));
  }
  if (item.hasProvincialChampion) {
    badges.push(championBadge(CHAMPION_BADGE_CONFIG.provincial));
  }
  return badges.join("");
}

function championBadge(config) {
  const image = config.image
    ? `<img class="champion-badge-image" src="${escapeHtml(config.image)}" alt="">`
    : "✓";
  return `<span class="champion-badge ${escapeHtml(config.className)}" title="${escapeHtml(config.tooltip)}" data-tooltip="${escapeHtml(config.tooltip)}">${image}</span>`;
}

function nameWithBadges(item) {
  return `<span class="name-with-badges">${championBadges(item)}<span>${escapeHtml(item.name)}</span></span>`;
}

function textTokens(value) {
  return String(value || "")
    .trim()
    .toLocaleLowerCase("zh-CN")
    .replace(/\s+/g, "");
}

function provinceScore(option, query) {
  const q = textTokens(query);
  if (!q) return 100;
  const norm = option.norm || textTokens(option.label);
  const pinyin = option.pinyin || "";
  const initials = option.initials || "";
  if (q === norm) return 100;
  if (norm.startsWith(q)) return 94;
  if (norm.includes(q)) return 88;
  if (initials.startsWith(q)) return 92;
  if (initials.includes(q)) return 82;
  if (pinyin.startsWith(q)) return 90;
  if (pinyin.includes(q)) return 78;
  return fuzzySubsequenceScore(q, [norm, pinyin, initials]);
}

function fuzzySubsequenceScore(query, values) {
  for (const value of values) {
    let qi = 0;
    for (const char of value) {
      if (char === query[qi]) qi += 1;
      if (qi === query.length) return 62;
    }
  }
  return 0;
}

function versionedStaticUrl(url) {
  if (!String(url).startsWith("/data/")) return url;
  const separator = String(url).includes("?") ? "&" : "?";
  // Only the manifest changed; retain cached copies of existing data shards.
  const version = url === "/data/manifest.json" ? `${STATIC_DATA_VERSION}-search-cards-v2` : STATIC_DATA_VERSION;
  return `${url}${separator}v=${encodeURIComponent(version)}`;
}

async function fetchJson(url) {
  const response = await fetch(versionedStaticUrl(url), {
    cache: String(url).startsWith("/data/") ? "force-cache" : "default",
  });
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

async function getJson(url) {
  return fetchJson(url);
}

function normalizeClientText(value) {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase("zh-CN")
    .replace(/\s+/g, "");
}

function parsePersonEditions(params) {
  if (!params.has("editions")) return [...DEFAULT_PERSON_EDITIONS];
  if (params.get("editions") === "all") return null;
  return [...new Set((params.get("editions") || "").split(",")
    .filter((value) => /^\d+$/.test(value))
    .map(Number).filter((value) => value > 0))].sort((a, b) => a - b);
}

function parsePersonGroups(params) {
  return !params.has("group") || params.get("group") === "all" ? null : filterValues(params.get("group")).sort();
}

function personLanguage(value) {
  return PERSON_LANGUAGES.includes(value) ? value : DEFAULT_PERSON_LANGUAGE;
}

function personGroupOrder(group) {
  if (["大学A组", "本科A组"].includes(group)) return 0;
  if (["大学B组", "本科B组"].includes(group)) return 1;
  if (["大学C组", "高职组", "高职高专组"].includes(group)) return 2;
  if (group === "研究生组") return 3;
  return 4;
}

function filterValues(value) {
  return [...new Set(String(value || "").split(",").map((item) => item.trim()).filter(Boolean))];
}

function homeQueryParams(mode, values = {}) {
  const params = new URLSearchParams({ mode });
  for (const [key, value] of Object.entries(values)) {
    const text = Array.isArray(value) ? value.join(",") : String(value ?? "").trim();
    if (text) params.set(key, text);
  }
  if (["person", "competition", "school"].includes(mode)) params.set("language", personLanguage(params.get("language") || selectedLanguage));
  return params;
}

function compareMedalDesc(a, b) {
  for (const [key] of columns) {
    if (key === "total") continue;
    const diff = Number(b[key] || 0) - Number(a[key] || 0);
    if (diff) return diff;
  }
  return Number(b.total || 0) - Number(a.total || 0);
}

function paginateItems(items, limit, offset) {
  const start = Number(offset || 0);
  const end = start + Number(limit || PAGE_SIZE);
  return items.slice(start, end);
}

function detailShardForPid(pid) {
  return Math.max(0, Math.floor((Number(pid) - 1) / dataProvider.manifest.detailShardSize));
}

function peopleShardForRow(rowNo) {
  return Math.max(0, Math.floor((Number(rowNo) - 1) / dataProvider.manifest.personShardSize));
}

function tokenShard(token, shardCount = dataProvider.manifest.tokenShards) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % shardCount;
}

async function mapWithConcurrency(items, limit, mapper) {
  const values = [...items];
  const results = new Array(values.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (cursor < values.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(values[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

async function createDataProvider() {
  const manifest = await fetchJson("/data/manifest.json");
  return new StaticDataProviderV2(manifest);
}

class ApiDataProvider {
  async meta() {
    return fetchJson("/api/meta");
  }

  async home() {
    return fetchJson("/api/home");
  }

  async competitionOptions() {
    return fetchJson("/api/competition-options");
  }

  async search(params, page) {
    return fetchJson(`/api/search?${apiParams(params, page).toString()}`);
  }

  async competition(params, page) {
    return fetchJson(`/api/competition?${apiParams(params, page).toString()}`);
  }

  async schools(params, page) {
    return fetchJson(`/api/schools?${apiParams(params, page).toString()}`);
  }

  async contestant(id) {
    return fetchJson(`/api/contestants/${encodeURIComponent(id)}`);
  }

  async schoolDetail(school, page) {
    const params = apiParams(new URLSearchParams(), page);
    return fetchJson(`/api/schools/${encodeURIComponent(school)}?${params.toString()}`);
  }
}

class StaticDataProvider {
  constructor(manifest) {
    this.manifest = manifest;
    this.cache = new Map([["/data/manifest.json", manifest]]);
    this.personById = new Map();
    this.personByPid = new Map();
    this.schoolByName = new Map();
  }

  async load(path) {
    if (!this.cache.has(path)) {
      this.cache.set(path, fetchJson(path));
    }
    return this.cache.get(path);
  }

  async meta() {
    return this.load("/data/meta.json");
  }

  async home() {
    return this.load("/data/home.json");
  }

  async competitionOptions() {
    return this.load("/data/options.json");
  }

  async loadPeopleShard(shard) {
    const items = await this.load(`/data/people/${shard}.json`);
    for (const item of items) {
      this.personById.set(item.id, item);
      this.personByPid.set(item.pid, item);
    }
    return items;
  }

  async loadPersonByPid(pid) {
    if (this.personByPid.has(pid)) return this.personByPid.get(pid);
    const rowNo = Number(pid);
    const shard = peopleShardForRow(rowNo);
    await this.loadPeopleShard(shard);
    return this.personByPid.get(pid);
  }

  async loadDetailShard(pid) {
    return this.load(`/data/details/${detailShardForPid(pid)}.json`);
  }

  async allSchools() {
    const schools = await this.load("/data/schools/index.json");
    for (const school of schools) {
      this.schoolByName.set(school.school, school);
    }
    return schools;
  }

  async tokenIds(kind, token) {
    const key = `${kind}:${token}`;
    const shard = tokenShard(key).toString(16).padStart(2, "0");
    const payload = await this.load(`/data/search/${shard}.json`);
    return payload[key] || [];
  }

  async candidateIds(query) {
    const q = normalizeClientText(query);
    if (!q) return [];
    if (/^[0-9a-z]{1,24}$/.test(q)) {
      const ids = new Set();
      for (const token of [q]) {
        for (const id of await this.tokenIds("p", token)) ids.add(id);
      }
      return [...ids];
    }
    const chars = [...new Set([...q].filter(Boolean))];
    let current = null;
    for (const char of chars) {
      const ids = new Set(await this.tokenIds("c", char));
      current = current === null ? ids : new Set([...current].filter((id) => ids.has(id)));
      if (!current.size) break;
    }
    return [...(current || [])];
  }

  async search(params, page) {
    const limit = Number(params.get("limit") || PAGE_SIZE);
    const offset = Number(params.get("offset") || 0);
    const q = normalizeClientText(params.get("q"));
    const school = normalizeClientText(params.get("school"));
    const asciiQuery = /^[0-9a-z]{1,24}$/.test(q);
    if (!q && !school) {
      const startShard = peopleShardForRow(offset + 1);
      const endShard = peopleShardForRow(offset + limit);
      const items = [];
      for (let shard = startShard; shard <= endShard; shard += 1) {
        items.push(...await this.loadPeopleShard(shard));
      }
      return {
        total: this.manifest.meta.contestantCount,
        items: items.slice(offset - startShard * this.manifest.personShardSize, offset - startShard * this.manifest.personShardSize + limit),
        limit,
        offset,
      };
    }
    const ids = q ? await this.candidateIds(q) : Array.from({ length: this.manifest.meta.contestantCount }, (_, index) => index + 1);
    const items = [];
    for (const pid of ids) {
      const item = await this.loadPersonByPid(pid);
      if (!item) continue;
      if (school && !normalizeClientText(item.school).includes(school)) continue;
      if (q && !asciiQuery && !normalizeClientText(item.name).includes(q)) continue;
      items.push(item);
    }
    items.sort((a, b) => Number(a.pid) - Number(b.pid));
    return { total: items.length, items: paginateItems(items, limit, offset), limit, offset };
  }

  async competition(params, page) {
    const limit = Number(params.get("limit") || PAGE_SIZE);
    const offset = Number(params.get("offset") || 0);
    const scope = params.get("scope") || "";
    const edition = params.has("edition") ? params.get("edition") : String(DEFAULT_PERSON_EDITIONS[0]);
    const language = params.get("language") || "";
    const group = params.get("group") || "";
    const province = params.get("province") || "";
    if (!scope) return { error: "competition_scope_required", message: "请选择省赛或国赛后再查询。" };
    if (scope === "provincial" && !province) return { error: "province_required", message: "查询省赛名单时必须选择省份。" };
    const options = await this.competitionOptions();
    const dict = await this.load("/data/dict.json");
    const provinceId = scope === "provincial" ? await this.provinceId(province) : 0;
    const index = await this.load("/data/competitions/index.json");
    const subjects = (dict.subjects || []).filter((subject) => {
      if (language && subject.language !== language) return false;
      if (group && subject.group_name !== group) return false;
      return true;
    });
    const editions = edition && edition !== "all" ? filterValues(edition) : (options.editions || []).map((item) => String(item.value));
    const items = [];
    for (const ed of editions) {
      for (const subject of subjects) {
        const key = `${scope === "provincial" ? "P" : "N"}_${provinceId}_${ed}_${subject.subject_id}`;
        if (!index[key]) continue;
        const payload = await this.load(`/data/competitions/${key}.json`);
        items.push(...(payload.items || []));
      }
    }
    const schoolQ = normalizeClientText(params.get("school"));
    const q = normalizeClientText(params.get("q"));
    let filtered = items;
    if (schoolQ) filtered = filtered.filter((item) => normalizeClientText(item.school).includes(schoolQ));
    if (q) filtered = filtered.filter((item) => normalizeClientText(item.name).includes(q));
    filtered.sort((a, b) =>
      (b.stage === "国赛" ? 1 : 0) - (a.stage === "国赛" ? 1 : 0) ||
      Number(b.edition || 0) - Number(a.edition || 0) ||
      String(a.language || "").localeCompare(String(b.language || ""), "zh-CN") ||
      String(a.group || "").localeCompare(String(b.group || ""), "zh-CN") ||
      Number(a.rank || 0) - Number(b.rank || 0) ||
      String(a.region || "").localeCompare(String(b.region || ""), "zh-CN")
    );
    return { total: filtered.length, items: paginateItems(filtered, limit, offset), limit, offset };
  }

  async provinceId(province) {
    const dict = await this.load("/data/dict.json");
    const found = (dict.provinces || []).find((item) => item.value === province);
    return found ? Number(found.id || 0) : 0;
  }

  async schools(params, page) {
    const limit = Number(params.get("limit") || PAGE_SIZE);
    const offset = Number(params.get("offset") || 0);
    const q = normalizeClientText(params.get("q"));
    let items = await this.allSchools();
    if (q) items = items.filter((item) => normalizeClientText(item.school).includes(q));
    return { total: items.length, items: paginateItems(items, limit, offset), limit, offset };
  }

  async contestant(id) {
    const personIndex = await this.load("/data/person_index.json");
    const pid = personIndex[id];
    if (!pid) throw new Error("not found");
    const detail = await this.load(`/data/details/${detailShardForPid(pid)}.json`);
    if (detail[id]) return detail[id];
    throw new Error("not found");
  }

  async schoolDetail(school, page) {
    const schools = await this.allSchools();
    const summary = schools.find((item) => item.school === school);
    if (!summary) throw new Error("not found");
    const params = apiParams(new URLSearchParams(), page);
    const limit = Number(params.get("limit") || PAGE_SIZE);
    const offset = Number(params.get("offset") || 0);
    const items = await this.load(`/data/schools/${summary.sid}.json`);
    return {
      school: summary,
      total: items.length,
      items: paginateItems(items, limit, offset),
      limit,
      offset,
    };
  }
}

class StaticDataProviderV2 {
  constructor(manifest) {
    this.manifest = manifest;
    this.cache = new Map([["/data/manifest.json", manifest]]);
    this.personById = new Map();
    this.personByPid = new Map();
    this.personByRow = new Map();
    this.lookupById = new Map();
    this.schoolByName = new Map();
    this.schoolById = new Map();
    this.schoolRowsById = new Map();
    this.subjectById = new Map();
    this.provinceById = new Map();
    this.provinceIdByName = new Map();
    this.regionById = new Map();
    this.dictionariesPromise = null;
    this.personScopes = new Map();
    this.peopleShards = new Map();
    this.detailShards = new Map();
    this.scopedSchoolResults = new Map();
    this.nameSearches = new Map();
    this.packedPersonResults = new Map();
  }

  async load(path) {
    if (!this.cache.has(path)) {
      const request = fetchJson(path);
      this.cache.set(path, request);
      request.catch(() => this.cache.delete(path));
    }
    return this.cache.get(path);
  }

  async dictionaries() {
    if (!this.dictionariesPromise) {
      this.dictionariesPromise = this.load("/data/dict.json").then((dict) => {
        for (const raw of dict.schools || []) {
          const item = Array.isArray(raw)
            ? { id: raw[0], school: raw[1], norm: raw[2] }
            : { id: raw.id, school: raw.school, norm: raw.norm };
          this.schoolById.set(Number(item.id), item);
          this.schoolByName.set(item.school, item);
        }
        for (const raw of dict.subjects || []) {
          const item = Array.isArray(raw)
            ? { subject_id: raw[0], language: raw[1], group_name: raw[2], code: raw[3], display_name: raw[4] }
            : raw;
          this.subjectById.set(Number(item.subject_id), item);
        }
        for (const raw of dict.provinces || []) {
          const item = Array.isArray(raw)
            ? { id: raw[0], value: raw[1], label: raw[1], total: raw[2], norm: raw[3], pinyin: raw[4], initials: raw[5] }
            : raw;
          this.provinceById.set(Number(item.id), item);
          this.provinceIdByName.set(item.value, Number(item.id));
        }
        for (const raw of dict.regions || []) {
          const item = Array.isArray(raw) ? { id: raw[0], region: raw[1] } : raw;
          this.regionById.set(Number(item.id), item.region || "");
        }
        return dict;
      });
    }
    return this.dictionariesPromise;
  }

  async meta() {
    return this.load("/data/meta.json");
  }

  async home(language = DEFAULT_PERSON_LANGUAGE) {
    return { meta: await this.meta(), topContestants: (await this.search(new URLSearchParams({language}),1)).items.slice(0,10),
      topSchools: (await this.allSchools(language)).slice(0,10) };
  }

  async competitionOptions() {
    return this.load("/data/options.json");
  }

  decodePerson(raw) {
    if (!Array.isArray(raw)) return raw;
    const school = this.schoolById.get(Number(raw[4])) || { school: "", norm: "" };
    return {
      rowNo: Number(raw[0]),
      pid: Number(raw[1]),
      id: raw[2],
      name: raw[3],
      schoolId: Number(raw[4]),
      school: school.school,
      schoolNorm: school.norm,
      nationalFirst: Number(raw[5] || 0),
      nationalSecond: Number(raw[6] || 0),
      nationalThird: Number(raw[7] || 0),
      provincialFirst: Number(raw[8] || 0),
      provincialSecond: Number(raw[9] || 0),
      provincialThird: Number(raw[10] || 0),
      total: Number(raw[11] || 0),
      hasProvincialChampion: Boolean(Number(raw[12] || 0) & 1),
      hasNationalChampion: Boolean(Number(raw[12] || 0) & 2),
      ranking: raw.length >= 17 ? raw.slice(13, 17) : null,
    };
  }

  decodeSchool(raw) {
    if (!Array.isArray(raw)) return raw;
    return {
      sid: Number(raw[0]),
      school: raw[1],
      provincialBestRank: raw[2] || null,
      nationalBestRank: raw[12] || null,
      nationalFirst: Number(raw[3] || 0),
      nationalSecond: Number(raw[4] || 0),
      nationalThird: Number(raw[5] || 0),
      provincialFirst: Number(raw[6] || 0),
      provincialSecond: Number(raw[7] || 0),
      provincialThird: Number(raw[8] || 0),
      total: Number(raw[9] || 0),
      contestantCount: Number(raw[10] || 0),
      recordCount: Number(raw[11] || 0),
    };
  }

  awardLabel(code) {
    const labels = { 0: "特等奖", 1: "一等奖", 2: "二等奖", 3: "三等奖" };
    return labels[Number(code)] || "";
  }

  awardRank(code) {
    const value = Number(code);
    if (value === 0 || value === 1) return "first";
    if (value === 2) return "second";
    return "third";
  }

  editionLabel(edition) {
    const digits = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
    const n = Number(edition || 0);
    let text = String(n);
    if (n <= 10) {
      text = digits[n] || text;
    } else if (n < 20) {
      text = `十${digits[n % 10]}`;
    } else if (n < 100) {
      text = `${digits[Math.floor(n / 10)]}十${n % 10 ? digits[n % 10] : ""}`;
    }
    return `第${text}届`;
  }

  scopeLabel(scopeCode) {
    return Number(scopeCode) === 1 ? "省赛" : "国赛";
  }

  scopeValue(scopeCode) {
    return Number(scopeCode) === 1 ? "provincial" : "national";
  }

  decodeRecord(raw) {
    const subject = this.subjectById.get(Number(raw[5])) || {};
    const province = this.provinceById.get(Number(raw[3])) || {};
    return {
      edition: Number(raw[0]),
      editionLabel: this.editionLabel(raw[0]),
      stage: this.scopeLabel(raw[1]),
      scope: this.scopeValue(raw[1]),
      series: "",
      region: this.regionById.get(Number(raw[2])) || "",
      province: province.value || "",
      rank: Number(raw[4] || 0),
      subject: subject.display_name || "",
      award: this.awardLabel(raw[6]),
      awardRank: this.awardRank(raw[6]),
      bucket: "",
    };
  }

  decodeDeltas(values) {
    const rows = [];
    let current = 0;
    for (const delta of values || []) {
      current += Number(delta || 0);
      rows.push(current);
    }
    return rows;
  }

  intersectSorted(left, right) {
    const result = [];
    let i = 0;
    let j = 0;
    while (i < left.length && j < right.length) {
      if (left[i] === right[j]) {
        result.push(left[i]);
        i += 1;
        j += 1;
      } else if (left[i] < right[j]) {
        i += 1;
      } else {
        j += 1;
      }
    }
    return result;
  }

  mergeSortedUnique(lists) {
    const values = [];
    for (const list of lists) values.push(...list);
    values.sort((a, b) => a - b);
    return values.filter((value, index) => index === 0 || value !== values[index - 1]);
  }

  mergeDisjointSortedPage(lists, limit, offset) {
    const positions = new Array(lists.length).fill(0);
    const heap = [];
    const swap = (left, right) => {
      const value = heap[left];
      heap[left] = heap[right];
      heap[right] = value;
    };
    const push = (entry) => {
      heap.push(entry);
      let index = heap.length - 1;
      while (index > 0) {
        const parent = Math.floor((index - 1) / 2);
        if (heap[parent].value <= heap[index].value) break;
        swap(parent, index);
        index = parent;
      }
    };
    const pop = () => {
      if (!heap.length) return null;
      const top = heap[0];
      const last = heap.pop();
      if (heap.length && last) {
        heap[0] = last;
        let index = 0;
        while (true) {
          const left = index * 2 + 1;
          const right = left + 1;
          let smallest = index;
          if (left < heap.length && heap[left].value < heap[smallest].value) smallest = left;
          if (right < heap.length && heap[right].value < heap[smallest].value) smallest = right;
          if (smallest === index) break;
          swap(index, smallest);
          index = smallest;
        }
      }
      return top;
    };
    const advance = (listIndex) => {
      const list = lists[listIndex] || [];
      positions[listIndex] += 1;
      if (positions[listIndex] < list.length) {
        push({ value: list[positions[listIndex]], listIndex });
      }
    };
    for (let index = 0; index < lists.length; index += 1) {
      if (lists[index]?.length) push({ value: lists[index][0], listIndex: index });
    }
    const page = [];
    const total = lists.reduce((sum, list) => sum + Number(list?.length || 0), 0);
    let seen = 0;
    while (heap.length && page.length < limit) {
      const entry = pop();
      if (!entry) break;
      const value = entry.value;
      advance(entry.listIndex);
      while (heap.length && heap[0].value === value) {
        const duplicate = pop();
        advance(duplicate.listIndex);
      }
      if (seen >= offset) page.push(value);
      seen += 1;
    }
    return { total, page };
  }

  async loadPeopleShard(shard) {
    if (!this.peopleShards.has(shard)) {
      const request = (async () => {
        await this.dictionaries();
        const rawItems = await this.load(`/data/people/${shard}.json`);
        const items = rawItems.map((item) => this.decodePerson(item));
        for (const item of items) {
          this.personById.set(item.id, item);
          this.personByPid.set(item.pid, item);
          this.personByRow.set(item.rowNo, item);
        }
        return items;
      })();
      this.peopleShards.set(shard, request);
      request.catch(() => this.peopleShards.delete(shard));
    }
    return this.peopleShards.get(shard);
  }

  async loadPersonByRow(rowNo) {
    const key = Number(rowNo);
    if (this.personByRow.has(key)) return this.personByRow.get(key);
    await this.loadPeopleShard(peopleShardForRow(key));
    return this.personByRow.get(key);
  }

  async loadRows(rowNumbers) {
    const shards = new Set(rowNumbers.filter((rowNo) => !this.personByRow.has(Number(rowNo)))
      .map((rowNo) => peopleShardForRow(rowNo)));
    await mapWithConcurrency([...shards], STATIC_LOAD_CONCURRENCY, (shard) => this.loadPeopleShard(shard));
    return rowNumbers.map((rowNo) => this.personByRow.get(Number(rowNo))).filter(Boolean);
  }

  async loadSchoolRowShard(shard) {
    const payload = await this.load(`/data/school_rows/${shard}.json`);
    for (const entry of payload || []) {
      this.schoolRowsById.set(Number(entry[0]), this.decodeDeltas(entry[1]));
    }
    return payload;
  }

  async loadSchoolRows(schoolId) {
    const key = Number(schoolId);
    if (this.schoolRowsById.has(key)) return this.schoolRowsById.get(key);
    const shardSize = Number(this.manifest.schoolRowShardSize || 256);
    const shard = Math.max(0, Math.floor((key - 1) / shardSize));
    await this.loadSchoolRowShard(shard);
    return this.schoolRowsById.get(key) || [];
  }

  async allSchools(language = DEFAULT_PERSON_LANGUAGE) {
    await this.dictionaries();
    const code = { "C/C++": "cpp", Java: "java", Python: "python" }[personLanguage(language)];
    return (await this.load(`/data/school_languages/${code}/index.json`)).map(raw => this.decodeSchool(raw));
  }

  async tokenIds(kind, token) {
    const key = `${kind}:${token}`;
    const shard = tokenShard(key).toString(16).padStart(2, "0");
    const payload = await this.load(`/data/search/${shard}.json`);
    const found = Array.isArray(payload) ? payload.find((entry) => entry[0] === key) : null;
    if (found) return this.decodeDeltas(found[1]);
    return payload[key] || [];
  }

  async tokenRows(directory, kind, token) {
    const key = `${kind}:${token}`;
    const shard = tokenShard(key).toString(16).padStart(2, "0");
    const payload = await this.load(`/data/${directory}/${shard}.json`);
    const found = Array.isArray(payload) ? payload.find((entry) => entry[0] === key) : null;
    if (found) return this.decodeDeltas(found[1]);
    return payload[key] || [];
  }

  queryBigrams(query) {
    const chars = [...normalizeClientText(query)];
    const grams = [];
    for (let index = 0; index + 1 < chars.length; index += 1) {
      grams.push(chars.slice(index, index + 2).join(""));
    }
    return [...new Set(grams)];
  }

  async intersectTokenRows(directory, kind, tokens) {
    const lists = await Promise.all([...new Set(tokens)].filter(Boolean)
      .map((token) => this.tokenRows(directory, kind, token)));
    lists.sort((a, b) => a.length - b.length);
    let current = lists[0] || [];
    for (const rows of lists.slice(1)) {
      current = this.intersectSorted(current, rows);
      if (!current.length) break;
    }
    return current || [];
  }

  async candidateIds(query) {
    const q = normalizeClientText(query);
    if (!q) return [];
    const packed = await this.nameSearch(q);
    if (packed !== null) return packed.map((raw) => Number(raw[0]));
    if (/^[0-9a-z]{1,24}$/.test(q)) {
      return this.tokenRows("search", "p", q);
    }
    const grams = this.queryBigrams(q);
    if (grams.length) {
      const rows = await this.intersectTokenRows("search", "n", grams);
      if (rows.length || q.length > 1) return rows;
    }
    const chars = [...new Set([...q].filter(Boolean))];
    return this.intersectTokenRows("search", "c", chars);
  }

  async nameSearch(query) {
    const config = this.manifest.personSearch;
    if (!config || config.schema !== "person_search_v1") return null;
    const q = normalizeClientText(query);
    if (this.hasBroadName(q)) return null;
    const latin = /^[0-9a-z]{1,24}$/.test(q);
    if (!q || [...q].length < 2) return null;
    if (!this.nameSearches.has(q)) {
      const request = (async () => {
        let token, head;
        if (latin) {
          const route = tokenShard(`p:${q.slice(0, 2)}`, config.prefixShards).toString(16).padStart(2, "0");
          const prefixes = new Set(await this.load(`${config.directory}/prefixes/${route}.json`));
          for (let length = 2; length <= q.length; length += 1) {
            if (prefixes.has(q.slice(0, length))) {
              head = `p:${q.slice(0, length)}`;
              break;
            }
          }
          if (!head) return null;
          token = `p:${q}`;
        } else {
          const chars = [...q];
          head = token = `n:${chars.slice(0, 2).join("")}`;
          if (config.broadBigrams.includes(token)) return null;
        }
        const shard = tokenShard(head, config.shards).toString(16).padStart(3, "0");
        const pack = await this.load(`${config.directory}/${shard}.json`);
        const deltas = pack.postings[token];
        if (deltas === null) return null; // Broad keywords use the existing summaries.
        const allowed = new Set(this.decodeDeltas(deltas));
        const cards = pack.people.filter((raw) => allowed.has(Number(raw[0])) &&
          (latin || normalizeClientText(raw[3]).includes(q)));
        await this.dictionaries();
        for (const raw of cards) {
          if (!this.personByRow.has(Number(raw[0]))) {
            const person = this.decodePerson(raw.slice(0, 13));
            this.personById.set(person.id, person);
            this.personByPid.set(person.pid, person);
            this.personByRow.set(person.rowNo, person);
          }
        }
        return cards;
      })();
      this.nameSearches.set(q, request);
      request.catch(() => this.nameSearches.delete(q));
      if (this.nameSearches.size > 32) this.nameSearches.delete(this.nameSearches.keys().next().value);
    }
    return this.nameSearches.get(q);
  }

  async packedPersonSearch(q, school, province, editions, language, groups, limit, offset) {
    const key = JSON.stringify([q, school, province, editions, language, groups]);
    if (!this.packedPersonResults.has(key)) {
      const request = this.packedPersonItems(q, school, province, editions, language, groups);
      this.packedPersonResults.set(key, request);
      request.catch(() => this.packedPersonResults.delete(key));
      if (this.packedPersonResults.size > 8) this.packedPersonResults.delete(this.packedPersonResults.keys().next().value);
    }
    const items = await this.packedPersonResults.get(key);
    if (items === null) return null;
    return { total: items.length, items: paginateItems(items, limit, offset), limit, offset };
  }

  async packedPersonItems(q, school, province, editions, language, groups) {
    let cards;
    if (this.hasBroadName(q)) {
      const config = this.manifest.personSearch.broad;
      const selection = editions?.length === 1 && editions[0] === config.latestEdition ? "latest" : "history";
      const root = q.slice(0, 2);
      const pack = await this.load(`${config.directory}/${selection}/${config.languages[language]}/${root}.json`);
      const allowed = root === q ? null : new Set(this.decodeDeltas(pack.postings[q]));
      cards = allowed ? pack.people.filter(raw => allowed.has(Number(raw[0]))) : pack.people;
    } else {
      cards = await this.nameSearch(q);
    }
    if (cards === null) return null;
    await this.dictionaries();
    const schools = school ? new Set(await this.schoolIdsForQuery(school)) : null;
    const provinces = province ? new Set(await this.provinceRows(province)) : null;
    const items = [];
    for (const raw of cards) {
      if (schools && !schools.has(Number(raw[4]))) continue;
      if (provinces && !provinces.has(Number(raw[0]))) continue;
      const identity = this.personByRow.get(Number(raw[0])) || this.decodePerson(raw.slice(0, 13));
      const person = this.scopedPerson(identity, raw[13], editions, language, groups);
      if (person) items.push(person);
    }
    items.sort((a, b) => this.compareRanking(a.ranking, b.ranking) || a.rowNo - b.rowNo);
    return items;
  }

  hasBroadName(q) {
    const config = this.manifest.personSearch?.broad;
    if (config?.schema !== "person_broad_v1") return false;
    if (!this.broadNameTokens) this.broadNameTokens = new Set(config.tokens);
    return this.broadNameTokens.has(q);
  }

  async schoolListsForQuery(query) {
    return this.schoolListsForIds(await this.schoolIdsForQuery(query));
  }

  async schoolIdsForQuery(query) {
    const q = normalizeClientText(query);
    if (!q) return [];
    if (/^[0-9a-z]{1,24}$/.test(q)) return this.tokenRows("school_search_ids", "p", q);
    await this.dictionaries();
    return [...this.schoolById.values()].filter((item) =>
      normalizeClientText(item.norm || item.school).includes(q)).map((item) => item.id);
  }

  async schoolListsForIds(schoolIds) {
    const ids = [...new Set((schoolIds || []).map((id) => Number(id)).filter(Boolean))];
    return mapWithConcurrency(ids, STATIC_LOAD_CONCURRENCY, (schoolId) => this.loadSchoolRows(schoolId));
  }

  filterRowsByLists(rows, lists) {
    const allowed = new Set();
    for (const list of lists || []) {
      for (const rowNo of list || []) allowed.add(Number(rowNo));
    }
    return (rows || []).filter((rowNo) => allowed.has(Number(rowNo)));
  }

  async rowsForSearch(q, school) {
    let rows = q ? await this.candidateIds(q) : null;
    if (school) {
      const schoolLists = await this.schoolListsForQuery(school);
      rows = rows === null ? this.mergeSortedUnique(schoolLists) : this.filterRowsByLists(rows, schoolLists);
    }
    if (rows === null) {
      return Array.from({ length: this.manifest.meta.contestantCount }, (_, index) => index + 1);
    }
    return rows;
  }

  async provinceRows(province) {
    await this.dictionaries();
    const provinceId = this.provinceIdByName.get(province) || 0;
    if (!provinceId) return [];
    const payload = await this.load(`/data/province_rows/${provinceId}.json`);
    return this.decodeDeltas(payload);
  }

  compareRanking(left, right) {
    const key = value => value && value[0] && value[2] ? [value[0] === 2 ? 0 : 1,
      personGroupOrder(this.subjectById.get(Number(value[1]))?.group_name), Number(value[2]), -Number(value[3]), Number(value[1])] : [2,99,Infinity,0,0];
    const a = key(left), c = key(right);
    for (let i = 0; i < a.length; i++) if (a[i] !== c[i]) return a[i] - c[i];
    return 0;
  }

  rankingFields(ranking) {
    const subject = this.subjectById.get(Number(ranking?.[1])) || {};
    return { ranking, group: subject.group_name || "", language: subject.language || "",
      rankingStage: ranking?.[0] ? this.scopeLabel(ranking[0]) : "", bestRank: ranking?.[2] || null };
  }

  applySummary(person, summary) {
    return { ...person, nationalFirst: summary[1], nationalSecond: summary[2], nationalThird: summary[3],
      provincialFirst: summary[4], provincialSecond: summary[5], provincialThird: summary[6], total: summary[7],
      hasProvincialChampion: Boolean(summary[8] & 1), hasNationalChampion: Boolean(summary[8] & 2),
      ...this.rankingFields(summary.slice(9, 13)) };
  }

  decodeRankedPerson(raw) {
    const person = this.decodePerson(raw);
    return { ...person, ...this.rankingFields(person.ranking) };
  }

  async personScope(editions, language, groups = null) {
    const key = JSON.stringify([editions, language, groups === null ? null : [...groups].sort()]);
    if (!this.personScopes.has(key)) {
      const promise = (async () => {
        const index = await this.load("/data/person_filters/index.json");
        const selected = editions === null ? null : new Set(editions);
        const shards = (groups === null ? index.shards : index.groupShards).filter((shard) =>
          (!selected || selected.has(shard.edition)) && (!language || shard.language === language) &&
          (groups === null || groups.includes(shard.group)));
        const summaries = new Map();
        const payloads = await mapWithConcurrency(shards, STATIC_LOAD_CONCURRENCY,
          (shard) => this.load(`/data/person_filters/${shard.file}`));
        for (const payload of payloads) {
          for (const raw of payload) {
            let summary = summaries.get(raw[0]);
            if (!summary) {
              summary = [raw[0], 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
              summaries.set(raw[0], summary);
            }
            for (let column = 1; column <= 6; column += 1) {
              summary[column] += raw[column];
              summary[7] += raw[column];
            }
            summary[8] |= raw[7];
            if (this.compareRanking(raw.slice(8,12), summary.slice(9,13)) < 0) summary.splice(9,4,...raw.slice(8,12));
          }
        }
        const rows = [...summaries.keys()].sort((a, b) => {
          const left = summaries.get(a);
          const right = summaries.get(b);
          const order = this.compareRanking(left.slice(9,13), right.slice(9,13));
          if (order) return order;
          return a - b;
        });
        return { summaries, rows };
      })();
      this.personScopes.set(key, promise);
      promise.catch(() => this.personScopes.delete(key));
      if (this.personScopes.size > 4) this.personScopes.delete(this.personScopes.keys().next().value);
    }
    return this.personScopes.get(key);
  }

  async scopedPersonSearch(params, editions, language, groups = null) {
    const limit = Number(params.get("limit") || PAGE_SIZE);
    const offset = Number(params.get("offset") || 0);
    if ((editions && !editions.length) || (groups && !groups.length)) return { total: 0, items: [], limit, offset };
    const q = normalizeClientText(params.get("q"));
    const school = normalizeClientText(params.get("school"));
    const province = params.get("province") || "";
    // Fetch the name pack while the shared dictionary is loading.
    const [, packed] = await Promise.all([this.dictionaries(),
      q ? this.packedPersonSearch(q, school, province, editions, language, groups, limit, offset) : null]);
    if (packed) return packed;
    const index = await this.load("/data/person_filters/index.json");
    const presetGroup = editions && [index.latest, index.recent].find((item) => item && editions.join(",") === item.editions.join(","));
    if (presetGroup && groups === null && !q && !province) {
      if (school) {
        const result = await this.recentSchoolSearch(presetGroup, school, language, limit, offset);
        if (result) return result;
      } else {
        const preset = presetGroup.presets[language];
        if (!preset) return { total: 0, items: [], limit, offset };
        const firstShard = Math.floor(offset / preset.shardSize);
        const lastShard = Math.min(Math.floor((offset + limit - 1) / preset.shardSize),
          Math.ceil(preset.total / preset.shardSize) - 1);
        const shards = Array.from({ length: Math.max(0, lastShard - firstShard + 1) }, (_, i) => firstShard + i);
        const payloads = await mapWithConcurrency(shards, STATIC_LOAD_CONCURRENCY,
          (shard) => this.load(`/data/person_filters/presets/${preset.directory}/${shard}.json`));
        const start = offset - firstShard * preset.shardSize;
        return { total: preset.total, items: payloads.flat().slice(start, start + limit).map((raw) => this.decodeRankedPerson(raw)), limit, offset };
      }
    }
    let allowed = q || school ? new Set(await this.rowsForSearch(q, school)) : null;
    if (province) {
      const provinceRows = await this.provinceRows(province);
      allowed = new Set(allowed ? provinceRows.filter((row) => allowed.has(row)) : provinceRows);
    }
    if (allowed && !allowed.size) return { total: 0, items: [], limit, offset };
    if (allowed && allowed.size <= 512 &&
        new Set([...allowed].map((row) => peopleShardForRow(row))).size <= 8) {
      const rows = [...allowed];
      const people = await this.loadRows(rows);
      const shards = [...new Set(people.map((person) => detailShardForPid(person.pid)))];
      if (shards.length <= 8) return this.smallScopedSearch(people, shards, editions, language, limit, offset, groups);
    }
    const scope = await this.personScope(editions, language, groups);
    const rows = allowed ? scope.rows.filter((row) => allowed.has(row)) : scope.rows;
    const people = await this.loadRows(paginateItems(rows, limit, offset));
    const items = people.map((person) => this.applySummary(person, scope.summaries.get(person.rowNo)));
    return { total: rows.length, items, limit, offset };
  }

  async recentSchoolSearch(recent, school, language, limit, offset) {
    const key = JSON.stringify([recent.editions, school, language]);
    if (!this.scopedSchoolResults.has(key)) {
      const request = (async () => {
        const published = new Set(recent.schools);
        const ids = (await this.schoolIdsForQuery(school)).filter((id) => published.has(id));
        // Broad keywords should use the global summaries, not thousands of files.
        if (ids.length > 16) return null;
        const payloads = await mapWithConcurrency(ids, STATIC_LOAD_CONCURRENCY,
          (id) => this.load(`/data/person_filters/${recent.schoolDirectory || "recent_schools"}/${id}.json`));
        const languageIndex = recent.languages.indexOf(language);
        if (language && languageIndex < 0) return [];
        const people = [];
        for (const raw of payloads.flat()) {
          const card = [...raw.slice(0, 13), ...raw.slice(recent.rankingOffset, recent.rankingOffset + 4)];
          if (language) {
            const counts = raw[13 + languageIndex];
            if (!counts || !counts.slice(0, 6).some(Boolean)) continue;
            card.splice(5, 12, ...counts.slice(0, 6), counts.slice(0, 6).reduce((a, b) => a + b, 0), counts[6], ...counts.slice(7,11));
          }
          people.push(this.decodeRankedPerson(card));
        }
        return people.sort((a, b) => this.compareRanking(a.ranking, b.ranking) || a.rowNo - b.rowNo);
      })();
      this.scopedSchoolResults.set(key, request);
      request.catch(() => this.scopedSchoolResults.delete(key));
      if (this.scopedSchoolResults.size > 8) this.scopedSchoolResults.delete(this.scopedSchoolResults.keys().next().value);
    }
    const people = await this.scopedSchoolResults.get(key);
    if (!people) return null;
    return { total: people.length, items: paginateItems(people, limit, offset), limit, offset };
  }

  async loadDetailMap(shard) {
    if (!this.detailShards.has(shard)) {
      const request = this.load(`/data/details/${shard}.json`).then((entries) => new Map(entries));
      this.detailShards.set(shard, request);
      request.catch(() => this.detailShards.delete(shard));
    }
    return this.detailShards.get(shard);
  }

  async smallScopedSearch(people, shards, editions, language, limit, offset, groups = null) {
    await mapWithConcurrency(shards, STATIC_LOAD_CONCURRENCY, (shard) => this.loadDetailMap(shard));
    const items = [];
    for (const person of people) {
      const records = (await this.loadDetailMap(detailShardForPid(person.pid))).get(person.pid) || [];
      const item = this.scopedPerson(person, records, editions, language, groups);
      if (item) items.push(item);
    }
    items.sort((a, b) => this.compareRanking(a.ranking, b.ranking) || a.rowNo - b.rowNo);
    return { total: items.length, items: paginateItems(items, limit, offset), limit, offset };
  }

  scopedPerson(person, records, editions, language, groups) {
    const selected = editions === null ? null : new Set(editions);
    const counts = [0, 0, 0, 0, 0, 0];
    let flags = 0;
    let ranking = null;
    for (const record of records) {
      if (selected && !selected.has(record[0])) continue;
      if (language && this.subjectById.get(record[5])?.language !== language) continue;
      if (groups !== null && !groups.includes(this.subjectById.get(record[5])?.group_name)) continue;
      counts[(record[1] === 2 ? 0 : 3) + Math.max(record[6], 1) - 1] += 1;
      if (record[4] === 1) flags |= record[1] === 2 ? 2 : 1;
      const candidate = [record[1], record[5], record[4], record[0]];
      if (this.compareRanking(candidate, ranking) < 0) ranking = candidate;
    }
    const total = counts.reduce((a, b) => a + b, 0);
    if (!total) return null;
    return { ...person, nationalFirst: counts[0], nationalSecond: counts[1], nationalThird: counts[2],
      provincialFirst: counts[3], provincialSecond: counts[4], provincialThird: counts[5], total,
      hasProvincialChampion: Boolean(flags & 1), hasNationalChampion: Boolean(flags & 2), ...this.rankingFields(ranking) };
  }

  async search(params, page) {
    return this.scopedPersonSearch(params, parsePersonEditions(params), personLanguage(params.get("language")), parsePersonGroups(params));
  }

  async competition(params, page) {
    const limit = Number(params.get("limit") || PAGE_SIZE);
    const offset = Number(params.get("offset") || 0);
    const scope = params.get("scope") || "";
    const edition = params.has("edition") ? params.get("edition") : String(DEFAULT_PERSON_EDITIONS[0]);
    const language = personLanguage(params.get("language"));
    const group = params.get("group") || "";
    const province = params.get("province") || "";
    if (!scope) return { error: "competition_scope_required", message: "请选择省赛或国赛后再查询。" };
    if (scope === "provincial" && !province) return { error: "province_required", message: "查询省赛名单时必须选择省份。" };
    const options = await this.competitionOptions();
    await this.dictionaries();
    const nameQuery = normalizeClientText(params.get("q"));
    const nameCandidates = nameQuery ? this.candidateIds(nameQuery) : null;
    const provinceId = scope === "provincial" ? await this.provinceId(province) : 0;
    const index = await this.load("/data/competitions/index.json");
    const languages = filterValues(language);
    const groups = filterValues(group);
    const subjects = [...this.subjectById.values()].filter((subject) => {
      if (languages.length && !languages.includes(subject.language)) return false;
      if (groups.length && !groups.includes(subject.group_name)) return false;
      return true;
    });
    const editions = edition && edition !== "all" ? filterValues(edition) : (options.editions || []).map((item) => String(item.value));
    const items = [];
    const combinations = editions.flatMap((ed) => subjects.map((subject) => ({
      ed, subject, key: `${scope === "provincial" ? "P" : "N"}_${provinceId}_${ed}_${subject.subject_id}`,
    }))).filter(({ key }) => index[key]);
    const payloads = await mapWithConcurrency(combinations, STATIC_LOAD_CONCURRENCY,
      ({ key }) => this.load(`/data/competitions/${key}.json`));
    for (let i = 0; i < combinations.length; i += 1) {
      const { ed, subject } = combinations[i];
      const payload = payloads[i];
      for (const row of Array.isArray(payload) ? payload : payload.items || []) {
        items.push({
          edition: Number(ed),
          scopeCode: scope === "provincial" ? 1 : 2,
          provinceId,
          subject,
          row,
        });
      }
    }
    const schoolQ = normalizeClientText(params.get("school"));
    let filtered = items;
    if (schoolQ) {
      filtered = filtered.filter((entry) => {
        const schoolItem = this.schoolById.get(Number(entry.row[3])) || {};
        return normalizeClientText(schoolItem.norm || schoolItem.school).includes(schoolQ);
      });
    }
    if (nameQuery) {
      const allowed = new Set(await nameCandidates);
      filtered = filtered.filter((entry) => allowed.has(entry.row[1]));
      // Single-character and bigram postings already mean a literal substring.
      if (!/^[\p{Script=Han}]{1,2}$/u.test(nameQuery)) {
        await this.loadRows([...new Set(filtered.map((entry) => entry.row[1]))]);
        filtered = filtered.filter((entry) => normalizeClientText(this.personByRow.get(entry.row[1])?.name).includes(nameQuery));
      }
    }
    filtered.sort((a, b) => this.compareCompetitionEntry(a, b));
    const pageItems = paginateItems(filtered, limit, offset);
    await this.loadRows(pageItems.map((entry) => entry.row[1]));
    return {
      total: filtered.length,
      items: await Promise.all(pageItems.map((entry) => this.decodeCompetitionEntry(entry))),
      limit,
      offset,
    };
  }

  compareCompetitionEntry(a, b) {
    const aRegion = this.regionById.get(Number(a.row[4])) || "";
    const bRegion = this.regionById.get(Number(b.row[4])) || "";
    return (
      Number(b.scopeCode || 0) - Number(a.scopeCode || 0) ||
      personGroupOrder(a.subject.group_name) - personGroupOrder(b.subject.group_name) ||
      Number(a.row[2] || 0) - Number(b.row[2] || 0) ||
      Number(b.edition || 0) - Number(a.edition || 0) ||
      String(aRegion).localeCompare(String(bRegion), "zh-CN")
    );
  }

  async decodeCompetitionEntry(entry) {
    const row = entry.row;
    const person = await this.loadPersonByRow(row[1]);
    const school = this.schoolById.get(Number(row[3])) || {};
    const province = this.provinceById.get(Number(entry.provinceId)) || {};
    return {
      edition: entry.edition,
      contestantId: person?.id || "",
      editionLabel: this.editionLabel(entry.edition),
      stage: this.scopeLabel(entry.scopeCode),
      region: this.regionById.get(Number(row[4])) || "",
      province: province.value || "",
      rank: Number(row[2] || 0),
      school: school.school || person?.school || "",
      schoolNorm: school.norm || person?.schoolNorm || "",
      name: person?.name || "",
      nameNorm: normalizeClientText(person?.name || ""),
      subject: entry.subject.display_name || "",
      language: entry.subject.language || "",
      group: entry.subject.group_name || "",
      award: this.awardLabel(row[5]),
      hasProvincialChampion: entry.scopeCode === 1 && Number(row[2]) === 1,
      hasNationalChampion: entry.scopeCode === 2 && Number(row[2]) === 1,
    };
  }

  async provinceId(province) {
    await this.dictionaries();
    return this.provinceIdByName.get(province) || 0;
  }

  async schools(params, page) {
    const limit = Number(params.get("limit") || PAGE_SIZE);
    const offset = Number(params.get("offset") || 0);
    const q = normalizeClientText(params.get("q"));
    let items = await this.allSchools(params.get("language"));
    if (q) items = items.filter((item) => normalizeClientText(item.school).includes(q));
    return { total: items.length, items: paginateItems(items, limit, offset), limit, offset };
  }

  async contestant(id, language = DEFAULT_PERSON_LANGUAGE) {
    await this.dictionaries();
    if (!this.lookupById.has(id)) {
      const prefix = String(id).slice(0, this.manifest.lookupPrefixLength || 2).toLowerCase();
      const entries = await this.load(`/data/person_lookup/${prefix}.json`);
      for (const entry of entries) {
        this.lookupById.set(entry[0], { pid: Number(entry[1]), rowNo: Number(entry[2]) });
      }
    }
    const found = this.lookupById.get(id);
    if (!found) throw new Error("not found");
    const contestant = await this.loadPersonByRow(found.rowNo);
    const detail = await this.load(`/data/details/${detailShardForPid(found.pid)}.json`);
    const entry = Array.isArray(detail)
      ? detail.find((item) => Number(item[0]) === Number(found.pid))
      : detail[id];
    if (Array.isArray(entry)) {
      const records = (entry[1] || []).filter(record => this.subjectById.get(record[5])?.language === personLanguage(language));
      const counts = [0,0,0,0,0,0];
      let flags = 0;
      for (const record of records) {
        counts[(record[1] === 2 ? 0 : 3) + Math.max(record[6],1) - 1]++;
        if (record[4] === 1) flags |= record[1] === 2 ? 2 : 1;
      }
      return { contestant: { ...contestant, nationalFirst: counts[0], nationalSecond: counts[1], nationalThird: counts[2],
        provincialFirst: counts[3], provincialSecond: counts[4], provincialThird: counts[5], total: records.length,
        hasProvincialChampion: Boolean(flags & 1), hasNationalChampion: Boolean(flags & 2) },
        records: records.map(record => this.decodeRecord(record)) };

    }
    if (entry) return entry;
    throw new Error("not found");
  }

  async schoolDetail(school, page, language = DEFAULT_PERSON_LANGUAGE) {
    const schools = await this.allSchools(language);
    const identity = [...this.schoolById.values()].find(item => item.school === school);
    if (!identity) throw new Error("not found");
    const summary = schools.find(item => item.sid === identity.id) || { sid: identity.id, school,
      contestantCount: 0, recordCount: 0, provincialBestRank: null, nationalBestRank: null };
    const params = apiParams(new URLSearchParams(), page);
    const limit = Number(params.get("limit") || PAGE_SIZE), offset = Number(params.get("offset") || 0);
    const code = { "C/C++": "cpp", Java: "java", Python: "python" }[personLanguage(language)];
    const cards = summary.contestantCount ? await this.load(`/data/school_languages/${code}/${summary.sid}.json`) : [];
    return { school: summary, total: cards.length, items: paginateItems(cards, limit, offset).map(raw => this.decodeRankedPerson(raw)), limit, offset };
  }

}

function setEmpty(wrap, empty, message) {
  empty.textContent = message;
  wrap.classList.add("is-empty");
}

function clearEmpty(wrap) {
  wrap.classList.remove("is-empty");
}

function showOnly(viewName) {
  startupLoading.hidden = true;
  Object.values(views).forEach((view) => {
    view.hidden = true;
  });
  views[viewName].hidden = false;
}

function updateNav(mode) {
  navLinks.forEach((link) => {
    link.classList.toggle("is-active", link.dataset.mode === mode);
  });
}

function urlForMode(mode) {
  if (mode === "home") return selectedLanguage === DEFAULT_PERSON_LANGUAGE ? "/" : `/?language=${encodeURIComponent(selectedLanguage)}`;
  if (mode === "person") return `/?${personSearchParams().toString()}`;
  if (mode === "competition") return `/?${competitionSearchParams().toString()}`;
  if (mode === "school") {
    const params = new URLSearchParams({mode, language:selectedLanguage});
    if (schoolRankInput.value.trim()) params.set("q", schoolRankInput.value.trim());
    addPageToUrl(params, currentPage("school"));
    return `/?${params.toString()}`;
  }
  return `/?mode=${encodeURIComponent(mode)}&language=${encodeURIComponent(selectedLanguage)}`;
}

function schoolUrl(school) {
  return `/schools/${encodeURIComponent(school)}?language=${encodeURIComponent(selectedLanguage)}`;
}

function personUrl(id) {
  return `/contestants/${encodeURIComponent(id)}?language=${encodeURIComponent(selectedLanguage)}`;
}

function syncLanguage(value) {
  selectedLanguage = personLanguage(value);
  for (const select of [globalLanguageSelect, personLanguageSelect, languageSelect]) select.value = selectedLanguage;
  for (const input of homeCompetitionForm.querySelectorAll('input[name="language"]')) input.checked = input.value === selectedLanguage;
  for (const link of navLinks) {
    if (link.dataset.mode !== "home") link.href = `/?mode=${link.dataset.mode}&language=${encodeURIComponent(selectedLanguage)}`;
  }
  syncHomeCompetitionSummary();
}

function changeLanguage(value) {
  syncLanguage(value);
  for (const mode of ["person", "competition", "school", "schoolDetail"]) resetPage(mode);
  if (!views.detail.hidden) {
    const returnTo = detailReturnTarget;
    showDetail(state.currentPersonId).then(() => { detailReturnTarget = returnTo; history.replaceState({ ...history.state, returnTo }, "", personUrl(state.currentPersonId)); });
  }
  else if (!views.schoolDetail.hidden) showSchoolDetail(state.currentSchool);
  else if (state.mode === "person") runSearch();
  else if (state.mode === "competition") runCompetitionSearch();
  else if (state.mode === "school") runSchoolSearch();
  else history.replaceState({view:"main",mode:"home"}, "", urlForMode("home"));
}

function fillLanguageSelect(select, values = PERSON_LANGUAGES) {
  const available = PERSON_LANGUAGES.filter(value => values.includes(value));
  const choices = available.length ? available : PERSON_LANGUAGES;
  select.innerHTML = choices.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  select.required = true;
  select.value = choices.includes(selectedLanguage) ? selectedLanguage : choices[0];
}

function openHomeQuery(mode, values) {
  homeCompetitionPicker.open = false;
  const params = homeQueryParams(mode, values);
  history.pushState({ view: "main", mode }, "", `/?${params.toString()}`);
  hydrateFromUrl();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function homeCheckedValues(name) {
  return [...homeCompetitionForm.querySelectorAll(`input[name="${name}"]:checked`)].map((input) => input.value);
}

function initHomeCompetitionOptions() {
  const editions = competitionOptions.editions || [];
  const latest = DEFAULT_PERSON_EDITIONS[0];
  document.querySelector("#home-edition-choices").innerHTML = editions.map((item) =>
    `<label><input type="checkbox" name="edition" value="${Number(item.value)}" ${Number(item.value) === latest ? "checked" : ""}><span>${Number(item.value)} 届</span></label>`).join("");
  for (const [name, values, allLabel] of [
    ["language", PERSON_LANGUAGES, "比赛语言"],
    ["group", competitionOptions.groups || [], "全部组别"],
  ]) {
    document.querySelector(`#home-${name}-choices`).innerHTML = (name === "language" ? PERSON_LANGUAGES : ["", ...values]).map(value =>
      `<label><input type="${name === "language" ? "radio" : "checkbox"}" name="${name}" value="${escapeHtml(value)}" ${(name === "language" ? value === selectedLanguage : !value) ? "checked" : ""}><span>${escapeHtml(value || allLabel)}</span></label>`).join("");
  }
  fillSelect(homeProvince, "选择省份", provinceOptions, true);
  syncHomeCompetitionSummary();
}

function syncHomeCompetitionSummary() {
  const editions = homeCheckedValues("edition").map(Number).sort((a, b) => a - b);
  const languages = homeCheckedValues("language").filter(Boolean);
  const groups = homeCheckedValues("group").filter(Boolean);
  const totalEditions = (competitionOptions.editions || []).length;
  const editionLabel = editions.length === totalEditions && totalEditions ? "全部届数" :
    editions.length > 4 ? `已选 ${editions.length} 届` : editions.length ? `第 ${editions.join("、")} 届` : "请选择届数";
  document.querySelector("#home-competition-summary").textContent = [
    editionLabel, languages[0] || selectedLanguage,
    groups.length > 1 ? `${groups.length} 个组别` : groups[0] || "全部组别",
  ].join(" · ");
  const hint = document.querySelector("#home-competition-hint");
  hint.hidden = Boolean(editions.length);
  hint.textContent = editions.length ? "" : "请至少选择一届比赛";
  hint.classList.toggle("is-invalid", !editions.length);
}

function positionHomeCompetitionMenu() {
  if (!homeCompetitionPicker.open) return;
  const rect = homeCompetitionPicker.querySelector("summary").getBoundingClientRect();
  const menu = homeCompetitionPicker.querySelector(".home-competition-menu");
  const width = Math.min(620, window.innerWidth - 24);
  const height = Math.min(480, window.innerHeight - 24);
  const below = window.innerHeight - rect.bottom - 12;
  const top = below < height && rect.top > below ? Math.max(12, rect.top - height - 6) : rect.bottom + 6;
  menu.style.width = `${width}px`;
  menu.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))}px`;
  menu.style.top = `${top}px`;
  menu.style.maxHeight = `${Math.min(height, window.innerHeight - top - 12)}px`;
}

function initHomeCarousel() {
  const carousel = document.querySelector("#home-promo");
  const track = document.querySelector("#promo-track");
  const slides = [...track.querySelectorAll(".promo-slide")];
  const navigation = document.querySelector("#promo-navigation");
  navigation.hidden = slides.length < 2;
  if (slides.length < 2) return;
  const dots = document.querySelector("#promo-dots");
  const titles = slides.map((slide, i) => slide.dataset.title || `推荐 ${i + 1}`);
  dots.innerHTML = slides.map((slide, i) => {
    const title = titles[i].replace(/[&<>\"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '\"': "&quot;" })[char]);
    return `<button type="button" aria-label="${title}" aria-current="${i === 0}" aria-controls="${slide.id || `promo-slide-${i}`}" data-slide="${i}"><span>${title}</span><span class="promo-tab-line" aria-hidden="true"><span class="promo-tab-fill"></span></span></button>`;
  }).join("");
  const announcement = document.querySelector("#promo-announcement");
  let active = 0;
  let timer;
  let progressAnimation;
  let pointerInteracting = false;
  let manualScroll = false;
  const pauseButton = document.querySelector("#promo-pause");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let paused = reducedMotion.matches;
  const updatePauseButton = () => {
    pauseButton.dataset.paused = String(paused);
    pauseButton.setAttribute("aria-label", paused ? "继续轮播" : "暂停轮播");
    pauseButton.setAttribute("aria-pressed", String(paused));
  };
  const goTo = (index) => {
    if (!track.clientWidth) return;
    manualScroll = false;
    active = (index + slides.length) % slides.length;
    track.scrollTo({ left: active * track.clientWidth, behavior: reducedMotion.matches ? "instant" : "smooth" });
  };
  const restartProgress = () => {
    progressAnimation?.cancel();
    progressAnimation = null;
    if (reducedMotion.matches) return;
    const progress = dots.children[active]?.querySelector(".promo-tab-fill");
    progressAnimation = progress?.animate?.(
      [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
      { duration: 3000, easing: "linear", fill: "forwards" });
  };
  const stop = () => {
    window.clearInterval(timer);
    progressAnimation?.cancel();
    progressAnimation = null;
  };
  const start = () => {
    stop();
    // Keep focused slide content stable for keyboard users. Pointer focus and
    // the navigation controls must not prevent playback, especially Resume.
    const keyboardReading = track.contains(document.activeElement) && document.activeElement.matches(":focus-visible");
    if (!paused && !pointerInteracting && !document.hidden && state.mode === "home" && !keyboardReading) {
      restartProgress();
      timer = window.setInterval(() => {
        goTo(active + 1);
        restartProgress();
      }, 3000);
    }
  };
  const selectSlide = (index) => {
    goTo(index);
    start();
    if (announcement) announcement.textContent = `${titles[active]}，第 ${active + 1} 条，共 ${slides.length} 条`;
  };
  carousel.addEventListener("pointerdown", () => {
    pointerInteracting = true;
    manualScroll = true;
    stop();
  }, { passive: true });
  const endPointerInteraction = () => {
    if (!pointerInteracting) return;
    pointerInteracting = false;
    start();
  };
  document.addEventListener("pointerup", endPointerInteraction, { passive: true });
  document.addEventListener("pointercancel", endPointerInteraction, { passive: true });
  track.addEventListener("wheel", () => {
    manualScroll = true;
    start();
  }, { passive: true });
  document.querySelector("#promo-prev").addEventListener("click", () => selectSlide(active - 1));
  document.querySelector("#promo-next").addEventListener("click", () => selectSlide(active + 1));
  pauseButton.addEventListener("click", () => {
    paused = !paused;
    updatePauseButton();
    start();
  });
  dots.addEventListener("click", (event) => {
    const button = event.target.closest("[data-slide]");
    if (button) selectSlide(Number(button.dataset.slide));
  });
  track.addEventListener("scroll", () => {
    if (!track.clientWidth) return;
    active = Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
    [...dots.children].forEach((dot, i) => dot.setAttribute("aria-current", String(i === active)));
    slides.forEach((slide, i) => { slide.inert = i !== active; });
    if (manualScroll) start();
  }, { passive: true });
  track.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    selectSlide(active + (event.key === "ArrowLeft" ? -1 : 1));
  });
  carousel.addEventListener("focusin", start);
  carousel.addEventListener("focusout", () => window.setTimeout(start, 0));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pointerInteracting = false;
    start();
  });
  window.addEventListener("resize", () => {
    if (track.clientWidth) track.scrollTo({ left: active * track.clientWidth, behavior: "instant" });
  });
  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches) paused = true;
    updatePauseButton();
    start();
  });
  carousel.addEventListener("homevisibility", start);
  slides.forEach((slide, i) => { slide.inert = i !== 0; });
  updatePauseButton();
  start();
}

async function loadCompetitionOptions() {
  const options = await dataProvider.competitionOptions();
  competitionOptions = options || { languages: [], groups: [], subjectsByEdition: {} };
  fillSelect(scopeSelect, "省赛 / 国赛", options.scopes || [], true);
  fillSelect(editionSelect, "全部届次", options.editions || [], true);
  editionSelect.value = String(DEFAULT_PERSON_EDITIONS[0]);
  fillLanguageSelect(personLanguageSelect);
  fillLanguageSelect(globalLanguageSelect);
  renderPersonEditionOptions();
  renderPersonGroupOptions();
  syncSubjectControls();
  provinceOptions = options.provinces || [];
  initHomeCompetitionOptions();
  syncProvinceControl();
}

function fillSelect(select, emptyLabel, values, objectValues = false) {
  select.innerHTML = `<option value="">${escapeHtml(emptyLabel)}</option>`;
  for (const item of values) {
    const value = objectValues ? item.value : item;
    const label = objectValues ? item.label : item;
    select.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`);
  }
}

function setCompetitionSelection(select, value, available, label) {
  const selected = filterValues(value).filter((item) => available.map(String).includes(item));
  select.querySelector("option[data-multiple]")?.remove();
  if (selected.length > 1) {
    const option = document.createElement("option");
    option.value = selected.join(",");
    option.textContent = label || selected.join("、");
    option.dataset.multiple = "true";
    select.append(option);
  }
  select.value = selected.join(",");
}

function availablePersonEditions() {
  return (competitionOptions.editions?.length ? competitionOptions.editions :
    [...DEFAULT_PERSON_EDITIONS].reverse().map((value) => ({ value, label: `第 ${value} 届` })))
    .map((item) => Number(item.value));
}

function syncPersonEditionButton() {
  const all = availablePersonEditions();
  const label = personEditions.length === all.length ? "全部届数" : personEditions.length ?
    `届数：第 ${personEditions.join("、")} 届` : "选择比赛届数";
  personEditionButton.querySelector("span").textContent = label;
  personEditionButton.title = label;
  personEditionButton.setAttribute("aria-invalid", String(!personEditions.length));
  for (const input of personEditionOptions.querySelectorAll("input")) {
    input.checked = personEditions.includes(Number(input.value));
  }
  personFilterHelp.textContent = personEditions.length ? "按赛段、组别、名次排序；个人详情展示当前语言的历届记录。" : "请至少选择一届比赛。";
  personFilterHelp.classList.toggle("is-invalid", !personEditions.length);
}

function renderPersonEditionOptions() {
  personEditionOptions.innerHTML = availablePersonEditions().map((edition) =>
    `<label><input type="checkbox" value="${edition}" ${personEditions.includes(edition) ? "checked" : ""}><span>第 ${edition} 届</span></label>`).join("");
  syncPersonEditionButton();
}

function closePersonEditionMenu() {
  personEditionMenu.hidden = true;
  personEditionButton.setAttribute("aria-expanded", "false");
}

function availablePersonGroups() {
  const entries = personEditions.map((edition) => competitionOptions.subjectsByEdition?.[edition]).filter(Boolean);
  return entries.length ? [...new Set(entries.flatMap((item) => item.groups || []))] : competitionOptions.groups || [];
}

function syncPersonGroupButton() {
  const label = personGroups === null ? "全部组别" : personGroups.length === 1 ? personGroups[0] :
    personGroups.length ? `已选 ${personGroups.length} 个组别` : "请选择组别";
  personGroupButton.querySelector("span").textContent = label;
  personGroupButton.title = label;
  personGroupButton.setAttribute("aria-invalid", String(personGroups !== null && !personGroups.length));
  for (const input of personGroupOptions.querySelectorAll("input")) {
    input.checked = personGroups === null || personGroups.includes(input.value);
  }
}

function renderPersonGroupOptions() {
  const groups = availablePersonGroups();
  if (personGroups !== null) personGroups = personGroups.filter((group) => groups.includes(group));
  personGroupOptions.innerHTML = groups.map((group) =>
    `<label><input type="checkbox" value="${escapeHtml(group)}"><span>${escapeHtml(group)}</span></label>`).join("");
  syncPersonGroupButton();
}

function closePersonGroupMenu() {
  personGroupMenu.hidden = true;
  personGroupButton.setAttribute("aria-expanded", "false");
}

function positionPersonGroupMenu() {
  if (personGroupMenu.hidden) return;
  const rect = personGroupButton.getBoundingClientRect();
  const width = Math.min(380, window.innerWidth - 24);
  const height = Math.min(360, window.innerHeight - 24);
  const below = window.innerHeight - rect.bottom - 12;
  const top = below < height && rect.top > below ? Math.max(12, rect.top - height - 6) : rect.bottom + 6;
  Object.assign(personGroupMenu.style, {
    width: `${width}px`, left: `${Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))}px`,
    top: `${top}px`, maxHeight: `${Math.min(height, window.innerHeight - top - 12)}px`,
  });
}

function positionPersonEditionMenu() {
  if (personEditionMenu.hidden) return;
  const rect = personEditionButton.getBoundingClientRect();
  const width = Math.min(380, Math.max(rect.width, 290), window.innerWidth - 24);
  const height = Math.min(390, window.innerHeight - 24);
  const below = window.innerHeight - rect.bottom - 12;
  const top = below < height && rect.top > below ? Math.max(12, rect.top - height - 6) : rect.bottom + 6;
  personEditionMenu.style.width = `${width}px`;
  personEditionMenu.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))}px`;
  personEditionMenu.style.top = `${top}px`;
  personEditionMenu.style.maxHeight = `${Math.min(height, window.innerHeight - top - 12)}px`;
}

function syncSubjectControls() {
  const selectedEditions = filterValues(editionSelect.value);
  const editionSubjects = selectedEditions.map((edition) => competitionOptions.subjectsByEdition?.[edition]).filter(Boolean);
  const languages = editionSubjects.length ? [...new Set(editionSubjects.flatMap((item) => item.languages || []))] : competitionOptions.languages || [];
  const groups = editionSubjects.length ? [...new Set(editionSubjects.flatMap((item) => item.groups || []))] : competitionOptions.groups || [];
  const languageValue = languageSelect.value;
  const groupValue = groupSelect.value;
  fillLanguageSelect(languageSelect);
  fillSelect(groupSelect, "全部组别", groups);
  languageSelect.value = personLanguage(languageValue);
  setCompetitionSelection(groupSelect, groupValue, groups);
}

function renderProvinceMenu() {
  if (provinceCombo.dataset.disabled === "true") {
    hideProvinceMenu();
    return;
  }
  const query = provinceSearch.value;
  const matches = provinceOptions
    .map((option) => ({ option, score: provinceScore(option, query) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || Number(b.option.total || 0) - Number(a.option.total || 0) || a.option.label.localeCompare(b.option.label, "zh-CN"))
    .slice(0, 20);
  if (!matches.length) {
    provinceMenu.innerHTML = `<div class="combo-empty">没有匹配省份</div>`;
    showProvinceMenu();
    return;
  }
  provinceMenu.innerHTML = matches
    .map(({ option }) => `<button class="combo-option" type="button" data-value="${escapeHtml(option.value)}">
      <span>${escapeHtml(option.label)}</span>
      <small>${formatInt(option.total)} 条</small>
    </button>`)
    .join("");
  showProvinceMenu();
}

function renderPersonProvinceMenu() {
  const query = personProvinceSearch.value;
  const matches = provinceOptions
    .map((option) => ({ option, score: provinceScore(option, query) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || Number(b.option.total || 0) - Number(a.option.total || 0) || a.option.label.localeCompare(b.option.label, "zh-CN"))
    .slice(0, 20);
  if (!matches.length) {
    personProvinceMenu.innerHTML = `<div class="combo-empty">没有匹配省份</div>`;
    showPersonProvinceMenu();
    return;
  }
  personProvinceMenu.innerHTML = matches
    .map(({ option }) => `<button class="combo-option" type="button" data-value="${escapeHtml(option.value)}">
      <span>${escapeHtml(option.label)}</span>
      <small>${formatInt(option.total)} 条</small>
    </button>`)
    .join("");
  showPersonProvinceMenu();
}

function selectPersonProvince(value) {
  const option = provinceOptions.find((item) => item.value === value);
  personProvinceValue.value = option ? option.value : "";
  personProvinceSearch.value = option ? option.label : "";
  hidePersonProvinceMenu();
}

function selectProvince(value) {
  const option = provinceOptions.find((item) => item.value === value);
  provinceValue.value = option ? option.value : "";
  provinceSearch.value = option ? option.label : "";
  provinceMenu.hidden = true;
  provinceSearch.classList.toggle("is-invalid", scopeSelect.value === "provincial" && !provinceValue.value);
}

function positionProvinceMenu() {
  positionComboMenu(provinceSearch, provinceMenu);
}

function positionPersonProvinceMenu() {
  positionComboMenu(personProvinceSearch, personProvinceMenu);
}

function positionComboMenu(input, menu) {
  if (menu.hidden) return;
  const rect = input.getBoundingClientRect();
  const margin = 12;
  const viewportHeight = window.visualViewport?.height || window.innerHeight;
  const viewportWidth = window.visualViewport?.width || window.innerWidth;
  const top = Math.max(margin, Math.min(rect.bottom + 6, viewportHeight - margin - 80));
  const width = Math.max(220, Math.min(rect.width, window.innerWidth - margin * 2));
  const left = Math.min(Math.max(margin, rect.left), viewportWidth - width - margin);
  const availableBelow = viewportHeight - top - margin;
  const maxHeight = Math.max(96, Math.min(280, availableBelow));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  menu.style.width = `${width}px`;
  menu.style.maxHeight = `${maxHeight}px`;
}

function scheduleProvinceMenuPosition() {
  if ((provinceMenu.hidden && personProvinceMenu.hidden && personEditionMenu.hidden) || provinceMenuFrame) return;
  provinceMenuFrame = window.requestAnimationFrame(() => {
    provinceMenuFrame = 0;
    positionProvinceMenu();
    positionPersonProvinceMenu();
    positionPersonEditionMenu();
  });
}

function showProvinceMenu() {
  provinceMenu.hidden = false;
  positionProvinceMenu();
}

function hideProvinceMenu() {
  provinceMenu.hidden = true;
  provinceMenu.removeAttribute("style");
}

function showPersonProvinceMenu() {
  personProvinceMenu.hidden = false;
  positionPersonProvinceMenu();
}

function hidePersonProvinceMenu() {
  personProvinceMenu.hidden = true;
  personProvinceMenu.removeAttribute("style");
}

function commitPersonProvinceText({ allowFirst = true } = {}) {
  const query = textTokens(personProvinceSearch.value);
  if (!query) {
    selectPersonProvince("");
    return true;
  }
  const exact = provinceOptions.find((option) => textTokens(option.label) === query || textTokens(option.value) === query);
  if (exact) {
    selectPersonProvince(exact.value);
    return true;
  }
  if (!allowFirst) return false;
  const first = personProvinceMenu.querySelector(".combo-option");
  if (first) {
    selectPersonProvince(first.dataset.value);
    return true;
  }
  return false;
}

function commitProvinceText({ allowFirst = true } = {}) {
  if (provinceCombo.dataset.disabled === "true") return false;
  const query = textTokens(provinceSearch.value);
  if (!query) return false;
  const exact = provinceOptions.find((option) => textTokens(option.label) === query || textTokens(option.value) === query);
  if (exact) {
    selectProvince(exact.value);
    return true;
  }
  if (!allowFirst) return false;
  const first = provinceMenu.querySelector(".combo-option");
  if (first) {
    selectProvince(first.dataset.value);
    return true;
  }
  return false;
}

function clearProvince() {
  provinceValue.value = "";
  provinceSearch.value = "";
  hideProvinceMenu();
}

function syncProvinceControl() {
  const isProvincial = scopeSelect.value === "provincial";
  provinceCombo.dataset.disabled = isProvincial ? "false" : "true";
  provinceSearch.disabled = !isProvincial;
  provinceSearch.placeholder = isProvincial ? "省份：输入中文 / 拼音 / 首字母" : scopeSelect.value ? "国赛无需选择省份" : "先选择省赛";
  if (!isProvincial) {
    clearProvince();
    provinceSearch.classList.remove("is-invalid");
  }
}

function navigate(mode, push = true) {
  state.mode = mode;
  closePersonEditionMenu();
  closePersonGroupMenu();
  homeCompetitionPicker.open = false;
  document.querySelector("#home-promo").dispatchEvent(new Event("homevisibility"));
  updateNav(mode);
  hideOtherSearchPagination(mode);
  if (mode === "home") {
    showOnly("home");
  } else if (mode === "school") {
    showOnly("school");
    runSchoolSearch(false);
  } else {
    showOnly("search");
    const isCompetition = mode === "competition";
    document.querySelector("#search-title").textContent = isCompetition ? "比赛查询" : "选手查询";
    personControls.hidden = isCompetition;
    personTableWrap.hidden = isCompetition;
    competitionControls.hidden = !isCompetition;
    competitionTableWrap.hidden = !isCompetition;
    if (isCompetition) {
      runCompetitionSearch(false);
    } else {
      runSearch(false);
    }
  }
  if (push) {
    history.pushState({ view: "main", mode }, "", urlForMode(mode));
  }
}

function personSearchParams(page = currentPage("person")) {
  const params = new URLSearchParams();
  params.set("mode", "person");
  if (qInput.value.trim()) params.set("q", qInput.value.trim());
  if (schoolInput.value.trim()) params.set("school", schoolInput.value.trim());
  if (personProvinceValue.value) params.set("province", personProvinceValue.value);
  params.set("editions", personEditions.length === availablePersonEditions().length ? "all" : personEditions.join(","));
  params.set("language", personLanguage(personLanguageSelect.value));
  if (personGroups !== null) params.set("group", personGroups.join(","));
  addPageToUrl(params, page);
  return params;
}

async function runSearch(push = true) {
  state.mode = "person";
  state.q = qInput.value.trim();
  state.school = schoolInput.value.trim();
  syncSearchInputKey("person");
  const page = currentPage("person");
  const params = personSearchParams(page);
  if (!personEditions.length || (personGroups !== null && !personGroups.length)) {
    activeSearchRequestKeys.person = "";
    lastCompletedSearchRequestKeys.person = "";
    resultsBody.innerHTML = "";
    setEmpty(personTableWrap, emptyState, !personEditions.length ? "请至少选择一届比赛" : "请至少选择一个组别");
    hidePagination("person");
    pushSearchUrl("person", params, push);
    return;
  }
  const requestKey = searchRequestKey("person", params, page);
  if (activeSearchRequestKeys.person === requestKey ||
      (!activeSearchRequestKeys.person && lastCompletedSearchRequestKeys.person === requestKey)) {
    restoreCachedPagination("person");
    return;
  }
  if (!reserveQuerySlot()) {
    setEmpty(personTableWrap, emptyState, "请求太频繁，请稍后再试");
    hidePagination("person");
    return;
  }
  markSearchRequestStarted("person", requestKey);
  resultsBody.innerHTML = "";
  setEmpty(personTableWrap, emptyState, "加载中");
  hidePagination("person");
  let completed = false;
  try {
    const payload = await dataProvider.search(apiParams(params, page), page);
    if (activeSearchRequestKeys.person !== requestKey || state.mode !== "person") return;
    if (!ensurePageInRange("person", payload.total, runSearch)) return;
    renderResults(payload.items || [], (page - 1) * PAGE_SIZE);
    updatePagination("person", payload.total);
    pushSearchUrl("person", params, push);
    completed = true;
  } catch (error) {
    if (activeSearchRequestKeys.person !== requestKey || state.mode !== "person") return;
    setEmpty(personTableWrap, emptyState, error.status === 429 ? "请求太频繁，请稍后再试" : "查询失败");
    hidePagination("person");
  } finally {
    markSearchRequestFinished("person", requestKey, completed);
  }
}

function personRankCells(item) {
  return `<td>${escapeHtml(item.group || "—")}</td><td>${escapeHtml(item.rankingStage || "—")}</td><td>${Number(item.bestRank || 0) || "—"}</td>`;
}

function renderResults(items, offset = 0) {
  resultsBody.innerHTML = "";
  if (!items.length) {
    setEmpty(personTableWrap, emptyState, "没有匹配结果");
    return;
  }
  clearEmpty(personTableWrap);
  resultsBody.innerHTML = items
    .map((item, index) => {
      const cells = columns.map(([key]) => `<td>${Number(item[key] || 0)}</td>`).join("");
      return `<tr>
        <td>${offset + index + 1}</td>
        <td><a href="${personUrl(item.id)}" data-person="${escapeHtml(item.id)}">${nameWithBadges(item)}</a></td>
        <td>${escapeHtml(item.school)}</td>
        ${personRankCells(item)}
        ${cells}
      </tr>`;
    })
    .join("");
}

function competitionSearchParams(page = currentPage("competition")) {
  const params = new URLSearchParams();
  params.set("mode", "competition");
  if (scopeSelect.value) params.set("scope", scopeSelect.value);
  if (scopeSelect.value === "provincial" && provinceValue.value) params.set("province", provinceValue.value);
  params.set("edition", editionSelect.value || "all");
  params.set("language", personLanguage(languageSelect.value));
  if (groupSelect.value) params.set("group", groupSelect.value);
  if (competitionSchool.value.trim()) params.set("school", competitionSchool.value.trim());
  if (competitionKeyword.value.trim()) params.set("q", competitionKeyword.value.trim());
  addPageToUrl(params, page);
  return params;
}

async function runCompetitionSearch(push = true) {
  state.mode = "competition";
  syncSearchInputKey("competition");
  const page = currentPage("competition");
  const params = competitionSearchParams(page);
  const requestKey = searchRequestKey("competition", params, page);
  if (isRepeatedSearchRequest("competition", requestKey)) {
    restoreCachedPagination("competition");
    return;
  }
  competitionBody.innerHTML = "";
  const validationMessage = competitionValidationMessage();
  if (validationMessage) {
    setEmpty(competitionTableWrap, competitionEmpty, validationMessage);
    hidePagination("competition");
    if (push) {
      history.pushState({ view: "main", mode: "competition" }, "", `/?${params.toString()}`);
    }
    return;
  }
  if (!reserveQuerySlot()) {
    setEmpty(competitionTableWrap, competitionEmpty, "请求太频繁，请稍后再试");
    hidePagination("competition");
    return;
  }
  markSearchRequestStarted("competition", requestKey);
  setEmpty(competitionTableWrap, competitionEmpty, "加载中");
  hidePagination("competition");
  let completed = false;
  try {
    const payload = await dataProvider.competition(apiParams(params, page), page);
    if (activeSearchRequestKeys.competition !== requestKey || state.mode !== "competition") return;
    if (!ensurePageInRange("competition", payload.total, runCompetitionSearch)) return;
    renderCompetition(payload.items || []);
    updatePagination("competition", payload.total);
    pushSearchUrl("competition", params, push);
    completed = true;
  } catch (error) {
    setEmpty(competitionTableWrap, competitionEmpty, error.status === 429 ? "请求太频繁，请稍后再试" : "查询失败");
    hidePagination("competition");
  } finally {
    markSearchRequestFinished("competition", requestKey, completed);
  }
}

function competitionValidationMessage() {
  scopeSelect.classList.toggle("is-invalid", !scopeSelect.value);
  provinceSearch.classList.toggle("is-invalid", scopeSelect.value === "provincial" && !provinceValue.value);
  if (!scopeSelect.value) {
    return "请先选择省赛或国赛";
  }
  if (scopeSelect.value === "provincial" && !provinceValue.value) {
    return "查询省赛名单时必须先选择省份";
  }
  return "";
}

function renderCompetition(items) {
  competitionBody.innerHTML = "";
  if (!items.length) {
    setEmpty(competitionTableWrap, competitionEmpty, "没有匹配结果");
    return;
  }
  clearEmpty(competitionTableWrap);
  competitionBody.innerHTML = items
    .map((item) => `<tr>
      <td>${escapeHtml(item.editionLabel)}</td>
      <td>${escapeHtml(item.stage)}</td>
      <td>${escapeHtml(item.region || item.province)}</td>
      <td>${Number(item.rank || 0)}</td>
      <td><a href="${schoolUrl(item.school)}" data-school="${escapeHtml(item.school)}">${escapeHtml(item.school)}</a></td>
      <td><a href="${personUrl(item.contestantId)}" data-person="${escapeHtml(item.contestantId)}">${nameWithBadges(item)}</a></td>
      <td>${escapeHtml(item.subject)}</td>
      <td>${escapeHtml(item.award)}</td>
    </tr>`)
    .join("");
}

async function runSchoolSearch(push = true) {
  state.mode = "school";
  const page = currentPage("school");
  const params = new URLSearchParams();
  params.set("mode", "school");
  params.set("language", selectedLanguage);
  const q = schoolRankInput.value.trim();
  syncSearchInputKey("school");
  if (q) params.set("q", q);
  addPageToUrl(params, page);
  const requestKey = searchRequestKey("school", params, page);
  if (isRepeatedSearchRequest("school", requestKey)) {
    restoreCachedPagination("school");
    return;
  }
  markSearchRequestStarted("school", requestKey);
  schoolBody.innerHTML = "";
  setEmpty(schoolTableWrap, schoolEmpty, "加载中");
  hidePagination("school");
  let completed = false;
  try {
    const payload = await dataProvider.schools(apiParams(params, page), page);
    if (activeSearchRequestKeys.school !== requestKey || state.mode !== "school") return;
    if (!ensurePageInRange("school", payload.total, runSchoolSearch)) return;
    renderSchools(payload.items || [], (page - 1) * PAGE_SIZE);
    updatePagination("school", payload.total);
    pushSearchUrl("school", params, push);
    completed = true;
  } catch {
    setEmpty(schoolTableWrap, schoolEmpty, "查询失败");
    hidePagination("school");
  } finally {
    markSearchRequestFinished("school", requestKey, completed);
  }
}

function renderSchools(items, offset = 0) {
  schoolBody.innerHTML = "";
  if (!items.length) {
    setEmpty(schoolTableWrap, schoolEmpty, "没有匹配结果");
    return;
  }
  clearEmpty(schoolTableWrap);
  schoolBody.innerHTML = items
    .map((item, index) => {
      const cells = columns.map(([key]) => `<td>${Number(item[key] || 0)}</td>`).join("");
      return `<tr>
        <td>${offset + index + 1}</td>
        <td><a href="${schoolUrl(item.school)}" data-school="${escapeHtml(item.school)}">${escapeHtml(item.school)}</a></td>
        <td>${escapeHtml(item.provincialBestRank || "—")}</td>
        <td>${escapeHtml(item.nationalBestRank || "—")}</td>
        ${cells}
      </tr>`;
    })
    .join("");
}

async function showDetail(id, push = true) {
  const requestVersion = ++detailRequestVersion;
  state.currentPersonId = id;
  const returnTo = push ? currentRouteTarget() : null;
  detailReturnTarget = returnTo || (!push ? detailReturnTarget : null);
  updateNav("person");
  showOnly("detail");
  document.querySelector("#detail-name").textContent = "";
  document.querySelector("#detail-school").textContent = "";
  document.querySelector("#detail-stats").innerHTML = "";
  document.querySelector("#detail-body").innerHTML = "";
  try {
    const payload = await dataProvider.contestant(id, selectedLanguage);
    if (requestVersion !== detailRequestVersion || views.detail.hidden) return;
    renderDetail(payload);
    if (push) {
      history.pushState({ view: "detail", id, returnTo }, "", personUrl(id));
    }
  } catch {
    document.querySelector("#detail-name").textContent = "未找到";
  }
}

function renderDetail(payload) {
  const person = payload.contestant;
  document.querySelector("#detail-name").innerHTML = nameWithBadges(person);
  document.querySelector("#detail-school").textContent = person.school;
  document.querySelector("#detail-stats").innerHTML = columns
    .map(([key, label]) => `<div class="stat-cell"><div><strong>${Number(person[key] || 0)}</strong><span>${label}</span></div></div>`)
    .join("");
  document.querySelector("#detail-body").innerHTML = payload.records
    .map((record) => `<tr>
      <td>${escapeHtml(record.editionLabel)}</td>
      <td>${escapeHtml(record.stage)}</td>
      <td>${escapeHtml(record.region || record.province)}</td>
      <td>${Number(record.rank || 0)}</td>
      <td>${escapeHtml(record.subject)}</td>
      <td>${escapeHtml(record.award)}</td>
    </tr>`)
    .join("");
}

async function showSchoolDetail(school, push = true) {
  const requestVersion = ++detailRequestVersion;
  state.currentSchool = school;
  updateNav("school");
  showOnly("schoolDetail");
  hideOtherSearchPagination("schoolDetail");
  schoolDetailName.textContent = school;
  schoolDetailMeta.textContent = "";
  schoolDetailStats.innerHTML = "";
  schoolDetailBody.innerHTML = "";
  setEmpty(schoolDetailTableWrap, schoolDetailEmpty, "加载中");
  hidePagination("schoolDetail");
  const page = currentPage("schoolDetail");
  try {
    const payload = await dataProvider.schoolDetail(school, page, selectedLanguage);
    if (requestVersion !== detailRequestVersion || views.schoolDetail.hidden) return;
    if (!ensurePageInRange("schoolDetail", payload.total, () => showSchoolDetail(school, false))) return;
    renderSchoolDetail(payload, (page - 1) * PAGE_SIZE);
    updatePagination("schoolDetail", payload.total);
    if (push) {
      const url = schoolUrl(payload.school.school);
      history.pushState({ view: "schoolDetail", school: payload.school.school }, "", page > 1 ? `${url}&page=${page}` : url);
    }
  } catch {
    schoolDetailName.textContent = "未找到";
    setEmpty(schoolDetailTableWrap, schoolDetailEmpty, "没有找到这所学校");
    hidePagination("schoolDetail");
  }
}

function renderSchoolDetail(payload, offset = 0) {
  const school = payload.school;
  schoolDetailName.textContent = school.school;
  schoolDetailMeta.textContent = `${formatInt(school.contestantCount)} 位选手 · ${formatInt(school.recordCount)} 条记录 · 省赛最高 ${school.provincialBestRank || "—"} · 国赛最高 ${school.nationalBestRank || "—"}`;
  schoolDetailStats.innerHTML = columns
    .map(([key, label]) => `<div class="stat-cell"><div><strong>${Number(school[key] || 0)}</strong><span>${label}</span></div></div>`)
    .join("");
  if (!payload.items.length) {
    setEmpty(schoolDetailTableWrap, schoolDetailEmpty, "暂无选手数据");
    return;
  }
  clearEmpty(schoolDetailTableWrap);
  schoolDetailBody.innerHTML = payload.items
    .map((item, index) => {
      const cells = columns.map(([key]) => `<td>${Number(item[key] || 0)}</td>`).join("");
      return `<tr>
        <td>${offset + index + 1}</td>
        <td><a href="${personUrl(item.id)}" data-person="${escapeHtml(item.id)}">${nameWithBadges(item)}</a></td>
        ${personRankCells(item)}
        ${cells}
      </tr>`;
    })
    .join("");
}

function reserveQuerySlot() {
  const now = Date.now();
  recentQueryTimes = recentQueryTimes.filter((seenAt) => now - seenAt < QUERY_RATE_WINDOW_MS);
  if (recentQueryTimes.length >= QUERY_RATE_MAX_REQUESTS) {
    return false;
  }
  recentQueryTimes.push(now);
  return true;
}

function hydrateFromUrl() {
  const routeParams = new URLSearchParams(window.location.search);
  syncLanguage(routeParams.get("language"));
  const path = window.location.pathname;
  if (path.startsWith("/contestants/")) {
    detailReturnTarget = history.state?.returnTo || null;
    showDetail(decodeURIComponent(path.split("/").pop()), false);
    return;
  }
  if (path.startsWith("/schools/")) {
    detailReturnTarget = null;
    state.schoolDetailPage = parsePage(new URLSearchParams(window.location.search).get("page"));
    showSchoolDetail(decodeURIComponent(path.split("/").pop()), false);
    return;
  }
  detailReturnTarget = null;
  const params = new URLSearchParams(window.location.search);
  const mode = ["home", "competition", "person", "school"].includes(params.get("mode")) ? params.get("mode") : "home";
  const page = parsePage(params.get("page"));
  state.personPage = mode === "person" ? page : 1;
  state.competitionPage = mode === "competition" ? page : 1;
  state.schoolPage = mode === "school" ? page : 1;
  qInput.value = params.get("q") || "";
  schoolInput.value = params.get("school") || "";
  selectPersonProvince(mode === "person" ? params.get("province") || "" : "");
  personEditions = (parsePersonEditions(mode === "person" ? params : new URLSearchParams()) || availablePersonEditions())
    .filter((edition) => availablePersonEditions().includes(edition));
  personLanguageSelect.value = selectedLanguage;
  personGroups = mode === "person" ? parsePersonGroups(params) : null;
  syncPersonEditionButton();
  renderPersonGroupOptions();
  scopeSelect.value = params.get("scope") || "";
  syncProvinceControl();
  if (scopeSelect.value === "provincial") {
    selectProvince(params.get("province") || "", false);
  }
  const editionValue = params.has("edition") ? params.get("edition") : String(DEFAULT_PERSON_EDITIONS[0]);
  const selectedEditions = filterValues(editionValue);
  setCompetitionSelection(editionSelect, editionValue, availablePersonEditions(), `第 ${selectedEditions.join("、")} 届`);
  syncSubjectControls();
  languageSelect.value = selectedLanguage;
  setCompetitionSelection(groupSelect, params.get("group"), competitionOptions.groups || []);
  competitionSchool.value = params.get("school") || "";
  competitionKeyword.value = mode === "competition" ? params.get("q") || "" : "";
  schoolRankInput.value = mode === "school" ? params.get("q") || "" : "";
  navigate(mode, false);
}

homePersonForm.addEventListener("submit", (event) => {
  event.preventDefault();
  openHomeQuery("person", { q: document.querySelector("#home-person-input").value });
});
homeSchoolForm.addEventListener("submit", (event) => {
  event.preventDefault();
  openHomeQuery("school", { q: document.querySelector("#home-school-input").value });
});
homeScope.addEventListener("change", () => {
  const provincial = homeScope.value === "provincial";
  homeProvince.hidden = !provincial;
  homeProvince.disabled = !provincial;
  homeProvince.required = provincial;
});
homeCompetitionPicker.addEventListener("toggle", positionHomeCompetitionMenu);
window.addEventListener("resize", positionHomeCompetitionMenu);
window.addEventListener("scroll", positionHomeCompetitionMenu, true);
homeCompetitionForm.addEventListener("change", (event) => {
  const input = event.target;
  if (!input.matches('input[type="checkbox"], input[type="radio"]')) return;
  if (input.name === "language") { syncLanguage(input.value); return; }
  if (input.name === "group") {
    const choices = [...homeCompetitionForm.querySelectorAll(`input[name="${input.name}"]`)];
    if (input.checked) choices.filter((choice) => input.value ? !choice.value : choice.value).forEach((choice) => { choice.checked = false; });
    if (!choices.some((choice) => choice.checked)) choices.find((choice) => !choice.value).checked = true;
  }
  syncHomeCompetitionSummary();
});
homeCompetitionForm.addEventListener("click", (event) => {
  const shortcut = event.target.closest("[data-home-editions]");
  if (!shortcut) return;
  for (const input of homeCompetitionForm.querySelectorAll('input[name="edition"]')) {
    const editions = shortcut.dataset.homeEditions === "recent" ? RECENT_PERSON_EDITIONS : DEFAULT_PERSON_EDITIONS;
    input.checked = shortcut.dataset.homeEditions === "all" || editions.includes(Number(input.value));
  }
  syncHomeCompetitionSummary();
});
document.querySelector("#home-competition-done").addEventListener("click", () => {
  if (!homeCheckedValues("edition").length) return;
  homeCompetitionPicker.open = false;
  homeCompetitionPicker.querySelector("summary").focus();
});
homeCompetitionForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const editions = homeCheckedValues("edition");
  if (!editions.length) {
    homeCompetitionPicker.open = true;
    syncHomeCompetitionSummary();
    return;
  }
  openHomeQuery("competition", {
    scope: homeScope.value, province: homeScope.value === "provincial" ? homeProvince.value : "",
    edition: editions, language: homeCheckedValues("language").filter(Boolean), group: homeCheckedValues("group").filter(Boolean),
  });
});
document.addEventListener("click", (event) => {
  if (!homeCompetitionPicker.contains(event.target)) homeCompetitionPicker.open = false;
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && homeCompetitionPicker.open) {
    homeCompetitionPicker.open = false;
    homeCompetitionPicker.querySelector("summary").focus();
  }
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  closePersonEditionMenu();
  closePersonGroupMenu();
  if (state.mode === "competition") {
    resetPage("competition");
    runCompetitionSearch();
  } else {
    resetPage("person");
    runSearch();
  }
});

schoolForm.addEventListener("submit", (event) => {
  event.preventDefault();
  resetPage("school");
  runSchoolSearch();
});

navLinks.forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    resetPage(link.dataset.mode);
    navigate(link.dataset.mode);
  });
});

jumpButtons.forEach((button) => {
  button.addEventListener("click", () => {
    resetPage(button.dataset.jump);
    navigate(button.dataset.jump);
  });
});

homeLink.addEventListener("click", (event) => {
  event.preventDefault();
  navigate("home");
});

themeToggle?.addEventListener("click", () => {
  const currentTheme = normalizeTheme(document.documentElement.dataset.theme);
  setTheme(currentTheme === "dark" ? "light" : "dark", true);
});
personEditionButton.addEventListener("click", () => {
  closePersonGroupMenu();
  personEditionMenu.hidden = !personEditionMenu.hidden;
  personEditionButton.setAttribute("aria-expanded", String(!personEditionMenu.hidden));
  positionPersonEditionMenu();
});
personEditionOptions.addEventListener("change", () => {
  personEditions = [...personEditionOptions.querySelectorAll("input:checked")].map((input) => Number(input.value)).sort((a, b) => a - b);
  resetPage("person");
  syncPersonEditionButton();
  renderPersonGroupOptions();
});
personEditionMenu.addEventListener("click", (event) => {
  const action = event.target.closest("[data-editions]")?.dataset.editions;
  if (!action) return;
  if (action === "apply") {
    closePersonEditionMenu();
    resetPage("person");
    runSearch();
    personEditionButton.focus();
    return;
  }
  personEditions = action === "all" ? availablePersonEditions().sort((a, b) => a - b) :
    action === "recent" ? RECENT_PERSON_EDITIONS.filter((edition) => availablePersonEditions().includes(edition)) :
    action === "latest" ? [...DEFAULT_PERSON_EDITIONS] : [];
  resetPage("person");
  syncPersonEditionButton();
  renderPersonGroupOptions();
});
personEditionMenu.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closePersonEditionMenu();
    personEditionButton.focus();
  }
});
personLanguageSelect.addEventListener("change", () => changeLanguage(personLanguageSelect.value));
globalLanguageSelect.addEventListener("change", () => changeLanguage(globalLanguageSelect.value));

personGroupButton.addEventListener("click", () => {
  closePersonEditionMenu();
  personGroupMenu.hidden = !personGroupMenu.hidden;
  personGroupButton.setAttribute("aria-expanded", String(!personGroupMenu.hidden));
  positionPersonGroupMenu();
});
personGroupOptions.addEventListener("change", () => {
  const selected = [...personGroupOptions.querySelectorAll("input:checked")].map((input) => input.value);
  personGroups = selected.length === availablePersonGroups().length ? null : selected;
  resetPage("person");
  syncPersonGroupButton();
});
personGroupMenu.addEventListener("click", (event) => {
  const action = event.target.closest("[data-person-groups]")?.dataset.personGroups;
  if (!action) return;
  if (action === "apply") {
    closePersonGroupMenu();
    resetPage("person");
    runSearch();
    personGroupButton.focus();
  } else {
    personGroups = action === "all" ? null : [];
    resetPage("person");
    syncPersonGroupButton();
  }
});
document.addEventListener("click", (event) => {
  if (!event.target.closest("#person-group-filter")) closePersonGroupMenu();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !personGroupMenu.hidden) {
    closePersonGroupMenu();
    personGroupButton.focus();
  }
});
window.addEventListener("resize", positionPersonGroupMenu);
window.addEventListener("scroll", positionPersonGroupMenu, true);
document.addEventListener("click", (event) => {
  if (!event.target.closest("#person-edition-filter")) closePersonEditionMenu();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !personEditionMenu.hidden) {
    closePersonEditionMenu();
    personEditionButton.focus();
  }
});
personProvinceSearch.addEventListener("input", () => {
  personProvinceValue.value = "";
  renderPersonProvinceMenu();
});
personProvinceSearch.addEventListener("focus", renderPersonProvinceMenu);
personProvinceSearch.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    if (commitPersonProvinceText()) form.requestSubmit();
  }
  if (event.key === "Escape") hidePersonProvinceMenu();
});
personProvinceSearch.addEventListener("blur", () => {
  window.setTimeout(() => {
    if (!personProvinceValue.value && !commitPersonProvinceText({ allowFirst: false })) {
      personProvinceSearch.value = "";
    }
    hidePersonProvinceMenu();
  }, 120);
});
personProvinceMenu.addEventListener("mousedown", (event) => {
  event.preventDefault();
});
personProvinceMenu.addEventListener("click", (event) => {
  const option = event.target.closest(".combo-option");
  if (!option) return;
  selectPersonProvince(option.dataset.value);
});
scopeSelect.addEventListener("change", () => {
  resetPage("competition");
  syncProvinceControl();
});
provinceSearch.addEventListener("input", () => {
  provinceValue.value = "";
  provinceSearch.classList.remove("is-invalid");
  renderProvinceMenu();
});
provinceSearch.addEventListener("focus", renderProvinceMenu);
provinceSearch.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    if (commitProvinceText()) form.requestSubmit();
  }
  if (event.key === "Escape") {
    hideProvinceMenu();
  }
});
provinceSearch.addEventListener("blur", () => {
  window.setTimeout(() => {
    if (!provinceValue.value && !commitProvinceText({ allowFirst: false })) {
      provinceSearch.value = "";
    }
    hideProvinceMenu();
    competitionValidationMessage();
  }, 120);
});
provinceMenu.addEventListener("mousedown", (event) => {
  event.preventDefault();
});
provinceMenu.addEventListener("click", (event) => {
  const option = event.target.closest(".combo-option");
  if (!option) return;
  selectProvince(option.dataset.value);
});
window.addEventListener("resize", scheduleProvinceMenuPosition);
window.addEventListener("scroll", scheduleProvinceMenuPosition, true);
editionSelect.addEventListener("change", () => {
  resetPage("competition");
  syncSubjectControls();
});
languageSelect.addEventListener("change", () => changeLanguage(languageSelect.value));
groupSelect.addEventListener("change", () => {
  resetPage("competition");
});
document.addEventListener("click", (event) => {
  const personLink = event.target.closest("a[data-person]");
  if (personLink) {
    event.preventDefault();
    showDetail(personLink.dataset.person);
    return;
  }
  const schoolLink = event.target.closest("a[data-school-jump]");
  if (schoolLink) {
    event.preventDefault();
    schoolRankInput.value = schoolLink.dataset.schoolJump;
    resetPage("school");
    navigate("school");
    return;
  }
  const schoolDetailLink = event.target.closest("a[data-school]");
  if (schoolDetailLink) {
    event.preventDefault();
    resetPage("schoolDetail");
    showSchoolDetail(schoolDetailLink.dataset.school);
  }
});

backButton.addEventListener("click", returnFromDetail);
schoolBackButton.addEventListener("click", () => navigate("school"));

window.addEventListener("popstate", hydrateFromUrl);

async function init() {
  initTheme();
  initHomeCarousel();
  bindPager("person");
  bindPager("competition");
  bindPager("school");
  bindPager("schoolDetail");
  try {
    dataProvider = await createDataProvider();
    await loadCompetitionOptions();
  } catch {
    competitionOptions = { languages: [], groups: [], subjectsByEdition: {} };
    provinceOptions = [];
    fillSelect(scopeSelect, "省赛 / 国赛", [], true);
    fillSelect(editionSelect, "全部届次", [], true);
    fillLanguageSelect(languageSelect);
    fillSelect(groupSelect, "全部组别", []);
    fillLanguageSelect(personLanguageSelect);
    fillLanguageSelect(globalLanguageSelect);
    renderPersonEditionOptions();
    selectPersonProvince("");
    syncProvinceControl();
  } finally {
    hydrateFromUrl();
  }
}

init();
