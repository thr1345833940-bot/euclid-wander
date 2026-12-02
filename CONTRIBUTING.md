# 开发与维护

## 目录

| 路径 | 内容 |
| --- | --- |
| `docs/index.html`、`docs/css/` | 页面结构、天图界面和标注样式 |
| `docs/js/app.js` | 页面启动、用户操作、视野收藏和分享 |
| `docs/js/surveys.js`、`coordinates.js` | 影像源、镜像切换和坐标计算 |
| `docs/js/targets.js`、`annotations.js` | 精选资料、搜索、标注图层和悬停卡 |
| `docs/js/catalog-client.js` | 本地与公开版的 SIMBAD 查询方式 |
| `docs/data/` | 导览、中文标注、距离资料和共用的目录类型表 |
| `docs/vendor/` | 固定版本的浏览引擎和上游许可证 |
| `server.py`、`backend/` | 本地 HTTP 服务、目录查询和内存缓存 |
| `tests/` | 数据文件、目录查询和已知回归的检查 |

站点使用原生浏览器模块，部署时直接提供 `docs/` 的文件。页面、模块、数据和引擎的引用使用相对路径，使网站可运行于 GitHub Pages 的仓库子路径。根目录的 Python 服务在本机提供同一套页面，并通过 `/api/catalog` 提供缓存的 SIMBAD 查询。GitHub Pages 上的浏览器查询直接访问 SIMBAD 镜像。外部目录不可达时，界面会提示，精选资料仍可阅读。

## 更新资料

1. 在 [docs/data/featured.json](docs/data/featured.json) 增加导览地点。用 `surveyId` 对应已配置影像，记录观测发布批次和来源。
2. 在 [星云和结构](docs/data/nebulae-structures.json) 或 [星系和恒星](docs/data/galaxies-stars.json) 增加名称标注。记录唯一的 `id`、`name`、`aliases`、`category`、`subtype`、`ra`、`dec`、`fov`、`summary`、`sourceUrl`、`coordinateSourceUrl`。坐标使用 ICRS 十进制度，`fov` 是导航时的视野宽度。结构另加 `positionNote` 解释标记位置。
   如能提供可靠的距离估计，另在 [distances.json](docs/data/distances.json) 增加与标注 `id` 对应的记录：`distancePc` 使用秒差距，`distanceQuality` 填 `catalog` 或 `approximate`，并提供 HTTPS `sourceUrl`；不确定时宁可不填，界面会显示未知。导览点使用稳定的旧 ID，合并后会从对应标注继承距离字段。
3. 添加巡天图层时编辑 [surveys.js](docs/js/surveys.js)。分别核对发布批次、覆盖范围、波段、署名、HiPS `properties`、有效样例瓦片和跨域读取。镜像必须提供同一图层的数据；`coverage` 和 `wavelength` 应写成用户能理解的短说明。没有固定推荐目标的全天图层不要伪造 `target`。

已发布的天体 ID 和图层 ID 用于恢复收藏与分享链接。修改名称或资料时保留这些 ID。在适当视野检查标注和底图是否对齐，并通过资料卡核验自己的引用。

## 检查和发布

从 `main` 创建短期分支，例如 `codex/add-orion-targets`。提交前，在项目根目录运行：

```sh
python3 -m unittest discover -s tests -v
node --test tests/*.test.mjs
git diff --check
```

JavaScript 检查推荐 Node.js 22 或更新版本。本地运行网站只需要 Python 和浏览器。自动测试使用模拟目录响应，不依赖科研站点的实时可用性。更新影像或交互后，另在浏览器验证加载、切换、悬停和搜索。

将更改合并到 `main` 后，GitHub Pages 会发布 `main` 的 `/docs`。可在仓库的 **Settings → Pages** 查看发布来源，在 **Actions → pages build and deployment** 查看部署结果。

每次准备一个可下载的版本时：

1. 更新 [CHANGELOG.md](CHANGELOG.md)，合并到 `main`，确认站点部署成功。
2. 为该提交打版本标签，例如 `git tag -a v0.2.0 -m "v0.2.0"`，再执行 `git push origin v0.2.0`。
3. 在 GitHub Releases 选中标签，填写该版改动。小功能和数据更新按需要累积到下一版。遇到发布回归可用 `git revert` 回退相应提交，让 Pages 重新部署。

版本号遵循 `主版本.次版本.修订版本`。使用 Git 标签记录应用版本，影像发布批次由各影像源独立标注。
