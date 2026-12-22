---
title: 配置详解
description: Hitokoto API v3.0 (Rust) 完整 YAML 配置项、JSON Schema 智能提示、HITOKOTO_* 环境变量规则、本地存储结构与监控端点说明。
---

Hitokoto API v3.0（Rust）通过单一 YAML 文件与前缀环境变量协同配置，所有字段在启动时完成类型校验与范围检查。本页内容完全对应仓库中的 `crates/hitokoto-api/config.schema.json`。

## 配置文件查找与优先级

服务启动时按以下规则定位数据目录与配置文件：

- **数据目录**：由 `HITOKOTO_DATA_DIR` 指定；未设置时默认为可执行文件同级的 `data/`（Docker 镜像内默认固定为 `/data`）。
- **配置文件**：默认读取 `$HITOKOTO_DATA_DIR/config.yml`，亦可通过 `-c` / `--config_file <path>` 指定任意路径。
- **`.env` 加载范围**：仅读取**最终选中的 YAML 文件同级目录**下的 `.env` 文件，不会跨目录扫描。
- **旧版 `config.json` 自动迁移**：若目标 YAML 不存在但数据目录内存在旧版 `config.json`，服务会原子写出等价 YAML、校验后再生效，同时保留原 JSON 文件；若两者同时存在，则以 YAML 为准并打印警告。

配置生效优先级（由高到低）：

1. **进程环境变量**（`HITOKOTO_*` 配置项变量）
2. **显式 CLI 参数**（`-D` / `--dev`；设置 `HITOKOTO_DEV=false` 可在进程层强制生产模式）
3. **同级 `.env` 文件**
4. **YAML 配置文件**（`config.yml` 或 `-c` 指定路径）
5. **内置默认值**

### 命令行参数（CLI）

| 参数                         | 说明                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------- |
| `-c`, `--config_file <PATH>` | 指定 YAML 配置文件路径                                                        |
| `-D`, `--dev`                | 启用开发模式（更详细日志，并注册 `/test` 与 `/crash` 调试路由）               |
| `-v`, `--version`            | 输出版本信息后退出                                                            |
| `-h`, `--help`               | 输出命令行帮助                                                                |
| `--export-requests`          | 离线将 `requests.redb` 统计导出为 v2 格式的 `requests.json`（用于回滚）       |
| `--import-requests`          | 离线从 `requests.json` 导入绝对累计值到 `requests.redb`（用于回滚后再次升级） |

> v3 不再接受 v2 风格的任意点分参数（如 `--server.port 8010`），传入未声明参数会在启动阶段报错。请改用 `HITOKOTO_SERVER__PORT=8010` 或编辑 YAML。

## JSON Schema 编辑器智能提示

将仓库中的 [`config.schema.json`](https://github.com/hitokoto-osc/hitokoto-api/blob/main/crates/hitokoto-api/config.schema.json) 放在 `config.yml` 同级目录，并在首行加入 YAML Language Server 指令（VS Code 配合 Red Hat YAML 插件、JetBrains IDE 等均开箱即用）：

```yaml frame="code" title="config.yml"
# yaml-language-server: $schema=./config.schema.json
api_name: "sh-01"
server:
  hosts: ["127.0.0.1"]
  port: 8000
```

支持内联 Schema 的编辑器也可在顶层声明 `$schema: ./config.schema.json`。服务端运行时不加载 Schema 文件，且会对未知旧字段宽容忽略以兼容旧版配置；编辑器则会严格标出拼写错误、越界数值与仅 v2 存在的废弃字段。

## YAML 全量配置参考

### 顶层字段

| 字段           | 类型                  | 默认值  | 说明                                                                                                          |
| -------------- | --------------------- | ------- | ------------------------------------------------------------------------------------------------------------- |
| `api_name`     | `string`              | `""`    | 实例标识（展示于 `/status` 的 `server_id`，为空时显示 `unallocated`；纯数字请加引号保留前导零，如 `"00123"`） |
| `log_path`     | `string \| null`      | `null`  | 错误日志路径，默认写入数据目录下的 `logs/hitokoto_error.log`（按 5 MiB 滚动，保留 9 份备份）                  |
| `json_logging` | `boolean`             | `false` | 控制台是否以结构化 JSON 格式输出日志                                                                          |
| `dev`          | `boolean`             | `false` | 是否启用开发模式（开启 debug 日志并注册 `/test` 与 `/crash`）                                                 |
| `workers`      | `integer` (`0–65535`) | `0`     | Tokio 工作线程数；`0` 表示采用运行时默认值                                                                    |
| `$schema`      | `string`              | —       | 可选 JSON Schema 路径，供编辑器使用                                                                           |

### `server`（HTTP 监听）

| 字段                   | 类型                          | 默认值      | 说明                                                                                  |
| ---------------------- | ----------------------------- | ----------- | ------------------------------------------------------------------------------------- |
| `server.hosts`         | `string[]`                    | `[]`        | 监听地址列表（如 `["127.0.0.1", "::1"]`）；空数组 `[]` 表示监听全部 IPv4 网卡         |
| `server.port`          | `integer` (`0–65535`)         | `8000`      | HTTP 监听端口；`0` 由操作系统随机分配                                                 |
| `server.compress_body` | `boolean`                     | `true`      | 是否允许 HTTP 响应压缩（仅对 `text/plain` 且响应体 ≥ 2048 字节生效，自动跳过 `HEAD`） |
| `server.accept`        | `"primary" \| "shared" \| ""` | `"primary"` | v2 兼容字段（Rust 单进程模式下保留校验以兼容旧配置）                                  |

### `sentences`（句库同步与校验）

| 字段                         | 类型                   | 默认值                                                                         | 说明                                                                                                          |
| ---------------------------- | ---------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `sentences.index_url`        | `string`               | `https://sentences-bundle.hitokoto.cn/version.json`                            | 远端句库清单（Manifest）地址                                                                                  |
| `sentences.files_url`        | `string`               | `https://cdn.jsdelivr.net/gh/hitokoto-osc/sentences-bundle@v{bundle_version}/` | 句库文件模板，支持 `{bundle_version}` 占位符；留空时使用清单所在目录                                          |
| `sentences.sync_cron`        | `string`（6 段）       | `"1 */30 * * * *"`                                                             | 六段式定时同步表达式（**首位为秒**，按 `Asia/Shanghai` 时区调度）                                             |
| `sentences.timeout_ms`       | `integer` (`≥ 1`)      | `30000`                                                                        | 单次拉取请求超时时间（毫秒）                                                                                  |
| `sentences.max_file_bytes`   | `integer` (`≥ 1`)      | `67108864`                                                                     | 单个解压后句库文件的最大字节上限（默认 64 MiB）                                                               |
| `sentences.retain`           | `integer` (`≥ 1`)      | `2`                                                                            | 本地保留的句库快照数量（含当前激活版本）                                                                      |
| `sentences.startup_retries`  | `integer` (`≥ 1`)      | `3`                                                                            | 无可用本地快照时，启动阶段的最大同步重试次数                                                                  |
| `sentences.local_dir`        | `string`               | `""`                                                                           | 本地句库目录；**非空时完全离线读取该目录**，不再联系远端镜像                                                  |
| `sentences.integrity`        | `"required" \| "auto"` | `"required"`                                                                   | `required` 要求每个句库文件均具备并校验 SHA-256 与字节长度；`auto` 仅在清单存在校验信息时校验（兼容旧句库包） |
| `sentences.reload_jitter_ms` | `integer \| null`      | `null`                                                                         | v2 兼容字段，单进程 Rust 服务忽略该延迟                                                                       |

### `requests`（本地统计与分域名计数）

| 字段                        | 类型              | 默认值                                                                                                          | 说明                                                                                 |
| --------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `requests.save_interval_ms` | `integer` (`≥ 1`) | `10000`                                                                                                         | 将内存计数批量持久化提交至 `requests.redb` 的周期（毫秒，默认 10 秒）                |
| `requests.hosts`            | `string[]`        | `["v1.hitokoto.cn", "international.v1.hitokoto.cn", "api.a632079.me", "api.hitokoto.cn", "sslapi.hitokoto.cn"]` | 需要单独分域名统计的 `Host` 列表（精确匹配含端口）；设为空数组 `[]` 时仍保留全局统计 |

### `redis` 与 `telemetry`（兼容配置）

| 字段                                        | 类型                  | 默认值  | 说明                                                           |
| ------------------------------------------- | --------------------- | ------- | -------------------------------------------------------------- |
| `redis.host`                                | `string`              | `""`    | 仅用于从旧版 v2 Redis 一次性迁移历史累计请求数；留空禁用 Redis |
| `redis.port`                                | `integer` (`0–65535`) | `6379`  | Redis 端口                                                     |
| `redis.database`                            | `integer` (`≥ 0`)     | `0`     | Redis 数据库编号                                               |
| `redis.username`                            | `string \| null`      | `null`  | Redis 用户名（纯数字值请加引号）                               |
| `redis.password`                            | `string \| null`      | `null`  | Redis 密码，建议优先通过 `HITOKOTO_REDIS__PASSWORD` 传入       |
| `telemetry.error` / `performance` / `debug` | `boolean`             | `false` | v2 兼容项；Rust v3 预览版默认关闭遥测且不发送任何遥测上报      |

## 环境变量规则（`HITOKOTO_*`）

### 嵌套映射规则

所有 YAML 配置项均可通过进程环境变量或同级 `.env` 覆盖：

- 统一添加 `HITOKOTO_` 前缀；
- 使用**双下划线 `__`** 表示嵌套层级，字段名内部的单下划线 `_` 保持不变；
- 数组字段（如 `HITOKOTO_SERVER__HOSTS`、`HITOKOTO_REQUESTS__HOSTS`）支持**逗号分隔**或**双引号 JSON 数组**，传入后会整体替换低优先级列表；
- 布尔值接受 `true`、`false`、`1`、`0`；字符串保留前导零；取消覆盖请直接移除该变量（不再识别字面量 `undefined`）。

示例（放在 `config.yml` 同级 `.env` 或容器 `environment` 中）：

```dotenv
HITOKOTO_API_NAME=sh-01
HITOKOTO_SERVER__HOSTS=127.0.0.1,::1
HITOKOTO_SERVER__PORT=8000
HITOKOTO_SENTENCES__INTEGRITY=required
HITOKOTO_SENTENCES__SYNC_CRON=1 */30 * * * *
HITOKOTO_REQUESTS__HOSTS='["v1.hitokoto.cn","api.example.com"]'
HITOKOTO_REQUESTS__SAVE_INTERVAL_MS=10000
HITOKOTO_DEV=false
```

### 独立进程控制变量

以下变量直接控制进程行为，不属于 YAML 配置字段：

| 变量                       | 可选值 / 默认值                                | 说明                                                         |
| -------------------------- | ---------------------------------------------- | ------------------------------------------------------------ |
| `HITOKOTO_DATA_DIR`        | 默认 `<可执行文件目录>/data`（容器为 `/data`） | 存放配置、句库快照、`requests.redb` 与日志的数据目录         |
| `HITOKOTO_NO_UPDATE_CHECK` | 容器默认 `1`                                   | 跳过程序版本检查，**不影响**句库定时自动同步                 |
| `HITOKOTO_BANNER`          | `auto`（默认）/ `halfblock` / `plain` / `off`  | 控制交互式终端启动状态卡片的渲染模式（见下表）               |
| `RUST_LOG`                 | 默认应用 `info`、依赖 `warn`                   | 覆盖 `tracing` 控制台日志过滤级别（如 `hitokoto_api=debug`） |
| `NO_COLOR`                 | 任意非空值                                     | 禁用终端图形与 ANSI 颜色输出                                 |

#### 启动 Banner 模式（`HITOKOTO_BANNER`）

服务就绪后仅在交互式终端的 `stderr` 打印一张状态卡片（不会影响 `stdout` 或日志文件；在重定向、JSON 日志、CI 或终端尺寸过小时自动跳过）：

| 值             | 渲染效果                                                                            |
| -------------- | ----------------------------------------------------------------------------------- |
| `auto`（默认） | 优先检测本地 Kitty / iTerm2 Inline / Sixel 图形协议，不支持时回退至半块字符或纯文本 |
| `halfblock`    | 直接绘制紫色半块字符 Logo，不向终端发送探测序列                                     |
| `plain`        | 仅输出纯文本卡片（传入非法值时亦回退至此模式）                                      |
| `off`          | 仅保留 `HTTP ready` 日志，不打印状态卡片（推荐用于 `systemd` 等守护进程）           |

## 本地数据目录与存储结构

每个运行中的实例应独占一个 `HITOKOTO_DATA_DIR` 目录（切勿让多个进程同时挂载同一份 `redb` 数据）：

```text frame="none"
$HITOKOTO_DATA_DIR/
├── config.yml               # 主配置文件（默认查找路径）
├── .env                     # 可选，仅读取所选 YAML 同级 .env
├── requests.redb            # 嵌入式 redb 请求累计与近 25 小时秒级滑窗统计
├── sentences/
│   ├── current              # 当前激活的句库快照指针
│   └── snapshots/           # 历史快照与原子切换目录（按 sentences.retain 清理）
└── logs/
    └── hitokoto_error.log   # ERROR 级 JSON 滚动日志（5 MiB × 9 份）
```

- **离线重启恢复**：启动时优先恢复 `sentences/current`，失败则扫描 `sentences/snapshots/` 中的有效快照；仅当本地无可用快照时才访问远端镜像。远端同步失败不会破坏当前正在服务的内存索引。
- **优雅停机与落盘**：收到 `SIGTERM` / `SIGINT` 后先撤回就绪状态、排空在途 HTTP 请求（最长 10 秒），再冲刷内存中的剩余计数至 `requests.redb` 并关闭日志句柄。

## 健康检查与监控端点

### `GET /ping`

无状态存活探针，适用于 Docker `healthcheck`、Kubernetes 探针与负载均衡健康检查：

```json
{
  "status": 200,
  "message": "ok",
  "data": {},
  "ts": 1766387200000
}
```

### `GET /status` 与 `GET /status?coverage=1`

`/status` 返回当前节点标识、系统内存与进程 RSS（单位 **MiB**）、系统负载、句库分类与总量，以及全局和分域名请求统计（含 `past_minute`、`past_hour`、`past_day`、24 小时倒序数组 `day_map` 与全局 5 分钟倒序数组 `five_minutes_map`）。

加上 `?coverage=1` 后，响应中会额外包含 `requests.coverage`，报告每个统计窗口与柱状格的**实际已观测秒数**——监控系统可据此精确区分：

- **计数 `0` 且覆盖 `60` 秒**：过去 1 分钟确认为零流量；
- **计数 `0` 且覆盖 `0` 秒**：处于停机、刚启动或尚未采集的未覆盖区间。

> 当旧版 Redis 历史导入仍在进行时，`/status` 响应头会附带 `X-Hitokoto-History: pending`。启用开发模式（`-D` / `HITOKOTO_DEV=true`）时，服务还会额外注册 `/test` 诊断路由与受控的 `/crash`（500）测试路由，生产环境请保持 `dev: false`。

## 生产完整配置示例

可直接复制保存为 `config.yml` 并按实际域名与路径调整：

```yaml frame="code" title="config.yml"
# yaml-language-server: $schema=./config.schema.json
api_name: "prod-sh-01"
json_logging: true
dev: false
workers: 0

server:
  hosts: ["127.0.0.1"]
  port: 8000
  compress_body: true

sentences:
  index_url: "https://sentences-bundle.hitokoto.cn/version.json"
  files_url: "https://cdn.jsdelivr.net/gh/hitokoto-osc/sentences-bundle@v{bundle_version}/"
  sync_cron: "1 */30 * * * *"
  timeout_ms: 30000
  max_file_bytes: 67108864
  retain: 2
  startup_retries: 3
  local_dir: ""
  integrity: required

requests:
  save_interval_ms: 10000
  hosts:
    - v1.hitokoto.cn
    - api.example.com
```
