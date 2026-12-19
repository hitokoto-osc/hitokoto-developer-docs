import assert from "node:assert/strict";
import { preview } from "astro";
import { chromium } from "playwright-core";
import baseline from "../tests/fixtures/vitepress-pages.json" with { type: "json" };

const pages = process.env.DOCS_TARGET === "pages";
const browser = await chromium.launch({ channel: "chrome" });
const server = await preview({ server: { host: "127.0.0.1", port: 0 } });
const base = `http://127.0.0.1:${server.port}/` + (pages ? "hitokoto-developer-docs/" : "");
const errors = [];

async function openPage(options = {}) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(10000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) =>
    route.request().url().startsWith(base) ? route.continue() : route.abort(),
  );
  return page;
}

const queries = [
  ["重置令牌", "core/interface/#用户信息"],
  ["请求参数", "sentence/#请求参数"],
  ["审核标记", "core/interface/#句子相关"],
  ["/auth/login", "core/interface/#身份认证"],
  ["min_length", "sentence/#请求参数"],
  ["from_who", "sentence/#返回信息"],
  ["docker-compose", "sentence/deploy/#使用-docker-compose-启动服务"],
];

async function checkSearch(page, [term, destination]) {
  await page.goto(base);
  await page.locator("dialog input").waitFor({ state: "attached" });
  await page.keyboard.press("Control+k");
  const input = page.locator("dialog input");
  await input.fill(term);
  const [path, id] = destination.split("#");
  const href = new URL(base + destination);
  await page.waitForFunction(
    (url) => [...document.querySelectorAll("dialog a")].some((link) => link.href === url),
    href.href,
  );
  const links = await page.locator("dialog a").evaluateAll((els) => els.map((el) => el.href));
  assert.match(await page.locator("dialog .pagefind-ui__message").textContent(), /找到 \d+ 条/);
  const rank = links.filter((url) => !url.includes("#")).indexOf(base + path) + 1;
  assert.ok(rank >= 1 && rank <= 3, term + " missing from top three pages");
  // Focus each intervening result with a real keypress, including section links.
  const steps = links.indexOf(href.href) + 1;
  for (let i = 0; i < steps; i++) {
    // oxlint-disable-next-line no-await-in-loop
    await page.keyboard.press("ArrowDown");
  }
  assert.equal(await page.evaluate(() => document.activeElement.href), href.href, term);
  await page.keyboard.press("Enter");
  await page.waitForURL(href.href);
  await page.locator(`[id="${id}"]`).waitFor();
  console.log(`${term} → ${destination} (#${rank})`);
}

async function checkTheme(page) {
  await page.goto(base + "sentence/");
  const picker = page.locator(".theme-picker select:visible");
  await picker.selectOption("dark");
  await page.locator("html[data-theme=dark]").waitFor();
  await page.reload();
  assert.equal(await picker.inputValue(), "dark");
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await picker.selectOption("auto");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.locator("html[data-theme=dark]").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.evaluate(() => window.scrollTo(0, 800));
  await page.getByRole("button", { name: "返回顶部" }).click();
  await page.waitForFunction(() => scrollY === 0);
}

async function checkAlias(path) {
  const page = await openPage();
  const query = "?lang=zh&src=a%2Bb#_top";
  await page.goto(base + path.slice(1) + query);
  await page.waitForURL(base + path.slice(1, -5) + "/" + query);
  await page.close();
}

try {
  const page = await openPage({ colorScheme: "light" });
  await page.goto(base);
  const shortcuts = page.getByRole("navigation", { name: "快捷导航" });
  assert.ok(await shortcuts.isVisible());
  assert.ok(!(await page.getByRole("navigation", { name: "一言相关" }).isVisible()));
  await page.locator("dialog input").waitFor({ state: "attached" });
  await page.keyboard.press("Meta+k");
  await page.locator("dialog input").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "hidden" });
  for (const query of queries) {
    // oxlint-disable-next-line no-await-in-loop
    await checkSearch(page, query);
  }
  await checkTheme(page);
  await page.goto(base + "missing-page/");
  assert.ok(await page.locator("#hitokoto").textContent());

  const plain = await openPage({ javaScriptEnabled: false });
  await plain.setViewportSize({ width: 390, height: 844 });
  await plain.goto(base);
  assert.equal(await plain.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.ok(!(await plain.getByRole("navigation", { name: "快捷导航" }).isVisible()));
  await plain.goto(base + "core/interface/");
  assert.ok((await plain.locator("main pre").count()) > 0);
  await plain.goto(base + "missing-page/");
  assert.ok(await plain.locator("#hitokoto").textContent());
  if (pages) {
    await Promise.all(
      baseline.pages
        .map(({ paths }) => paths[0])
        .filter((path) => path.endsWith(".html"))
        .map(checkAlias),
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.stop();
}
