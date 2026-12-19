import starlight from "@astrojs/starlight";
import { pluginCollapsibleSections } from "@expressive-code/plugin-collapsible-sections";
import { pluginLineNumbers } from "@expressive-code/plugin-line-numbers";
import { defineConfig } from "astro/config";

const pages = process.env.DOCS_TARGET === "pages";

export default defineConfig({
  site: pages ? "https://hitokoto-osc.github.io" : "https://developer.hitokoto.cn",
  base: pages ? "/hitokoto-developer-docs" : "/",
  publicDir: "./docs/public",
  trailingSlash: "always",
  build: { format: "directory" },
  integrations: [
    starlight({
      title: "一言开发者中心",
      favicon: "/favicon.ico",
      defaultLocale: "root",
      locales: { root: { label: "简体中文", lang: "zh-CN" } },
      sidebar: [
        { label: "首页", link: "/" },
        { label: "语句接口", items: [{ slug: "sentence/demo" }] },
      ],
      expressiveCode: {
        themes: ["github-dark-default", "github-light-default"],
        minSyntaxHighlightingColorContrast: 5.5,
        plugins: [pluginLineNumbers(), pluginCollapsibleSections()],
        defaultProps: { overridesByLang: { bash: { showLineNumbers: false } } },
      },
    }),
  ],
});
