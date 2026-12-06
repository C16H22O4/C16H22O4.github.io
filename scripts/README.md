# 从官方 PDF 重建静态数据

学校身份采用 PDF 表格中完整校名单元格的文本，仅统一全半角和空白。母校、独立学院和校区分别保留；不进行前缀、子串、模糊匹配或历史校名合并。

解析器按表格边界读取单元格，处理页内列宽变化、跨页单元格和中英文混排。当前网站覆盖 C/C++、Java、Python 个人赛的一、二、三等奖及特等奖。第十六届国赛仍缺少来源名单。原文件中的重复获奖行按届次、阶段、赛区、学校、姓名、科目、奖项、准考证号去重。

在项目根目录执行以下命令，原始 PDF 位于工作区中的相邻文件夹。输出数据目录必须是一个尚不存在的新目录。

```powershell
python -m pip install -r scripts/requirements.txt
python scripts/pdf_awards.py "../蓝桥杯获奖名单/名单PDF" "../tmp/pdf-extraction"
python scripts/rebuild_data.py "../tmp/pdf-extraction/extracted.json.gz" "../tmp/data-next" --previous data --report reports/data-rebuild.json
python scripts/validate_data.py "../tmp/data-next" "../tmp/pdf-extraction/extracted.json.gz"
node scripts/check_frontend.cjs "../tmp/data-next"
```

`--previous` 用于保留仍然有效的学校编号和选手链接，并产生旧数据对比报告；获奖记录全部来自 PDF 提取结果。报告记录原始 PDF 的相对路径、SHA-256、逐文件获奖条数、明确记录的字形修复，以及全部存在前缀关系的学校对。

核验通过后，保留旧 `data/` 目录的备份，再用新数据目录替换它。发布新数据时同步修改 `app.js` 中的 `STATIC_DATA_VERSION` 和 `index.html`、`404.html` 的脚本版本，防止浏览器混用旧缓存。

重建流程同时生成 `data/person_filters/`，按届数、语言保存选手奖项摘要，以支持选手页多届筛选、重新计数和排序。只更新这套摘要时，可以执行 `python scripts/build_person_filters.py data`，随后执行 `node scripts/check_frontend.cjs`，与完整选手明细逐条对照验证。

其中 `presets/recent_*` 保存第 15、16、17 届的全语言及分语言排行，每片 500 位选手，包含展示所需的身份和奖项计数，查询只读取当前页所在的分片。`recent_schools/` 按学校保存这三届的奖项摘要；宽泛校名匹配超过 16 所学校时自动使用通用索引。其余届数组合沿用原有汇总。少量姓名命中先读取对应选手和明细，不扫描整个届数的摘要。

使用 `node scripts/profile_queries.cjs` 测量真实数据提供器的首查/重复查询请求数、JSON 读取字节数、选手解码次数和本地处理耗时。输出的字节数是 HTTP 压缩前的 JSON 大小，本地耗时不包含互联网延迟；发布速度结论应据此区分。

仅修改页面样式或交互时，更新 HTML 的 JS/CSS 版本即可。`STATIC_DATA_VERSION` 控制静态 JSON 的浏览器缓存，应仅在数据或数据协议发生变化时更新，避免每次页面调整都使已缓存的数据失效。项目通过静态 manifest 直接初始化，不再探测不存在的 `/api/meta`。

姓名索引使用 `search_tokens.py` 中的多音姓氏规则，额外生成姓氏读音的全拼、首字母和它们的每个前缀；原有词语读音和中文索引保留。复姓优先匹配，规则仅应用于选手姓名，不应用于学校和省份。只更新姓名搜索时执行以下命令，获奖记录、学校和选手链接保持不变；该命令同时重建普通搜索索引、紧凑查询包和宽泛前缀包。发布时也要更新数据缓存版本和 HTML 脚本版本。

```powershell
python scripts/check_name_search.py
python scripts/build_name_search.py data
node scripts/check_search_cards.cjs
node scripts/check_frontend.cjs
```

`validate_data.py` 会逐条比对 PDF 获奖记录与比赛分片，验证选手明细、奖项汇总、学校排行、学校与省份索引，并核验已知的母校与独立学院样本。`check_frontend.cjs` 直接运行 `app.js` 中的真实数据提供器，检查中文和拼音查询、个人与学校详情、分页、省赛和第十七届国赛。
