import { writeFile } from "node:fs/promises";

// Run after Astro has finished the sitemap and Pagefind index. Only Pages needs HTML shims.
if (process.env.DOCS_TARGET === "pages") {
  const slugs = ["introduce", "sentence/demo", "sentence/deploy", "core/interface"];
  await Promise.all(
    slugs.map((slug) => {
      const path = `/hitokoto-developer-docs/${slug}/`;
      return writeFile(
        `dist/${slug}.html`,
        `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<link rel="canonical" href="https://hitokoto-osc.github.io${path}">
<title>页面已迁移 | 一言开发者中心</title>
<body data-pagefind-ignore>
<p>页面已迁移，<a href="${path}">前往新地址</a>。</p>
<script>location.replace("${path}" + location.search + location.hash)</script>
</body>
</html>
`,
      );
    }),
  );
}
