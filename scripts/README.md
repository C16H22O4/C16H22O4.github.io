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

`validate_data.py` 会逐条比对 PDF 获奖记录与比赛分片，验证选手明细、奖项汇总、学校排行、学校与省份索引，并核验已知的母校与独立学院样本。`check_frontend.cjs` 直接运行 `app.js` 中的真实数据提供器，检查中文和拼音查询、个人与学校详情、分页、省赛和第十七届国赛。
