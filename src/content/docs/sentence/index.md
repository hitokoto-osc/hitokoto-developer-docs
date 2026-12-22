---
title: 语句接口
description: 查询一言 v1 协议语句接口的请求地址、请求参数、返回字段、运维端点与 Hitokoto API v3.0 (Rust) 版本说明。
---

## 简介

> 动漫也好、小说也好、网络也好，不论在哪里，我们总会看到有那么一两个句子能穿透你的心。我们把这些句子汇聚起来，形成一言网络，以传递更多的感动。如果可以，我们希望我们没有停止服务的那一天。
>
> 简单来说，一言指的就是一句话，可以是动漫中的台词，也可以是网络上的各种小段子，或是感动，或是开心，又或是单纯的回忆。来到这里，留下你所喜欢的那一句句话，与大家分享，这就是一言存在的目的。

语句接口是萌创团队（MoeTeam）自 2016 年起持续稳定提供的公益服务。当前接口仍遵循稳定兼容的 **v1 协议**（`v1.hitokoto.cn`），服务端实现已演进至 **Hitokoto API v3.0（Rust 重写版，预览阶段）**。

:::note[协议版本与服务端版本区分]

- **协议版本：v1**（`https://v1.hitokoto.cn`）—— 请求路径、查询参数与返回 JSON 结构保持稳定兼容，**并非**破坏兼容性的“API 2.0”协议。
- **服务端实现：v3.0（Rust 预览版）**—— 位于主仓库 [hitokoto-osc/hitokoto-api](https://github.com/hitokoto-osc/hitokoto-api)（`main` 分支），采用单进程 Tokio + Axum 内存索引与嵌入式 `redb` 本地统计，无需外部 Redis 即可独立部署。预览期 crate 与二进制版本号暂报 `2.0.0`。
- **旧版实现：v2（Node.js）**—— 已独立维护在 [hitokoto-osc/hitokoto-api-node](https://github.com/hitokoto-osc/hitokoto-api-node)；如需升级请先阅读 [v2 → v3 迁移与运维](/sentence/migration/)。

:::

### 本章导读

- **快速体验与多语言代码**：前往 [使用示例与在线调试](/sentence/demo/) 直接在页面中构造请求、实时测试并复制多语言代码。
- **自托管部署**：前往 [部署实例](/sentence/deploy/) 查看 Docker / Docker Compose、预编译二进制、源码构建与 Cloudflare Workers 边缘代理方案。
- **配置与运维**：前往 [配置详解](/sentence/config/) 查阅全量 YAML Schema、`HITOKOTO_*` 环境变量与 `/status?coverage=1` 监控说明。

:::caution[网易云音乐插件停用说明]

由于网易云接口被过度滥用且原接口仓库收到举报（[相关新闻](https://www.landiannews.com/archives/101953.html)），线上语句接口已于 `2022.11.18` 停用网易云插件；Rust v3.0 预览版同样未包含网易云扩展。如有历史排查或旧版需求，请查阅 [hitokoto-api-node](https://github.com/hitokoto-osc/hitokoto-api-node)。

:::

## 时间规划

| 阶段         | 协议 / 实现               | 服务地址与形态                           | 主要变更                                                                              | 技术栈                      |
| ------------ | ------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------- |
| 2016 – 2018  | 早期测试版                | `api.hitokoto.cn` / `sslapi.hitokoto.cn` | 实验性提供并随后重定向至 v1                                                           | PHP                         |
| 2018 – 2025  | v1 协议 · 服务端 v1 / v2  | `v1.hitokoto.cn`                         | 锁定 v1 协议结构，加入长度区间过滤、UUID 追踪、状态统计与自托管支持                   | Node.js + Docker            |
| 当前（预览） | **v1 协议 · 服务端 v3.0** | `v1.hitokoto.cn`（兼容）                 | 原生 Rust 重写：单进程共享内存索引、原子句库快照、嵌入式 `redb` 统计、零 Redis 强依赖 | Rust（Tokio + Axum + redb） |

v1 协议长期保持稳定兼容，后续演进重点放在服务端性能、低资源占用、离线可恢复性与自托管体验。如需反馈建议，欢迎前往 [hitokoto-api Issues](https://github.com/hitokoto-osc/hitokoto-api/issues)。

由于一言为公益运营，为保障公共资源公平使用，我们对单 IP 与大流量站点设有访问限制。若您的站点请求量较大，强烈建议参考 [部署实例](/sentence/deploy/) 自行部署 v3 实例，或在业务侧合理缓存；也可通过 **[爱发电](https://ifdian.net/@hitokoto)** 支持项目运营并提升公共接口配额。

## 接口说明

语句接口后端与语句库均已开源：

- **Rust v3 后端仓库**：<https://github.com/hitokoto-osc/hitokoto-api>
- **Node.js v2 归档仓库**：<https://github.com/hitokoto-osc/hitokoto-api-node>
- **公开语句库（Sentences Bundle）**：<https://sentences-bundle.hitokoto.cn>
- **自托管部署指南**：[部署实例](/sentence/deploy/) · [配置详解](/sentence/config/)

为了一言的长久发展，欢迎在展示一言文本时附上指向主站的链接（如 `https://hitokoto.cn/?uuid=<uuid>`），方便读者收藏、反馈或探索更多句子。

### 请求地址

| 地址                                    | 协议  | 方法              | QPS 限制         | 线路 |
| --------------------------------------- | ----- | ----------------- | ---------------- | ---- |
| `https://v1.hitokoto.cn/`               | HTTPS | Any（推荐 `GET`） | 2                | 全球 |
| `https://international.v1.hitokoto.cn/` | HTTPS | Any（推荐 `GET`） | 20（含 2s 缓存） | 海外 |

> 一言域名已加入 HSTS 预加载列表，公共服务一律通过 HTTPS 访问。
>
> 国际站当前因持续负载开启了约 2 秒边缘缓存（同一地区、同一参数短时间内返回同一句子）。我们**不欢迎爬虫通过高频刷新接口抓取句库**——完整语句库已公开发布在 [sentences-bundle](https://sentences-bundle.hitokoto.cn)，自托管或离线分析请直接拉取句库包。

### 端点速览

除主路由 `/` 外，Hitokoto API v3 还提供以下标准运维端点（详见 [配置详解](/sentence/config/#健康检查与监控端点)）：

| 路径                 | 方法                          | 说明                                                                |
| -------------------- | ----------------------------- | ------------------------------------------------------------------- |
| `/`                  | `GET` / `HEAD` / 任意路由方法 | 按参数随机抽取一条句子                                              |
| `/ping`              | `GET`                         | 无状态健康检查，返回 `{ status: 200, message: "ok", data: {}, ts }` |
| `/status`            | `GET`                         | 返回节点标识、内存 RSS（MiB）、负载、句库分类/总量与请求统计        |
| `/status?coverage=1` | `GET`                         | 在 `/status` 基础上附带 `requests.coverage`（逐窗口观测秒数）       |

响应默认携带全源 CORS 头与 `X-Request-Id`（UUID v4，并通过 `Access-Control-Expose-Headers: X-Request-Id` 暴露给浏览器脚本）。

### 请求参数

| 参数         | 默认值       | 可选 | 说明                                                 |
| ------------ | ------------ | ---- | ---------------------------------------------------- |
| `c`          | 全部有效分类 | 是   | 句子类型，支持重复传递多选（如 `?c=a&c=c`）          |
| `encode`     | `json`       | 是   | 返回编码格式：`json` / `text` / `js`                 |
| `charset`    | `utf-8`      | 是   | 响应字符集：`utf-8` / `gbk`                          |
| `callback`   | 无           | 是   | JSONP 回调函数名（如 `moe`），返回 `text/javascript` |
| `select`     | `.hitokoto`  | 是   | CSS 选择器，仅在 `encode=js` 时生效                  |
| `min_length` | `0`          | 是   | 返回句子的最小字符长度（包含，上限 `1000`）          |
| `max_length` | `30`         | 是   | 返回句子的最大字符长度（包含，上限 `1000`）          |

:::tip[参数解析与抽取细节（v3 行为说明）]

- **多选与加权**：可重复传入 `c` 参数，例如 `?c=a&c=c` 在动画与游戏中等概率抽取；若同一分类重复出现（如 `?c=a&c=a&c=c`），每次有效出现均计 1 票（此时 `a` 概率为 `2/3`，`c` 为 `1/3`）。
- **空值与未知分类**：不传 `c` 或传入空字符串 / `0` / `false` / `null` / `undefined` 时，从全部分类随机抽取；仅传入未知分类或当前长度区间内无候选句时，返回 HTTP `400`。
- **长度范围校验**：当 `max_length` 未传、非正数、超过 `1000` 或不大于 `min_length` 时会先回退至默认值 `30`；若最终 `max_length < min_length`（例如仅传 `min_length=50`），服务端返回 HTTP `400`。

:::

#### <span id="句子类型-参数"></span>句子类型（参数）

| 参数值 | 分类名称 | 说明                 |
| ------ | -------- | -------------------- |
| `a`    | 动画     | 动画作品台词         |
| `b`    | 漫画     | 漫画作品台词         |
| `c`    | 游戏     | 游戏文本与台词       |
| `d`    | 文学     | 小说、散文等文学作品 |
| `e`    | 原创     | 站内作者原创句子     |
| `f`    | 来自网络 | 互联网流传语录       |
| `g`    | 其他     | 其他未归类来源       |
| `h`    | 影视     | 电影、剧集台词       |
| `i`    | 诗词     | 古代与现代诗词       |
| `j`    | 网易云   | 音乐评论与歌词类     |
| `k`    | 哲学     | 哲学思考与名言       |
| `l`    | 抖机灵   | 机智幽默短句         |

> 可组合多个分类，例如：`?c=a&c=c&min_length=10&max_length=40`。

#### <span id="返回编码-参数"></span>返回编码（参数）

| 参数值 | Content-Type             | 说明                                                                         |
| ------ | ------------------------ | ---------------------------------------------------------------------------- |
| `json` | `application/json`       | 默认，返回完整 JSON 对象                                                     |
| `text` | `text/plain`             | 仅返回句子正文纯文本（超过 2048 字节时支持压缩）                             |
| `js`   | `application/javascript` | 返回立即执行脚本，将句子写入 `document.querySelector(select)` 的 `innerText` |
| 其他值 | `application/json`       | 自动回退为 `json`                                                            |

#### <span id="字符集-参数"></span>字符集（参数）

| 参数值         | 说明                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------- |
| `utf-8`        | 默认，返回 UTF-8 编码                                                                     |
| `gbk`          | 返回 GBK 编码（无法映射到 GBK 的字符按单个 `?` 替换）                                     |
| 其他合法字符串 | 自动回退为 `utf-8`；重复传递 `charset` 或传入纯数字 / `true` 将触发兼容错误（HTTP `500`） |

## 返回信息

当 `encode=json`（默认）且未指定 `callback` 时，返回 JSON 字段如下：

| 字段名        | 类型             | 说明                                                                   |
| ------------- | ---------------- | ---------------------------------------------------------------------- |
| `id`          | `number`         | 一言数字标识                                                           |
| `uuid`        | `string`         | 一言全局唯一标识，可拼接为 `https://hitokoto.cn/?uuid=<uuid>` 查看详情 |
| `hitokoto`    | `string`         | 一言正文                                                               |
| `type`        | `string`         | 句子分类标识（`a`–`l`）                                                |
| `from`        | `string`         | 出处名称                                                               |
| `from_who`    | `string \| null` | 作者或角色名（可能为 `null`）                                          |
| `creator`     | `string`         | 投稿者昵称                                                             |
| `creator_uid` | `number`         | 投稿者用户 ID                                                          |
| `reviewer`    | `number`         | 审核员 ID                                                              |
| `commit_from` | `string`         | 提交来源（如 `web`、`api`）                                            |
| `created_at`  | `string`         | 创建时间（Unix 秒级时间戳字符串）                                      |
| `length`      | `number`         | 句子字符长度                                                           |

### 常见错误响应

当参数区间非法或无匹配句子时，接口返回 HTTP `400`：

```json
{
  "status": 400,
  "message": "很抱歉，没有分类有句子符合长度区间。",
  "data": [],
  "ts": 1766387200000
}
```

### 示例

#### 请求参数如下：

```text frame="none"
https://v1.hitokoto.cn/?c=f
```

#### 返回值：

```json {4,6}
{
  "id": 7338,
  "uuid": "75a45fd4-4f2f-45eb-80cb-6f0a7bcdfaf2",
  "hitokoto": "用代码表达言语的魅力，用代码书写山河的壮丽。",
  "type": "f",
  "from": "一言开发者中心",
  "from_who": "一言",
  "creator": "DreamOne",
  "creator_uid": 9209,
  "reviewer": 4756,
  "commit_from": "web",
  "created_at": "1621833280",
  "length": 22
}
```

#### 一言完整信息链接：

```text frame="none"
https://hitokoto.cn?uuid=75a45fd4-4f2f-45eb-80cb-6f0a7bcdfaf2
```

## 扩展

- **在线调试与多语言 SDK / 代码示例**：请直接前往 [使用示例与在线调试](/sentence/demo/)。
- **自托管与边缘加速**：请前往 [部署实例](/sentence/deploy/)、[配置详解](/sentence/config/) 与 [迁移与运维](/sentence/migration/)。
- **网易云音乐扩展（历史说明）**：线上公共服务已于 `2022.11.18` 停用，Rust v3.0 预览版未包含该扩展；历史设计可参考 [介绍文章](https://i.a632079.me/posts/teng-koa/) 或旧版 Node.js 仓库 [hitokoto-api-node](https://github.com/hitokoto-osc/hitokoto-api-node)。
