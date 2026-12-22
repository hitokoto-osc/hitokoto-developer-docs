import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { preview } from "astro";
import { load } from "cheerio";
import baseline from "../tests/fixtures/vitepress-pages.json" with { type: "json" };
import { checkContent, checkInventory } from "./check-content.mjs";

const target = process.env.DOCS_TARGET ?? "main";
assert.ok(["main", "pages"].includes(target), `Unknown DOCS_TARGET: ${target}`);
const base = target === "pages" ? "/hitokoto-developer-docs/" : "/";
const site =
  target === "pages" ? "https://hitokoto-osc.github.io" : "https://developer.hitokoto.cn";
const server = await preview({ server: { host: "127.0.0.1", port: 0 } });
const origin = `http://127.0.0.1:${server.port}`;

async function get(path, type) {
  assert.ok(path.startsWith(base) && !path.startsWith("//"), `Outside ${base}: ${path}`);
  const response = await fetch(origin + path, {
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, 200, `${path} returned ${response.status}`);
  assert.match(response.headers.get("content-type") ?? "", type, path);
  return response;
}

const extraDeployPages = [
  {
    source: "docs/sentence/deploy/docker.md",
    paths: ["/sentence/deploy/docker/"],
    title: "Docker 与 Compose 部署 | 一言开发者中心",
    anchors: [
      "镜像标签说明",
      "单容器快速启动",
      "使用-docker-compose-启动服务",
      "变体切换升级与回滚",
    ],
  },
  {
    source: "docs/sentence/deploy/binary.md",
    paths: ["/sentence/deploy/binary/"],
    title: "二进制、源码与 Systemd | 一言开发者中心",
    anchors: [
      "获取预编译二进制或准备-rust-环境",
      "源码编译",
      "启动程序",
      "linux-systemd-守护单元",
      "反向代理示例nginx--caddy",
    ],
  },
  {
    source: "docs/sentence/deploy/edge.md",
    paths: ["/sentence/deploy/edge/"],
    title: "Cloudflare Workers 与边缘接入 | 一言开发者中心",
    anchors: [
      "模式-aworker-作为边缘反代与缓存层",
      "模式-b官方-serverless-运行时hitokoto-api-worker",
      "存储选型cloudflare-r2推荐与-d1实验性",
      "三种句库同步模式",
      "cloudflare-workers-档位与性能边界",
      "与-rust-hitokoto-api-v3-的行为差异",
    ],
  },
];

const extraSentencePages = [
  {
    source: "docs/sentence/config.md",
    paths: ["/sentence/config/"],
    title: "配置详解 | 一言开发者中心",
    anchors: [
      "配置详解",
      "配置文件查找与优先级",
      "json-schema-编辑器智能提示",
      "yaml-全量配置参考",
      "环境变量规则hitokoto_",
      "本地数据目录与存储结构",
      "健康检查与监控端点",
      "生产完整配置示例",
    ],
  },
  {
    source: "docs/sentence/migration.md",
    paths: ["/sentence/migration/"],
    title: "迁移与运维 | 一言开发者中心",
    anchors: [
      "迁移与运维",
      "v2-与-v3-核心差异",
      "环境变量重命名对照表",
      "容器与数据卷迁移步骤",
      "历史请求统计迁移",
      "安全回滚与再次升级",
    ],
  },
];

const extraBundlePages = [
  {
    source: "docs/bundle/index.md",
    paths: ["/bundle/"],
    title: "语句包总览 | 一言开发者中心",
    anchors: [
      "分发镜像与引入方式",
      "目录布局与协议版本",
      "数据结构参考",
      "完整性校验与路径安全规则",
      "开源许可与使用须知agpl-30",
    ],
  },
  {
    source: "docs/bundle/explorer.md",
    paths: ["/bundle/explorer/"],
    title: "在线解析器 | 一言开发者中心",
    anchors: [
      "使用说明与校验机制",
      "三种数据源模式",
      "按需流式解码与-eof-完整性验证",
      "常见问题排查",
    ],
  },
  {
    source: "docs/bundle/parser/index.md",
    paths: ["/bundle/parser/"],
    title: "解析器使用指南 | 一言开发者中心",
    anchors: [
      "选择语言-sdk-或在线体验",
      "官方实现与协议兼容矩阵",
      "共同设计契约与安全语义",
      "稳定错误码对照",
    ],
  },
  {
    source: "docs/bundle/parser/js.md",
    paths: ["/bundle/parser/js/"],
    title: "JavaScript / TypeScript | 一言开发者中心",
    anchors: [
      "安装",
      "快速上手",
      "浏览器离线流customsource--filestream",
      "openbundlesource-options-参数与方法",
      "共享类型与-json-schema-导出",
      "错误处理parseerror",
    ],
  },
  {
    source: "docs/bundle/parser/rust.md",
    paths: ["/bundle/parser/rust/"],
    title: "Rust | 一言开发者中心",
    anchors: ["安装与依赖配置", "代码示例", "核心选项与类型参考", "错误处理parseerror"],
  },
];

const allPages = [
  ...baseline.pages.slice(0, 5),
  ...extraDeployPages,
  ...extraSentencePages,
  ...extraBundlePages,
  ...baseline.pages.slice(5),
];
const routes = allPages.map(({ paths }) => base + paths[0].slice(1).replace(/\.html$/, "/"));
const assets = new Set();
async function verifyPage(page, index) {
  const path = routes[index];
  const html = await (await get(path, /text\/html/)).text();
  const $ = load(html);
  assert.equal($("title").text(), page.title, path);
  assert.equal($('link[rel="canonical"]').attr("href"), site + path, path);
  assert.equal($("html").attr("lang"), "zh-CN", path);
  if (target === "main" && process.env.DOCS_RELEASE === "production" && path !== base) {
    assert.equal($('script[src*="googletagmanager.com"]').length, 1, path);
    assert.equal($('script[src*="googlesyndication.com"]').length, 1, path);
    for (const slot of ["1137431788", "7449637304"]) {
      assert.equal($(`[data-pagefind-ignore] ins[data-ad-slot="${slot}"]`).length, 1, path);
    }
  } else {
    assert.doesNotMatch(html, /googletagmanager\.com|googlesyndication\.com|adsbygoogle/);
  }
  for (const el of $('[href^="/"], [src^="/"]')) {
    const url = $(el).attr("href") ?? $(el).attr("src");
    assert.ok(url.startsWith(base), `Incorrect base at ${path}: ${url}`);
    if (/\.(css|js|ico|png|webp)$/.test(url)) assets.add(url);
  }
  if (path === base) {
    assert.equal($(".hero .actions a").first().attr("href"), base + "introduce/");
    assert.equal($("footer a, footer time").length, 0, "Home page has document controls");
    assert.deepEqual(
      $('header nav[aria-label="快捷导航"] a')
        .toArray()
        .map((link) => $(link).attr("href")),
      [
        base,
        base + "sentence/",
        base + "core/",
        "https://hitokoto.cn/",
        "https://hitokoto.cn/status",
        "https://hitokoto.cn/about",
      ],
    );
    assert.equal(
      $('.credits > nav[aria-label="一言相关"]').length,
      0,
      "Related links must live in header dropdown, not footer",
    );
  } else {
    const sidebar = $('nav.sidebar a[href^="/"]')
      .toArray()
      .map((el) => $(el).attr("href"));
    assert.deepEqual(sidebar, routes, `Incorrect navigation on ${path}`);
    assert.equal(
      $('.credits a[href^="https://hitokoto.cn"]').length,
      0,
      "Doc footer credits must not include related links",
    );
  }
  await checkContent($, page);
  return $;
}

try {
  const documents = await Promise.all(allPages.map(verifyPage));
  checkInventory(documents);
  const idsByPath = new Map(
    documents.map(($, i) => [
      routes[i],
      new Set(
        $("[id]")
          .toArray()
          .map((node) => node.attribs.id),
      ),
    ]),
  );
  for (const [i, $] of documents.entries()) {
    for (const el of $("a[href]")) {
      const url = new URL($(el).attr("href"), origin + routes[i]);
      if (url.origin !== origin) continue;
      const dest = idsByPath.get(url.pathname);
      assert.ok(dest, `Broken link on ${routes[i]}: ${url.pathname}`);
      if (url.hash) {
        const id = decodeURIComponent(url.hash.slice(1));
        assert.ok(dest.has(id), `Broken fragment: ${url}`);
      }
    }
  }

  const types = {
    css: /text\/css/,
    js: /javascript/,
    ico: /image\//,
    png: /image\/png/,
    webp: /image\/webp/,
  };
  for (const ext of Object.keys(types)) {
    assert.ok(
      [...assets].some((url) => url.endsWith("." + ext)),
      `No ${ext} asset found`,
    );
  }
  await Promise.all(
    [...assets].map(async (url) => {
      const response = await get(url, types[url.split(".").at(-1)]);
      await response.arrayBuffer();
    }),
  );
  const index = await (await get(base + "pagefind/pagefind-entry.json", /json/)).json();
  assert.equal(
    index.languages["zh-cn"]?.page_count,
    documents.length,
    "Incomplete Chinese search index",
  );
  const missing = await fetch(origin + base + "missing-page/", { redirect: "manual" });
  assert.equal(missing.status, 404, "Unknown routes must not return the home page");
  const errorPage = await missing.text();
  assert.doesNotMatch(errorPage, /googletagmanager\.com|googlesyndication\.com|adsbygoogle/);
  const $error = load(errorPage);
  assert.ok($error("#hitokoto").text().trim());
  assert.equal($error(".hero .actions a").attr("href"), base);

  const sitemap = load(await (await get(base + "sitemap-0.xml", /xml/)).text(), { xml: true });
  assert.deepEqual(
    sitemap("loc")
      .toArray()
      .map((el) => sitemap(el).text())
      .toSorted(),
    routes.map((path) => site + path).toSorted(),
  );
  const aliases = baseline.pages
    .map(({ paths }) => paths[0])
    .filter((path) => path.endsWith(".html"));
  assert.equal(aliases.length, 4);
  await Promise.all(
    aliases.map(async (path) => {
      assert.equal(existsSync("dist" + path), target === "pages", path);
      if (target !== "pages") return;
      const $ = load(await (await get(base + path.slice(1), /html/)).text());
      const canonical = base + path.slice(1, -5) + "/";
      assert.equal($('meta[name="robots"]').attr("content"), "noindex");
      assert.equal($('link[rel="canonical"]').attr("href"), site + canonical);
      assert.equal($("[data-pagefind-ignore] a").attr("href"), canonical);
    }),
  );
  console.log(
    `Verified ${target} (${base}): ${documents.length} pages, content, links, copy payloads, ${assets.size} assets, search index and 404.`,
  );
} finally {
  await server.stop();
}
