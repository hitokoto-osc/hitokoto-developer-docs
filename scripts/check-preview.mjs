import assert from "node:assert/strict";
import { preview } from "astro";
import baseline from "../tests/fixtures/vitepress-pages.json" with { type: "json" };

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

try {
  const assets = new Set();
  await Promise.all(
    ["", "sentence/demo/"].map(async (route) => {
      const path = base + route;
      const html = await (await get(path, /text\/html/)).text();
      const oldPath = route ? "/" + route.slice(0, -1) : "/";
      const page = baseline.pages.find((entry) => entry.paths.includes(oldPath));
      assert.ok(page, `Missing baseline for ${path}`);
      assert.ok(html.includes(`<title>${page.title}</title>`), `Unexpected title at ${path}`);
      assert.ok(
        html.includes(`rel="canonical" href="${site}${path}"`),
        `Wrong canonical at ${path}`,
      );
      assert.match(html, /<html [^>]*lang="zh-CN"/);
      assert.doesNotMatch(html, /googletagmanager\.com|googlesyndication\.com/);
      for (const [, url] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
        assert.ok(url.startsWith(base), `Incorrect base at ${path}: ${url}`);
        if (/\.(css|js|ico)$/.test(url)) assets.add(url);
      }
      if (route === "") {
        assert.ok(html.includes(`href="${base}sentence/demo/"`), "Missing sample link");
      } else {
        assert.match(html, /data-language="json"/);
        assert.match(html, /class="ln"/);
        assert.match(html, /<details class="ec-section/);
        assert.match(html, /class="frame is-terminal/);
      }
    }),
  );

  const types = { css: /text\/css/, js: /javascript/, ico: /image\// };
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
  assert.ok(index.languages["zh-cn"]?.page_count >= 2, "Missing Chinese search index");
  const missing = await fetch(origin + base + "missing-page/", { redirect: "manual" });
  assert.equal(missing.status, 404, "Unknown routes must not return the home page");
  console.log(
    `Verified ${target} (${base}): home, demo, ${assets.size} assets, search index and 404.`,
  );
} finally {
  await server.stop();
}
