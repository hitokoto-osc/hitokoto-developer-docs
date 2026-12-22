---
title: 迁移与运维
description: 从 Node.js v2（hitokoto-api-node）平滑升级至 Rust v3 的环境变量映射、容器数据卷迁移、统计导入与安全回滚指南。
---

本页说明如何将现有的 **Node.js v2** 自托管实例升级至 **Hitokoto API v3（Rust 重写版，v1 协议）**，以及如何安全备份与回滚。

:::caution[升级前必读：先重命名环境变量]

Rust v3 **会忽略未带 `HITOKOTO_` 前缀的 v2 环境变量**。如果直接沿用旧的 Docker Compose 或系统服务环境变量启动：

- 丢失 `server.hosts` 可能导致服务监听全部网卡；
- 丢失 `sentences.local_dir` 可能导致离线实例尝试连接远端镜像。

请务必先核对服务管理器、Compose 文件、容器环境变量以及配置文件同级的 `.env`，并在独立端口与副本数据目录上演练后再切流。

:::

## v2 与 v3 核心差异

| 维度           | Node.js v2（`hitokoto-api-node`）                                                   | Rust v3（`hitokoto-api`）                                                 |
| -------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 接口协议       | v1 协议                                                                             | **完全兼容 v1 协议**（非 API 2.0）                                        |
| 仓库地址       | [hitokoto-osc/hitokoto-api-node](https://github.com/hitokoto-osc/hitokoto-api-node) | [hitokoto-osc/hitokoto-api](https://github.com/hitokoto-osc/hitokoto-api) |
| 运行形态       | Node.js 多 Worker + 可选 Redis                                                      | 单进程 Tokio 共享内存索引 + 嵌入式 `redb`                                 |
| 容器数据路径   | `/usr/src/app/data`                                                                 | `/data`（以 `UID/GID 10001` 运行）                                        |
| 环境变量格式   | 无前缀点分（如 `server.port`）                                                      | `HITOKOTO_` 前缀 + 双下划线 `__`（如 `HITOKOTO_SERVER__PORT`）            |
| 网易云音乐插件 | 支持（`extensions.netease`）                                                        | 未包含                                                                    |
| 遥测上报       | 默认可配置开启                                                                      | 默认关闭且无遥测传输                                                      |

## 环境变量重命名对照表

YAML 文件的嵌套层级与字段名基本保持不变；进程环境变量与 `.env` 必须改为 `HITOKOTO_` 前缀 + 双下划线 `__` 分隔层级：

| v2 变量名                   | Rust v3 变量名                        | 示例                                   |
| --------------------------- | ------------------------------------- | -------------------------------------- |
| `server.hosts`              | `HITOKOTO_SERVER__HOSTS`              | `127.0.0.1,::1`                        |
| `server.port`               | `HITOKOTO_SERVER__PORT`               | `8000`                                 |
| `server.compress_body`      | `HITOKOTO_SERVER__COMPRESS_BODY`      | `true`                                 |
| `workers`                   | `HITOKOTO_WORKERS`                    | `2`                                    |
| `api_name`                  | `HITOKOTO_API_NAME`                   | `sh-01`                                |
| `dev` / `DEV`               | `HITOKOTO_DEV`                        | `false`                                |
| `json_logging`              | `HITOKOTO_JSON_LOGGING`               | `true`                                 |
| `sentences.local_dir`       | `HITOKOTO_SENTENCES__LOCAL_DIR`       | `/srv/sentences`                       |
| `sentences.sync_cron`       | `HITOKOTO_SENTENCES__SYNC_CRON`       | `1 */30 * * * *`                       |
| `requests.hosts`            | `HITOKOTO_REQUESTS__HOSTS`            | `["v1.hitokoto.cn","api.hitokoto.cn"]` |
| `requests.save_interval_ms` | `HITOKOTO_REQUESTS__SAVE_INTERVAL_MS` | `10000`                                |
| `redis.host`                | `HITOKOTO_REDIS__HOST`                | `redis`                                |
| `redis.port`                | `HITOKOTO_REDIS__PORT`                | `6379`                                 |

## 容器与数据卷迁移步骤

1. **停止旧版写入并备份**：停止 v2 容器，完整备份原挂载在 `/usr/src/app/data` 的数据卷与配置文件，保留旧版镜像摘要以便回滚。
2. **准备副本目录与权限**：将原数据复制到新卷，确保目录归属或写权限对容器内用户 `10001:10001` 可写，并在新容器中挂载至 **`/data`**。
3. **选用目标变体启动（推荐 Stable）**：
   - Debian 13：`hitokoto/api:latest`（或锁定具体版本 `hitokoto/api:<version>`）
   - Alpine 3.23：`hitokoto/api:latest-alpine`（或锁定具体版本 `hitokoto/api:<version>-alpine`）
   - 完整镜像标签与 `alpha` 预览渠道区别详见 [Docker 镜像标签说明](/sentence/deploy/docker/#镜像标签说明)；建议开启 `read_only: true` 并按对照表传入 `HITOKOTO_*` 环境变量；离线部署请将句库包只读挂载到独立路径并设置 `HITOKOTO_SENTENCES__LOCAL_DIR`。
4. **切流前逐项核对**：检查监听地址与端口、`/ping`、`/`、`/status?coverage=1` 中的句库版本与累计请求数，并按 Rust 进程 RSS（MiB）重新校准内存监控告警阈值。

### 在 Debian 与 Alpine 变体间切换

先向旧容器发送 `SIGTERM`（`docker stop <container>`）并确认其以退出码 `0` 正常停机，随后可直接将同一个 `/data` 卷挂载到另一变体容器启动，重启后检查 `/status` 确认句库版本与计数无误再恢复流量。

## 历史请求统计迁移

v3 启动创建 `requests.redb` 时支持两种历史总数迁移路径：

1. **从 `requests.json` 导入（优先）**：停止 v2 后保留数据目录中的 `sentences/` 与 `requests.json`，将 `HITOKOTO_DATA_DIR` 指向该目录。首次创建 `requests.redb` 时会自动导入累计总数（历史总数仅计入累计总量，不填充近 25 小时实时滑窗）。如原 JSON 损坏，请先修复再启动。
2. **从旧版 Redis 后台导入**：若不存在 `requests.json` 但配置了 `redis.host`（支持 `port`、`database`、`username`、`password`），服务会在后台读取旧版累计键并与新请求合并，在同一事务中标记导入完成。若 Redis 暂时不可达，语句接口仍可正常对外服务，`/status` 响应头会返回 `X-Hitokoto-History: pending`，待网络恢复重启即可完成合并。

## 安全回滚与再次升级

如需从 Rust v3 回滚到 Node.js v2：

1. 优雅停止 Rust 进程（确认无活跃写入）；
2. 保持相同的 `HITOKOTO_DATA_DIR`，执行离线导出命令生成 `requests.json`（若仍有未完成的 Redis 导入，导出会被拒绝以防丢失基线）：

```shell frame="terminal"
HITOKOTO_DATA_DIR=/var/lib/hitokoto hitokoto-api --export-requests
```

3. 恢复 v2 的镜像、配置、环境变量与 `/usr/src/app/data` 挂载路径后启动 v2。

后续再次切回 Rust v3 时，停止 v2 并执行离线导入命令将最新 `requests.json` 写入 `requests.redb`（拒绝回退减小累计值，且不启动 HTTP 监听与句库同步）：

```shell frame="terminal"
HITOKOTO_DATA_DIR=/var/lib/hitokoto hitokoto-api --import-requests
```

如遇目录锁冲突、文件格式或损坏报错，请保留原始文件并排查是否有其他进程正在占用同一数据目录，切勿强行删除锁文件。
