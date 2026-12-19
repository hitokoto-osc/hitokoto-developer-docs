# Astro 切换预演与回滚

本轮只验证构建产物。`next` 的 CD 仍发布 VitePress。以下配置用于隔离预演，正式切换时再变更发布流程和源站。

## 构建两个独立产物

- [ ] 保留上一版主站整包、Nginx 配置、CDN 规则、Pages 发布提交及对应的 Meilisearch 索引。记录版本和回滚负责人。先在预演环境做一次完整恢复。
- [ ] 两个目标分别在干净工作区安装锁定依赖。每个目标都依次运行 `pnpm build`、`pnpm test:preview`、`pnpm test:browser`，将各自的 `dist/` 单独归档，避免覆盖或混发。
- [ ] 主站预览设 `DOCS_TARGET=main`，不设 `DOCS_RELEASE`。仅正式主站发布任务同时设置 `DOCS_TARGET=main` 和 `DOCS_RELEASE=production`。在构建和测试步骤保持一致。核对 6 篇内页各有一份 GA4、一个 AdSense 加载脚本和两个广告位。首页和 404 均不加载。预演拦截外部请求，避免产生真实曝光。
- [ ] 镜像设 `DOCS_TARGET=pages`，不传正式开关。确认资源、导航和搜索使用 `/hitokoto-developer-docs/` 前缀，全文无 Google 统计及广告标签。Pages 仅发布该产物。主站通过 SSH 将主站包上传到新目录，校验后原子切换，保留旧目录。
- [ ] 两份产物都检查 7 个目录页、49 个旧锚点、静态 404 和搜索。保留旧站索引直至回滚窗口结束，Astro 无需写入 Meilisearch。

## 主站 Nginx

在测试虚拟主机中替换旧的首页兜底。先用 302 验证，待回滚窗口结束且确认永久迁移后再把重定向改成 308。下例放在已设置站点根目录的 `server` 中，按现有配置检查其他 location 的优先级，运行 `nginx -t` 通过后重载。

```nginx
index index.html;
error_page 404 /404.html;

location = /introduce           { return 302 /introduce/$is_args$args; }
location = /introduce.html      { return 302 /introduce/$is_args$args; }
location = /sentence/demo       { return 302 /sentence/demo/$is_args$args; }
location = /sentence/demo.html  { return 302 /sentence/demo/$is_args$args; }
location = /sentence/deploy     { return 302 /sentence/deploy/$is_args$args; }
location = /sentence/deploy.html { return 302 /sentence/deploy/$is_args$args; }
location = /core/interface      { return 302 /core/interface/$is_args$args; }
location = /core/interface.html { return 302 /core/interface/$is_args$args; }

location / {
    try_files $uri $uri/ =404;
}
```

- [ ] `/`、`/sentence/`、`/core/` 及其 `index.html` 文件继续直接访问。核验上述 8 条规则一次跳到带尾斜杠的 HTTPS 地址。若 CDN 回源使用 HTTP，确保边缘响应的 Location 保持公网 HTTPS 域名，必要时在源站使用相对重定向。
- [ ] 逐条比对 [旧站清单](../tests/fixtures/vitepress-pages.json) 中的标题、正文及锚点。用浏览器访问 `/core/interface.html?src=old#身份认证`，检查参数保留且滚动至身份认证。片段由浏览器保留，不会发送给 Nginx。随机不存在的页面必须返回 HTTP 404 并显示返回首页入口。
- [ ] Pages 的四个旧 `.html` 页面通过 `location.replace` 保留查询参数和片段，禁用脚本时提供可点击的规范地址。实测无后缀地址是否解析为目录。Pages 无法配置主站的 HTTP 跳转规则。

## CDN 与回滚

- [ ] 先绕过 CDN 验源站，再核验多吉云边缘。透传路径和查询参数，关闭 SPA 首页改写和 404 转 200。预演阶段不缓存重定向、错误页或带参数的响应。若边缘配置跳转，使用与源站相同的八个精确匹配，避免重复跳转。
- [ ] HTML、站点地图和 `/pagefind/` 的入口文件短缓存或重新验证。仅指纹资源使用长缓存。核验 `/_astro/`、`/pagefind/` 下 JS、CSS、WASM 与索引分片能加载，响应内容没有被改写为首页 HTML。
- [ ] 切换后刷新主站域名目录缓存，覆盖旧无后缀地址、`.html`、新目录、404 负缓存与搜索资源。等刷新任务成功后，分别复测冷、热缓存的状态码、Location、标题、旧锚点与七个检索词。
- [ ] 若正文、资源、检索、旧地址或 404 检查失败，暂停后续发布，恢复上一版目录和 Nginx/CDN 配置，校验配置后重载。镜像独立恢复原 Pages 提交。恢复旧版 CD 与对应搜索索引，再刷新缓存，复测两端并记录失败项和恢复版本。客户端已缓存的永久跳转无法通过 CDN 刷新撤销。
