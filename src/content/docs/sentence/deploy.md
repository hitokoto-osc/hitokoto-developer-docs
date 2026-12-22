---
title: 部署实例
description: 使用 Docker / Docker Compose、预编译二进制、源码构建或 Cloudflare Workers 边缘代理部署一言语句接口服务。
---

Hitokoto API 是基于 Rust 构建的单进程原生服务：启动时自动拉取并校验句库快照、在内存中构建不可变索引，并使用嵌入式 `redb` 在本地持久化请求统计，**无需外部 Redis**，即可轻松应对高并发与离线重启场景。

:::note[镜像与旧版说明]

- 当前 Rust 版本处于预览阶段，二进制与 crate 暂报 `2.0.0`，Docker 镜像标签为 `hitokoto/api:alpha`（Debian 13）与 `hitokoto/api:alpha-alpine`（Alpine 3.23）。
- 若需从旧版 **Node.js** 实例迁移或查看旧版源码，请阅读 [迁移与运维](/sentence/migration/) 或前往 [hitokoto-api-node](https://github.com/hitokoto-osc/hitokoto-api-node)。
- 所有配置字段与环境变量详见 [配置详解](/sentence/config/)。

:::

## <span id="使用-docker-运行"></span>使用 Docker 运行（推荐）

官方为 Linux `amd64` 与 `arm64` 同时提供两个镜像变体，均内置非 root 用户（`UID/GID 10001`）、数据目录 `/data`、`EXPOSE 8000`、`STOPSIGNAL SIGTERM` 以及 `curl` 健康检查工具：

| 镜像标签                    | 基础系统                  | 二进制链接    | 适用场景                     |
| --------------------------- | ------------------------- | ------------- | ---------------------------- |
| `hitokoto/api:alpha`        | Debian 13 (`trixie-slim`) | GNU (`glibc`) | 通用默认推荐，系统生态完善   |
| `hitokoto/api:alpha-alpine` | Alpine 3.23               | 静态 `musl`   | 追求极致镜像体积与轻量化部署 |

### 单容器快速启动

首次启动会自动从远端镜像下载并校验语句库，请务必挂载持久化命名卷（或将宿主机目录授权给 `10001:10001`）：

```shell frame="terminal"
docker run -d --name hitokoto \
  -p 127.0.0.1:8000:8000 \
  -v hitokoto-data:/data \
  --read-only \
  --restart unless-stopped \
  hitokoto/api:alpha
```

- 每个运行中的实例必须独占一个 `/data` 卷（`redb` 与句库同步均持有目录独占写锁）。
- 容器内默认监听全网卡 `8000` 端口；通过 `-p 127.0.0.1:8000:8000` 限制仅本机访问，再由前置反向代理（Nginx / Caddy）对外暴露 HTTPS。
- 切换 Debian / Alpine 变体时，先执行 `docker stop hitokoto` 等待 `SIGTERM` 优雅退出，再复用同一 `/data` 卷启动新变体。
- 离线部署可将本地句库目录只读挂载至容器内独立路径（如 `/srv/sentences:ro`），并传入 `-e HITOKOTO_SENTENCES__LOCAL_DIR=/srv/sentences`。

验证容器是否就绪：

```shell frame="terminal"
curl -fsS 'http://127.0.0.1:8000/ping'
curl -fsS 'http://127.0.0.1:8000/?c=k&encode=text'
curl -fsS 'http://127.0.0.1:8000/status?coverage=1'
```

### 使用 Docker Compose 启动服务

以下 `compose.yaml` 展示了生产推荐配置（包含非 root 只读根文件系统、`HITOKOTO_*` 环境变量、`/ping` 健康检查与持久化卷）：

```yaml frame="code" title="compose.yaml"
services:
  hitokoto-api:
    image: hitokoto/api:alpha
    container_name: hitokoto-api
    restart: unless-stopped
    read_only: true
    ports:
      - "127.0.0.1:8000:8000"
    environment:
      HITOKOTO_API_NAME: "sh-01"
      HITOKOTO_JSON_LOGGING: "true"
      HITOKOTO_SENTENCES__INTEGRITY: "required"
      HITOKOTO_SENTENCES__SYNC_CRON: "1 */30 * * * *"
      HITOKOTO_REQUESTS__HOSTS: '["v1.hitokoto.cn","api.example.com"]'
      # 如需离线部署，取消下一行注释并挂载对应本地句库只读目录：
      # HITOKOTO_SENTENCES__LOCAL_DIR: "/srv/sentences"
    volumes:
      - hitokoto-data:/data
      # - ./sentences-bundle:/srv/sentences:ro
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://127.0.0.1:8000/ping"]
      interval: 30s
      timeout: 3s
      retries: 3
      start_period: 15s

volumes:
  hitokoto-data:
```

启动并查看日志：

```shell frame="terminal"
docker compose up -d
docker compose logs -f hitokoto-api
```

## <span id="传统方式部署"></span>预编译二进制与源码部署

若不想使用容器，可直接运行官方预编译原生二进制文件或从源码编译，全程无需 Node.js、Yarn 或 Redis。

### <span id="安装依赖"></span>获取预编译二进制或准备 Rust 环境

官方预览构建在 [GitHub Releases](https://github.com/hitokoto-osc/hitokoto-api/releases) 提供以下五个原生平台产物，并附带 `SHA256SUMS`、`config.schema.json` 与 `config.example.yml`：

| 平台                | 文件名                         |
| ------------------- | ------------------------------ |
| Linux x86_64        | `hitokoto-api-linux-x64`       |
| Linux ARM64         | `hitokoto-api-linux-arm64`     |
| macOS Intel         | `hitokoto-api-darwin-x64`      |
| macOS Apple Silicon | `hitokoto-api-darwin-arm64`    |
| Windows x86_64      | `hitokoto-api-windows-x64.exe` |

下载后建议先校验摘要并赋予可执行权限（Unix）：

```shell frame="terminal"
sha256sum --check SHA256SUMS --ignore-missing
chmod +x hitokoto-api-linux-x64
```

若希望自行从源码构建，请先安装 [rustup](https://rustup.rs/)（仓库内已锁定 Rust 工具链与 `Cargo.lock`）。

### 克隆项目

```shell frame="terminal"
git clone https://github.com/hitokoto-osc/hitokoto-api.git
cd hitokoto-api
```

### <span id="安装包"></span>编译发布版本

```shell frame="terminal"
cargo build --release --locked
```

编译产物位于 `target/release/hitokoto-api`（Windows 为 `target\release\hitokoto-api.exe`）。

### 启动程序

Linux / macOS（绑定本机回环地址，使用独立数据目录）：

```shell frame="terminal"
HITOKOTO_DATA_DIR="/var/lib/hitokoto" \
HITOKOTO_SERVER__HOSTS="127.0.0.1" \
./target/release/hitokoto-api
```

Windows（PowerShell）：

```powershell
$env:HITOKOTO_DATA_DIR = "$PWD\data"
$env:HITOKOTO_SERVER__HOSTS = "127.0.0.1"
.\target\release\hitokoto-api.exe
```

如需离线体验，可直接指定仓库自带的示例配置（指向 `tests/fixtures/bundle/v1.0.1`）：

```shell frame="terminal"
cargo run --release --locked -- -c crates/hitokoto-api/config.example.yml
```

终端输出 `HTTP ready`（交互式终端还会展示启动状态卡片，可通过 `HITOKOTO_BANNER` 控制）即表示服务就绪。

### <span id="持久化进程"></span>持久化进程与反向代理

#### Linux `systemd` 守护单元

创建系统用户并授权数据目录：

```shell frame="terminal"
sudo useradd --system --home-dir /var/lib/hitokoto --shell /usr/sbin/nologin hitokoto
sudo install -d -o hitokoto -g hitokoto -m 0750 /var/lib/hitokoto
sudo install -m 0755 hitokoto-api-linux-x64 /usr/local/bin/hitokoto-api
```

写入 `/etc/systemd/system/hitokoto-api.service`：

```ini title="/etc/systemd/system/hitokoto-api.service"
[Unit]
Description=Hitokoto API
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=hitokoto
Group=hitokoto
Environment=HITOKOTO_DATA_DIR=/var/lib/hitokoto
Environment=HITOKOTO_SERVER__HOSTS=127.0.0.1
Environment=HITOKOTO_SERVER__PORT=8000
Environment=HITOKOTO_BANNER=off
Environment=HITOKOTO_JSON_LOGGING=true
ExecStart=/usr/local/bin/hitokoto-api
Restart=on-failure
RestartSec=3
TimeoutStopSec=15
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/lib/hitokoto

[Install]
WantedBy=multi-user.target
```

启用并启动服务：

```shell frame="terminal"
sudo systemctl daemon-reload
sudo systemctl enable --now hitokoto-api
sudo systemctl status hitokoto-api
```

#### 反向代理示例（Nginx / Caddy）

若希望 `/status` 按域名分别统计（配合 `requests.hosts`），请确保反向代理正确透传 `Host` 请求头：

```nginx title="/etc/nginx/conf.d/hitokoto.conf"
server {
    listen 443 ssl http2;
    server_name api.example.com;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## Cloudflare Workers 与边缘接入模式

:::note[为什么 Hitokoto API 不直接运行在 JS Worker 中？]

`hitokoto-api` 是基于 Tokio + Axum 的原生 Rust 常驻服务，运行时依赖本地文件系统独占锁、嵌入式 `redb` 持久化存储、后台定时同步任务与跨请求共享内存索引。因此**官方并未提供、也无法将完整服务端直接编译为无状态 Cloudflare Worker 运行**。

:::

如果您希望借助 Cloudflare Workers 获得全球边缘加速、自定义域名、短时缓存或统一 CORS / 故障兜底能力，推荐以下两种务实模式：

### 模式 A：Worker 作为边缘反代与缓存层（推荐）

将 Worker 部署在客户端与您的自托管实例（或官方节点）之间：按查询参数做短 TTL 边缘缓存、统一错误兜底，并在上游短暂不可达时返回预设后备句子，大幅降低源站压力。

```toml title="wrangler.toml"
name = "hitokoto-edge-proxy"
main = "src/index.ts"
compatibility_date = "2026-12-01"

[vars]
UPSTREAM_ORIGIN = "https://api.example.com"
CACHE_TTL_SECONDS = "3"
```

```ts title="src/index.ts"
interface Env {
  UPSTREAM_ORIGIN: string;
  CACHE_TTL_SECONDS?: string;
}

const FALLBACK_SENTENCE = {
  id: 7338,
  uuid: "75a45fd4-4f2f-45eb-80cb-6f0a7bcdfaf2",
  hitokoto: "用代码表达言语的魅力，用代码书写山河的壮丽。",
  type: "f",
  from: "一言开发者中心",
  from_who: "一言",
  creator: "DreamOne",
  creator_uid: 9209,
  reviewer: 4756,
  commit_from: "web",
  created_at: "1621833280",
  length: 22
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
          "Access-Control-Allow-Headers": "*"
        }
      });
    }

    const incoming = new URL(request.url);
    const upstreamUrl = new URL(incoming.pathname + incoming.search, env.UPSTREAM_ORIGIN);
    const ttl = Math.max(0, Number.parseInt(env.CACHE_TTL_SECONDS ?? "3", 10) || 0);

    const cache = caches.default;
    const cacheKey = new Request(upstreamUrl.toString(), { method: "GET" });
    if (request.method === "GET" && ttl > 0 && incoming.pathname === "/") {
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
    }

    try {
      const upstreamRes = await fetch(upstreamUrl.toString(), {
        method: request.method,
        headers: { Accept: request.headers.get("Accept") ?? "*/*" },
        signal: AbortSignal.timeout(4000)
      });
      const headers = new Headers(upstreamRes.headers);
      headers.set("Access-Control-Allow-Origin", "*");
      if (ttl > 0 && incoming.pathname === "/" && upstreamRes.ok) {
        headers.set("Cache-Control", `public, max-age=${ttl}`);
      }
      const response = new Response(upstreamRes.body, {
        status: upstreamRes.status,
        headers
      });
      if (request.method === "GET" && ttl > 0 && incoming.pathname === "/" && upstreamRes.ok) {
        ctx.waitUntil(cache.put(cacheKey, response.clone()));
      }
      return response;
    } catch {
      return new Response(JSON.stringify(FALLBACK_SENTENCE), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Access-Control-Allow-Origin": "*",
          "X-Hitokoto-Fallback": "edge"
        }
      });
    }
  }
};
```

> 若上游指向公共服务 `https://v1.hitokoto.cn`，请合理设置边缘缓存 TTL 并遵守公共接口频率约束；大流量站点请务必将 `UPSTREAM_ORIGIN` 指向您自己部署的实例。

### 模式 B：纯边缘无状态场景的权衡

若完全不希望维护源站服务器，可利用定时任务（如 GitHub Actions）拉取公开的 [sentences-bundle](https://sentences-bundle.hitokoto.cn) JSON 文件（数据结构详见 [语句包总览](/bundle/)，亦可在构建脚本中使用 [`@hitokoto/bundle-parser`](/bundle/parser/#typescript--javascripthitokotobundle-parser) 流式读取与校验）并写入 Cloudflare KV / R2 或直接打包进 Worker，由 Worker 按分类与长度在内存中抽取返回。但该方式需自行权衡以下差异：

- 不具备服务端原生的 `/status` 秒级滑窗统计与 `redb` 持久化。
- 若需支持 `charset=gbk`、`encode=js`、`callback` 与完整边界兼容行为，需在 Worker 中额外自行实现。

## <span id="配置文件"></span>配置文件速览

服务默认读取 `$HITOKOTO_DATA_DIR/config.yml`（可使用 `-c <path>` 指定），支持在首行声明远程 JSON Schema 获取编辑器自动补全与类型校验：

```yaml frame="code" title="config.yml" {1,3-4}
# yaml-language-server: $schema=https://raw.githubusercontent.com/hitokoto-osc/hitokoto-api/main/crates/hitokoto-api/config.schema.json
api_name: "edge-01"
server:
  hosts: ["127.0.0.1"]
  port: 8000
  compress_body: true
sentences:
  integrity: required
  sync_cron: "1 */30 * * * *"
requests:
  save_interval_ms: 10000
  hosts:
    - v1.hitokoto.cn
```

完整的字段说明、环境变量映射（`HITOKOTO_*` 双下划线规则）、启动 Banner 与 `/status?coverage=1` 监控详情，请继续阅读下一节 **[配置详解](/sentence/config/)**。
