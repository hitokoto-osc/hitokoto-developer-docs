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
      logo: { src: "./public/logo.png" },
      lastUpdated: true,
      routeMiddleware: "./src/route-middleware.ts",
      editLink: { baseUrl: "https://github.com/hitokoto-osc/hitokoto-developer-docs/edit/next/" },
      tableOfContents: { minHeadingLevel: 2, maxHeadingLevel: 4 },
      customCss: ["./src/styles/docs.css"],
      social: [
        { icon: "telegram", label: "Telegram", href: "https://t.me/hitokoto" },
        { icon: "github", label: "GitHub", href: "https://github.com/hitokoto-osc" },
      ],
      components: {
        PageFrame: "./src/components/PageFrame.astro",
        PageTitle: "./src/components/PageTitle.astro",
        SocialIcons: "./src/components/SocialIcons.astro",
        ThemeSelect: "./src/components/ThemeSelect.astro",
        Search: "./src/components/Search.astro",
        Head: "./src/components/Head.astro",
        TableOfContents: "./src/components/TableOfContents.astro",
        MobileMenuFooter: "./src/components/MobileMenuFooter.astro",
        Footer: "./src/components/Footer.astro",
      },
      plugins: [starlightLinksValidator()],
      defaultLocale: "root",
      locales: { root: { label: "简体中文", lang: "zh-CN" } },
      sidebar: [
        { label: "序", items: [{ label: "主页", link: "/" }, "introduce"] },
        {
          label: "语句接口",
          items: [
            "sentence",
            "sentence/demo",
            "sentence/deploy",
            "sentence/config",
            "sentence/migration",
          ],
        },
        { label: "核心接口", items: ["core", "core/interface"] },
      ],
      expressiveCode: {
        themes: ["github-dark-default", "github-light-default"],
        minSyntaxHighlightingColorContrast: 5.5,
        plugins: [pluginLineNumbers(), pluginCollapsibleSections()],
        styleOverrides: {
          borderRadius: "0.625rem",
          borderWidth: "1px",
          codeFontSize: "0.84375rem",
          codeLineHeight: "1.65",
          codePaddingBlock: "0.85rem",
          codePaddingInline: "1.1rem",
          uiPaddingBlock: "0.35rem",
          uiPaddingInline: "1rem",
          frames: {
            editorTabBorderRadius: "0.55rem",
            editorActiveTabIndicatorHeight: "2px",
            editorActiveTabIndicatorTopColor: "var(--sl-color-accent)",
          },
        },
        defaultProps: {
          collapseStyle: "collapsible-start",
          overridesByLang: { bash: { showLineNumbers: false }, text: { showLineNumbers: false } },
        },
      },
    }),
  ],
});
