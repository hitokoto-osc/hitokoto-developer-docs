import { satteri } from "@astrojs/markdown-satteri";
import starlight from "@astrojs/starlight";
import {
  pluginCollapsibleSections,
  pluginCollapsibleSectionsTexts,
} from "@expressive-code/plugin-collapsible-sections";
import { pluginLineNumbers } from "@expressive-code/plugin-line-numbers";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";

const pages = process.env.DOCS_TARGET === "pages";
const base = pages ? "/hitokoto-developer-docs" : "/";

pluginCollapsibleSectionsTexts.overrideTexts("zh-CN", {
  collapsedLines: "展开或收起 {lineCount} 行",
});

export default defineConfig({
  site: pages ? "https://hitokoto-osc.github.io" : "https://developer.hitokoto.cn",
  base,
  publicDir: "./docs/public",
  markdown: {
    processor: satteri({
      mdastPlugins: [
        {
          name: "docs-base-links",
          link(node) {
            if (pages && /^\/(?!\/)/.test(node.url)) return { ...node, url: base + node.url };
          },
        },
      ],
    }),
  },
  trailingSlash: "always",
  build: { format: "directory" },
  integrations: [
    starlight({
      title: "一言开发者中心",
      favicon: "/favicon.ico",
      logo: { src: "./docs/public/logo.png" },
      lastUpdated: true,
      routeMiddleware: "./src/route-middleware.ts",
      editLink: { baseUrl: "https://github.com/hitokoto-osc/hitokoto-developer-docs/edit/next/" },
      tableOfContents: { minHeadingLevel: 2, maxHeadingLevel: 4 },
      customCss: ["./src/styles/docs.css"],
      components: { PageTitle: "./src/components/PageTitle.astro" },
      plugins: [starlightLinksValidator()],
      defaultLocale: "root",
      locales: { root: { label: "简体中文", lang: "zh-CN" } },
      sidebar: [
        { label: "序", items: [{ label: "主页", link: "/" }, "introduce"] },
        { label: "语句接口", items: ["sentence", "sentence/demo", "sentence/deploy"] },
        { label: "核心接口", items: ["core", "core/interface"] },
      ],
      expressiveCode: {
        themes: ["github-dark-default", "github-light-default"],
        minSyntaxHighlightingColorContrast: 5.5,
        plugins: [pluginLineNumbers(), pluginCollapsibleSections()],
        defaultProps: {
          collapseStyle: "collapsible-start",
          overridesByLang: { bash: { showLineNumbers: false }, text: { showLineNumbers: false } },
        },
      },
    }),
  ],
});
