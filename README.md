# 一言开发者中心

[一言开发者中心](https://developer.hitokoto.cn/) 正在从 VitePress 迁移到 Astro 和 Starlight。
`migrate/astro` 是集成分支。当前 Astro 站点仅包含首页和语句接口示例，完整的旧站保留在 `docs/`。

## 本地开发

使用 Node.js 24 和 `package.json` 中指定的 pnpm 10。首次安装后运行开发服务器。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

在 `src/content/docs/` 中编辑 Markdown 或 MDX。每页都需要在 frontmatter 中设置 `title`。
导航和 Expressive Code 的双主题、行号及折叠设置位于 `astro.config.ts`。
开发服务器不生成 Pagefind 索引，测试搜索请先构建再预览。

## 构建与验证

```sh
pnpm lint
pnpm fmt:check
pnpm typecheck
pnpm build
pnpm test:preview
```

`pnpm typecheck` 运行 `astro check`。`pnpm test:preview` 会临时启动本地服务器，
检查首页和示例页的标题、链接、资源、代码高亮、中文搜索索引与 404 状态。手动浏览请运行 `pnpm preview`。

默认构建主站，路径前缀为 `/`。镜像使用 `/hitokoto-developer-docs/`。
验证镜像时，在同一终端为构建和预览设置相同的目标。两次构建都会重写 `dist/`。

```sh
export DOCS_TARGET=pages
pnpm build
pnpm test:preview
unset DOCS_TARGET
```

在 PowerShell 中使用 `$env:DOCS_TARGET = "pages"` 设置目标，使用 `Remove-Item Env:DOCS_TARGET` 恢复默认值。
更换目标后请重新构建。

## 迁移与贡献

- [旧站基线](tests/fixtures/vitepress-pages.json) 取自与源码对应的 `gh-pages` 提交。
  清单记录 7 篇文档的标题、需兼容的路径和 49 个标题锚点。
  `paths` 包含旧站输出路径与历史链接形式。当前测试只检查已迁移的两个页面标题，后续迁移时再逐页验证旧链接和锚点。
- Starlight 0.43.3 使用 `@astrojs/markdown-satteri` 0.4.x，因此暂时将它依赖的 `@astrojs/mdx` 固定为 8.1.6。
  升级 Starlight 时请复核并移除已不需要的覆盖配置。
- 旧站仍可用 `pnpm docs:dev`、`pnpm typecheck:legacy`、`pnpm docs:build` 和 `pnpm docs:serve`。
  旧站的搜索配置见 `.env.example`，构建产物在 `docs/.vitepress/dist/`。为保持基线，暂不对两个会被新版 Oxfmt 改写的旧站文件重新排版。
- 迁移 PR 请提交到 `migrate/astro`。CI 对主站和镜像分别构建和预览，不使用部署凭据。
  仅推送到 `next` 会触发原有发布流程。
