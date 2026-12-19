import assert from "node:assert/strict";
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

const routes = baseline.pages.map(({ paths }) => base + paths[0].slice(1).replace(/\.html$/, "/"));
const assets = new Set();
async function verifyPage(page, index) {
  const path = routes[index];
  const html = await (await get(path, /text\/html/)).text();
  const $ = load(html);
  assert.equal($("title").text(), page.title, path);
  assert.equal($('link[rel="canonical"]').attr("href"), site + path, path);
  assert.equal($("html").attr("lang"), "zh-CN", path);
  assert.doesNotMatch(html, /googletagmanager\.com|googlesyndication\.com/);
  for (const el of $('[href^="/"], [src^="/"]')) {
    const url = $(el).attr("href") ?? $(el).attr("src");
    assert.ok(url.startsWith(base), `Incorrect base at ${path}: ${url}`);
    if (/\.(css|js|ico|png|webp)$/.test(url)) assets.add(url);
  }
  if (path === base) {
    assert.equal($(".hero .actions a").first().attr("href"), base + "introduce/");
  } else {
    const sidebar = $("nav.sidebar a")
      .toArray()
      .map((el) => $(el).attr("href"));
    assert.deepEqual(sidebar, routes, `Incorrect navigation on ${path}`);
  }
  await checkContent($, page);
  return $;
}

try {
  const documents = await Promise.all(baseline.pages.map(verifyPage));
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
  console.log(
    `Verified ${target} (${base}): ${documents.length} pages, content, links, copy payloads, ${assets.size} assets, search index and 404.`,
  );
} finally {
  await server.stop();
}
