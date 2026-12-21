# 一言开发者中心

[开发者中心](https://developer.hitokoto.cn/) 使用 Astro、Starlight、Expressive Code 和 Pagefind 构建静态文档。[GitHub Pages 镜像](https://hitokoto-osc.github.io/hitokoto-developer-docs/) 使用同一份源码和独立的路径前缀。

## 本地开发

使用 Node.js 24 和 `package.json` 指定的 pnpm 10。搜索索引在构建时生成，开发和构建均无需 Meilisearch 配置。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

- 在 `src/content/docs/` 编辑 Markdown 或 MDX。每页都要在 frontmatter 中设置 `title`。
- 在 `astro.config.ts` 配置侧栏、主题和代码高亮。在 `src/components/` 维护桌面导航、主题切换、搜索等组件。Pagefind 中文提示位于 `src/content/i18n/zh-CN.json`。
- 静态资源放在 `public/`。Markdown 站内链接与首页按钮以 `/` 开头并保留目录尾斜杠，构建时自动添加镜像前缀。组件中的站内路径使用 `import.meta.env.BASE_URL`。
- `pnpm docs:dev`、`pnpm docs:build` 和 `pnpm docs:serve` 分别对应 `pnpm dev`、`pnpm build` 和 `pnpm preview`。

## 验证修改

默认构建主站预览。浏览器测试通过 Playwright 使用本机 Chrome，拦截外部请求。手动查看构建结果和搜索功能可运行 `pnpm preview`。

```sh
pnpm lint
pnpm fmt:check
pnpm typecheck
pnpm build
pnpm test:preview
pnpm test:browser
```

镜像使用 `/hitokoto-developer-docs/` 前缀。请在同一终端设置构建、测试与预览的目标。每次构建都会重写 `dist/`。

```sh
export DOCS_TARGET=pages
pnpm build
pnpm test:preview
pnpm test:browser
unset DOCS_TARGET
```

PowerShell 使用 `$env:DOCS_TARGET = "pages"` 设置目标，使用 `Remove-Item Env:DOCS_TARGET` 恢复默认值。

`pnpm typecheck` 运行 `astro check`。构建会校验站内链接。预览测试验证标题、导航、锚点、代码复制内容、资源、搜索索引、广告开关、旧地址及 404。浏览器测试验证 7 个检索词的排名与键盘跳转、主题切换、返回顶部、禁用脚本与镜像兼容页。

[历史地址清单](tests/fixtures/vitepress-pages.json) 保留了 7 篇原文和 49 个标题锚点的兼容要求。增删页面或调整示例时，请同步复核清单、`scripts/check-content.mjs` 中的数量断言和 `scripts/build-aliases.mjs` 中的旧地址。Starlight 0.43.3 依赖的 MDX 版本暂时固定到 8.1.6，以免引入不同版本的 Markdown 处理器。升级时请复核该覆盖配置。

## 发布

PR 在两个独立任务中验证主站与镜像，均关闭 GA4 和 AdSense。推送到 `next` 会启动正式发布。合并前请按[上线与回滚清单](ops/astro-rollout.md) 确认 SSH 目标、源站路由、缓存和回滚准备。

- [构建工作流](.github/workflows/ci.yml) 检出完整历史以生成更新时间。仅正式主站任务同时设置 `DOCS_TARGET=main` 和 `DOCS_RELEASE=production`，在 6 篇正文页加载 GA4 与广告。
- [发布工作流](.github/workflows/cd.yml) 复用同一套构建和测试，按提交下载已验收的两份产物。主站通过 SSH 校验文件并切换版本，随后提交多吉云目录刷新。镜像发布到 `gh-pages` 分支。正式发布不再写入外部搜索索引。
