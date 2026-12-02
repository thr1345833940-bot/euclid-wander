# 星海漫游 · Euclid Wander

一个面向中文天文爱好者的天图。打开后可以从欧几里得深场开始，拖动天空、放大星系，或者停在一个名字上看看它的故事。

**[打开公开站点](https://thr1345833940-bot.github.io/euclid-wander/)** · [发布版本](https://github.com/thr1345833940-bot/euclid-wander/releases) · [维护指南](CONTRIBUTING.md) · [更新记录](CHANGELOG.md)

## 怎么玩

- 默认打开北天深场。试着在图上找猫眼星云和附近的 NGC 6552。
- 「名称图层」可以同时开关星云、星系、恒星和星团与结构。内置 78 个中文精选标注。悬停可读简介，点击可看资料来源。
- 左侧可以按天体类型和距离筛选；距离资料按光年显示，保留目录近似值和“未知”选项，不把估计距离冒充精密测量。
- 可搜索收录的中文名、别名和目录编号，也可输入赤经和赤纬，例如 `269.73 66.4`。坐标使用 ICRS 十进制度。
- 同一视野可切换不同影像，支持欧几里得 Q1/Q2、DSS2、Pan-STARRS、SkyMapper、2MASS 和 AllWISE。收藏存于当前浏览器，公开站点的视野链接可以分享；「上一视野」和「附近一站」适合无目的漫游。
- 「补充 SIMBAD 目录目标」按当前天区联网查询。查询结果以目录编号和已提供的字段为主。精选标注随网站提供。

## 本地运行

需要 Python 3.9 或更新版本、支持 WebGL 2 的浏览器，以及用于加载影像的网络连接。

```sh
git clone https://github.com/thr1345833940-bot/euclid-wander.git
cd euclid-wander
python3 server.py --open
```

打开 [本地页面](http://127.0.0.1:8765)。macOS 也可双击 [启动星海漫游.command](启动星海漫游.command)。端口已被使用时，运行 `python3 server.py --port 8766 --open`。

## 数据和署名

| 内容 | 使用的资料 |
| --- | --- |
| 欧几里得底图 | ESA 的 Q1（2025）北天、天炉座、南天三个彩色深场，以及 Q2 银河核球窗口，以 HiPS 瓦片按需加载。[ESA HiPS 清单](https://skies.esac.esa.int/hipslist) |
| 全天底图 | DSS2 彩色历史巡天，使用 ESA 与 MAST 镜像。[DSS 资料](https://archive.stsci.edu/dss/) |
| 光学巡天 | Pan-STARRS1 DR1（北天）与 SkyMapper DR4（南天）的 CDS HiPS 彩色合成。[Pan-STARRS](https://outerspace.stsci.edu/spaces/PANSTARRS/overview) · [SkyMapper DR4](https://skymapper.anu.edu.au/data-release/dr4/) |
| 红外巡天 | 2MASS 全天近红外与 AllWISE 全天中红外彩色合成。[2MASS](https://irsa.ipac.caltech.edu/data/2MASS/docs/releases/allsky/) · [WISE](https://irsa.ipac.caltech.edu/Missions/wise.html) |
| 精选介绍 | 每个天体的资料卡标有原始资料。结构类标记采用参考中心或代表位置。 |
| 距离资料 | `docs/data/distances.json` 为精选标注提供光年筛选；来源包括 NED-D、Gaia 距离汇编、球状星团目录、VizieR 与 SIMBAD。记录明确区分目录估计、近似值和未知。 |
| 实时目录 | CDS SIMBAD 的 Harvard 镜像，按天区查询。[SIMBAD](https://simbad.cfa.harvard.edu/simbad/) |
| 天图引擎 | 固定为 Aladin Lite 3.8.2，附上游许可证和包校验记录。[引擎与许可](docs/vendor/aladin-lite-3.8.2/VENDOR-NOTICE.md) |

当前包含 Q1 深场、Q2 银河核球窗口及多套公开光学/红外巡天。精选 ERO 观测目标可通过 DSS2 或其他全天图层定位，详情卡提供相关的原始资料。欧几里得 DR1 的完整科学数据产品仍未接入；Q2 局部窗口不等同于 DR1。

距离筛选只用于分层浏览。星系的红移距离、星团的目录距离和星云的代表距离可能有不同测量方法；资料卡会显示“目录估计”或“近似值”，没有可靠统一值的导览点保留为未知。

欧几里得数据署名为 ESA/Euclid/Euclid Consortium/NASA。各图层资料页列有具体处理署名。DSS 原始影像和 Aladin Lite 各按其来源标注。仓库保存网站代码、精选资料和浏览引擎，巡天影像从源站加载。
