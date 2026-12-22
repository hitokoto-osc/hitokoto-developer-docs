import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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
  ["docker-compose", "sentence/deploy/docker/#使用-docker-compose-启动服务"],
  ["latest-alpine", "sentence/deploy/docker/#镜像标签说明"],
  ["R2_SYNC_ENABLED", "sentence/deploy/edge/#三种句库同步模式"],
  ["protocol_version", "bundle/#清单文件versionjson"],
  ["openBundle", "bundle/parser/js/#openbundlesource-options-参数与方法"],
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
    (url) =>
      document.querySelectorAll("dialog .pagefind-ui__loading").length === 0 &&
      [...document.querySelectorAll("dialog a")].some((link) => link.href === url),
    href.href,
  );
  const links = await page.locator("dialog a").evaluateAll((els) => els.map((el) => el.href));
  assert.match(await page.locator("dialog .pagefind-ui__message").textContent(), /找到 \d+ 条/);
  const rank = links.filter((url) => !url.includes("#")).indexOf(base + path) + 1;
  assert.ok(rank >= 1 && rank <= 4, term + " missing from top four pages");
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

async function checkHeaderDropdown(page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(base);
  const trigger = page.locator('header .nav-dropdown__trigger:has-text("一言相关")');
  await trigger.waitFor({ state: "visible" });
  await trigger.click();
  assert.equal(await trigger.getAttribute("aria-expanded"), "true");
  const menuItems = page.locator('header .nav-dropdown__menu a[role="menuitem"]');
  await menuItems.first().waitFor({ state: "visible" });
  assert.deepEqual(await menuItems.evaluateAll((els) => els.map((el) => el.getAttribute("href"))), [
    "https://hitokoto.cn/",
    "https://hitokoto.cn/status",
    "https://hitokoto.cn/about",
  ]);
  await page.keyboard.press("Escape");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
}

async function checkBackToTop(page, label) {
  await page.evaluate(() => window.scrollTo({ top: 900, behavior: "instant" }));
  const button = page.getByRole("button", { name: "返回顶部" });
  await button.waitFor({ state: "visible" });
  await page.waitForFunction(() => {
    const el = document.getElementById("back-to-top");
    return el && Number(el.dataset.progress) > 0;
  });
  const dashOffsetBefore = await page.evaluate(() => {
    const ring = document.querySelector("#back-to-top .btt-ring-progress");
    return Number.parseFloat(ring?.style.strokeDashoffset || "126");
  });
  assert.ok(dashOffsetBefore < 125, `${label}: progress ring did not advance`);
  await button.click();
  await page.waitForFunction(() => window.scrollY === 0);
}

const extraRoutes = [
  "sentence/deploy/docker/",
  "sentence/deploy/binary/",
  "sentence/deploy/edge/",
  "sentence/config/",
  "sentence/migration/",
  "bundle/",
  "bundle/explorer/",
  "bundle/parser/",
  "bundle/parser/js/",
  "bundle/parser/rust/",
];

async function checkCodeBlocksAndGroups(page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  // Stub clipboard.writeText to capture exact copied payloads across all code blocks.
  await page.addInitScript(() => {
    window.copiedPayloads = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.copiedPayloads.push(text);
        },
      },
    });
  });

  const routes = [
    ...baseline.pages.map(({ paths }) => paths[0].slice(1).replace(/\.html$/, "/")),
    ...extraRoutes,
  ];
  let totalCopyButtons = 0;
  let totalCollapsibles = 0;

  for (const route of routes) {
    // oxlint-disable-next-line no-await-in-loop
    await page.goto(base + route);
    // oxlint-disable-next-line no-await-in-loop
    const summary = await page.evaluate(async () => {
      const blocks = [...document.querySelectorAll(".expressive-code")];
      let copied = 0;
      const issues = [];
      for (const block of blocks) {
        const frame = block.querySelector(".frame");
        const pre = block.querySelector("pre[data-language]");
        const btn = block.querySelector("button[data-code]");
        if (!frame || !pre || !btn) {
          issues.push("Missing frame, pre, or copy button");
          continue;
        }
        const lang = pre.getAttribute("data-language");
        const afterContent = getComputedStyle(pre, "::after").content;
        if (afterContent !== `"${lang}"`) {
          issues.push(`Expected ::after language "${lang}", got ${afterContent}`);
        }
        const inTabs = Boolean(block.closest("starlight-tabs"));
        const radiusTarget = inTabs ? block.closest("starlight-tabs") : frame;
        if (Number.parseFloat(getComputedStyle(radiusTarget).borderTopLeftRadius) < 8) {
          issues.push(`Expected rounded corners on ${inTabs ? "code group" : lang}`);
        }
        const expectedCode = btn.getAttribute("data-code").replaceAll("\x7f", "\n");
        const beforeCount = window.copiedPayloads.length;
        btn.click();
        if (window.copiedPayloads.length !== beforeCount + 1) {
          issues.push(`Copy button did not invoke clipboard for ${lang}`);
          continue;
        }
        const actualCode = window.copiedPayloads.at(-1);
        if (actualCode !== expectedCode) {
          issues.push(`Clipboard mismatch for ${lang}`);
          continue;
        }
        if (lang === "shell") {
          const lines = [...block.querySelectorAll(".ec-line")];
          const promptLines = lines.filter((line) => line.classList.contains("is-shell-prompt"));
          if (promptLines.length === 0) {
            issues.push("Expected at least one .is-shell-prompt line on shell block");
            continue;
          }
          for (const line of lines) {
            const codeEl = line.querySelector(".code");
            if (!codeEl) continue;
            const beforeStyle = getComputedStyle(codeEl, "::before");
            if (line.classList.contains("is-shell-prompt")) {
              if (beforeStyle.content !== '"$"') {
                issues.push(
                  `Expected "$" ::before on shell prompt line, got ${beforeStyle.content}`,
                );
              }
              if (beforeStyle.userSelect !== "none") {
                issues.push(`Expected non-selectable shell prompt, got ${beforeStyle.userSelect}`);
              }
              if ((codeEl.textContent ?? "").trimStart().startsWith("$ ")) {
                issues.push("Shell prompt leaked into DOM text content");
              }
            } else if (beforeStyle.content === '"$"') {
              issues.push("Unexpected shell prompt on continuation/comment line");
            }
          }
          if (/^\s*\$\s/m.test(actualCode)) {
            issues.push("Shell prompt leaked into copied clipboard payload");
            continue;
          }
        }
        copied++;
      }

      const detailsList = [...document.querySelectorAll(".expressive-code .ec-section details")];
      let toggled = 0;
      for (const details of detailsList) {
        const summaryEl = details.querySelector("summary");
        if (!summaryEl) continue;
        const initialOpen = details.open;
        summaryEl.click();
        if (details.open === initialOpen) {
          issues.push("Collapsible section failed to expand");
          continue;
        }
        summaryEl.click();
        if (details.open !== initialOpen) {
          issues.push("Collapsible section failed to collapse");
          continue;
        }
        toggled++;
      }
      return { copied, toggled, issues };
    });
    assert.deepEqual(summary.issues, [], `Codeblock issues on ${route}`);
    totalCopyButtons += summary.copied;
    totalCollapsibles += summary.toggled;
  }

  assert.ok(
    totalCopyButtons >= 60,
    `Expected >= 60 codeblock copy buttons, got ${totalCopyButtons}`,
  );
  assert.equal(totalCollapsibles, 4, "Expected all 4 collapsible sections to toggle");

  // Verify unified Code Groups on /sentence/demo/
  await page.goto(base + "sentence/demo/");
  const tabLabels = [
    "接口选择器",
    "Fetch API",
    "Axios",
    "jQuery",
    "XMLHttpRequest",
    "cURL",
    "Python (httpx)",
    "Python (requests)",
    "Go",
    "Rust (reqwest)",
  ];
  for (const label of tabLabels) {
    const tab = page.locator("starlight-tabs").getByRole("tab", { name: label });
    // oxlint-disable-next-line no-await-in-loop
    await tab.click();
    // oxlint-disable-next-line no-await-in-loop
    assert.equal(await tab.getAttribute("aria-selected"), "true");
  }
  // Ensure cURL inside Code Group has no nested terminal header chrome
  await page.locator("starlight-tabs").getByRole("tab", { name: "cURL" }).click();
  const visibleGroupHeaders = await page.evaluate(
    () =>
      [...document.querySelectorAll("starlight-tabs .expressive-code .frame .header")].filter(
        (el) => getComputedStyle(el).display !== "none",
      ).length,
  );
  assert.equal(visibleGroupHeaders, 0, "Code Group must not render nested frame headers");
  // Verify unified Code Groups on /bundle/parser/js/ and /bundle/parser/rust/
  await page.goto(base + "bundle/parser/js/");
  const bundleJsTabs = [
    "pnpm",
    "npm",
    "bun",
    "远端 CDN（推荐）",
    "本地目录（ESM）",
    "批量流式（batch）",
    "浏览器（esm.run）",
    "CommonJS（require）",
  ];
  for (const label of bundleJsTabs) {
    const tab = page.locator("starlight-tabs").getByRole("tab", { name: label, exact: true });
    // oxlint-disable-next-line no-await-in-loop
    await tab.click();
    // oxlint-disable-next-line no-await-in-loop
    assert.equal(await tab.getAttribute("aria-selected"), "true");
  }
  const visibleBundleJsGroupHeaders = await page.evaluate(
    () =>
      [...document.querySelectorAll("starlight-tabs .expressive-code .frame .header")].filter(
        (el) => getComputedStyle(el).display !== "none",
      ).length,
  );
  assert.equal(
    visibleBundleJsGroupHeaders,
    0,
    "Bundle JS parser Code Groups must not render nested frame headers",
  );

  await page.goto(base + "bundle/parser/rust/");
  const bundleRustTabs = [
    "异步本地目录（FsSource）",
    "异步远端 URL（HttpSource）",
    "同步读取（SentenceIter）",
  ];
  for (const label of bundleRustTabs) {
    const tab = page.locator("starlight-tabs").getByRole("tab", { name: label, exact: true });
    // oxlint-disable-next-line no-await-in-loop
    await tab.click();
    // oxlint-disable-next-line no-await-in-loop
    assert.equal(await tab.getAttribute("aria-selected"), "true");
  }
  const visibleBundleRustGroupHeaders = await page.evaluate(
    () =>
      [...document.querySelectorAll("starlight-tabs .expressive-code .frame .header")].filter(
        (el) => getComputedStyle(el).display !== "none",
      ).length,
  );
  assert.equal(
    visibleBundleRustGroupHeaders,
    0,
    "Bundle Rust parser Code Groups must not render nested frame headers",
  );
  console.log(
    `Verified ${totalCopyButtons} copy buttons, ${totalCollapsibles} collapsible sections, and all Code Groups.`,
  );
}

async function checkSentencePlayground(page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  const pgPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  pgPage.setDefaultTimeout(10000);
  pgPage.on("pageerror", (error) => errors.push(error.message));
  await pgPage.addInitScript(() => {
    window.copiedPayloads = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.copiedPayloads.push(text);
        },
      },
    });
  });

  let mockMode = "ok";
  const requestedUrls = [];
  await pgPage.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(base)) return route.continue();
    if (url.startsWith("https://v1.hitokoto.cn/")) {
      requestedUrls.push(url);
      if (mockMode === "ok") {
        return route.fulfill({
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Expose-Headers": "X-Request-Id",
            "X-Request-Id": "11111111-2222-4333-8444-555555555555",
          },
          body: JSON.stringify({
            id: 7338,
            uuid: "75a45fd4-4f2f-45eb-80cb-6f0a7bcdfaf2",
            hitokoto: "用代码表达言语的魅力，用代码书写山河的壮丽。",
            type: "k",
            from: "一言开发者中心",
            from_who: "一言",
            length: 22,
          }),
        });
      }
      return route.abort("failed");
    }
    return route.abort();
  });

  try {
    // Navigate via ClientRouter from /sentence/ -> /sentence/demo/ to verify SPA hydration
    await pgPage.goto(base + "sentence/");
    await pgPage.locator('nav.sidebar a[href$="sentence/demo/"]').click();
    await pgPage.waitForURL(base + "sentence/demo/");

    const pg = pgPage.locator("hitokoto-playground");
    await pg.waitFor({ state: "visible" });

    // Weighting disclosure must be collapsed by default
    const weightsDetails = pg.locator('[data-role="weights-details"]');
    assert.equal(await weightsDetails.getAttribute("open"), null);

    await pg.locator('button[data-cat="a"]').click();
    await pg.locator('button[data-cat="k"]').click();
    await pg.locator('input[data-field="min_length"]').fill("10");
    await pg.locator('input[data-field="max_length"]').fill("40");

    // Expand category weights and bump `a` to ×2 (repeated c=a&c=a&c=k)
    await weightsDetails.locator("summary").click();
    await pg.locator('button[data-weight-inc="a"]').click();

    const expectedUrl = "https://v1.hitokoto.cn/?c=a&c=a&c=k&min_length=10&max_length=40";
    assert.equal(await pg.locator('[data-role="url-preview"]').textContent(), expectedUrl);

    // Wait for Shiki syntax highlighting on snippet and verify repeated params in Python & Rust
    await pg.locator('button[data-lang-tab="python"]').click();
    await pg
      .locator('[data-role="snippet-host"][data-highlighted="true"] pre.shiki span')
      .first()
      .waitFor();
    const pyText = await pg.locator('[data-role="snippet-code"]').textContent();
    assert.match(pyText, /\("c", "a"\), \("c", "a"\), \("c", "k"\)/);

    await pg.locator('button[data-lang-tab="rust"]').click();
    await pg
      .locator('[data-role="snippet-host"][data-highlighted="true"] pre.shiki span')
      .first()
      .waitFor();
    assert.match(await pg.locator('[data-role="snippet-code"]').textContent(), /reqwest/);

    // Copy URL & snippet
    await pg.locator('button[data-action="copy-url"]').click();
    assert.equal(await pgPage.evaluate(() => window.copiedPayloads.at(-1)), expectedUrl);

    // Send live mocked request -> verify exact weighted URL, 200, quote preview card, and Shiki JSON highlight
    await pg.locator('button[data-action="send"]').click();
    await pg.locator('[data-role="response-panel"][data-state="ok"]').waitFor();
    assert.equal(requestedUrls.at(-1), expectedUrl);
    await pg
      .locator('[data-role="response-host"][data-highlighted="true"] pre.shiki span')
      .first()
      .waitFor();
    assert.match(
      await pg.locator('[data-role="quote-text"]').textContent(),
      /用代码表达言语的魅力/,
    );
    assert.equal(
      await pg.locator('[data-role="quote-link"]').getAttribute("href"),
      "https://hitokoto.cn/?uuid=75a45fd4-4f2f-45eb-80cb-6f0a7bcdfaf2",
    );
    assert.match(await pg.locator('[data-role="response-body"]').textContent(), /"type": "k"/);

    // Verify graceful error fallback
    mockMode = "fail";
    await pg.locator('button[data-action="send"]').click();
    await pg.locator('[data-role="response-panel"][data-state="error"]').waitFor();
    assert.match(await pg.locator('[data-role="response-body"]').textContent(), /无法连接/);

    // Verify 390px mobile responsiveness across playground + sentence + bundle pages
    await pgPage.setViewportSize({ width: 390, height: 844 });
    for (const r of [
      "sentence/",
      "sentence/demo/",
      "sentence/deploy/",
      "sentence/deploy/docker/",
      "sentence/deploy/binary/",
      "sentence/deploy/edge/",
      "sentence/config/",
      "sentence/migration/",
      "bundle/",
      "bundle/explorer/",
      "bundle/parser/",
      "bundle/parser/js/",
      "bundle/parser/rust/",
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      await pgPage.goto(base + r);
      // oxlint-disable-next-line no-await-in-loop
      const width = await pgPage.evaluate(() => document.documentElement.scrollWidth);
      assert.equal(width, 390, `Horizontal overflow on 390px for ${r}`);
    }
    console.log("Verified Shiki-highlighted weighted SentencePlayground and 390px sentence pages.");
  } finally {
    await pgPage.close();
  }
}

function sha256Base64(text) {
  return createHash("sha256").update(text, "utf8").digest("base64");
}

function fulfillJson(route, body) {
  return route.fulfill({
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    },
    body,
  });
}

async function checkBundleExplorer() {
  const categoriesJson = JSON.stringify([
    {
      id: 1,
      name: "动画",
      desc: "Anime - 动画",
      key: "a",
      created_at: "2020-05-15T10:48:09Z",
      updated_at: "2020-05-15T10:48:12Z",
      path: "./sentences/a.json",
    },
    {
      id: 2,
      name: "漫画",
      desc: "Comic - 漫画",
      key: "b",
      created_at: "2020-05-15T10:48:09Z",
      updated_at: "2020-05-15T10:48:12Z",
      path: "./sentences/b.json",
    },
  ]);

  const sentencesAJson = JSON.stringify([
    {
      id: 1,
      uuid: "9818ecda-9cbf-4f2a-9af8-8136ef39cfcd",
      hitokoto: "与众不同的生活方式很累人呢，因为找不到借口。",
      type: "a",
      from: "幸运星",
      from_who: null,
      creator: "跳舞的果果",
      creator_uid: 0,
      reviewer: 0,
      commit_from: "web",
      created_at: "1468605909",
      length: 22,
    },
    {
      id: 2,
      uuid: "4e71bc61-9f2e-49e1-a62f-d4b8ad9716c6",
      hitokoto: "面对就好，去经历就好。",
      type: "a",
      from: "花伞菌",
      from_who: "伞菌",
      creator: "umbrella",
      creator_uid: 1,
      reviewer: 1,
      commit_from: "web",
      created_at: "1468605909",
      length: 11,
    },
    {
      id: 3,
      uuid: "00000000-0000-4000-8000-000000000003",
      hitokoto: "星光不问赶路人，时光不负有心人。",
      type: "a",
      from: "测试作品",
      from_who: "测试作者",
      creator: "tester",
      creator_uid: 2,
      reviewer: 1,
      commit_from: "api",
      created_at: "1700000000",
      length: 16,
    },
  ]);

  const sentencesBJson = JSON.stringify([
    {
      id: 10,
      uuid: "00000000-0000-4000-8000-000000000010",
      hitokoto: "被篡改摘要的测试句子。",
      type: "b",
      from: "测试漫画",
      from_who: null,
      creator: "tester",
      creator_uid: 0,
      reviewer: 0,
      commit_from: "web",
      created_at: "1700000000",
      length: 11,
    },
  ]);

  const versionJson = JSON.stringify({
    protocol_version: "1.0.1",
    bundle_version: "1.0.9999",
    updated_at: 1797860078151,
    categories: {
      path: "./categories.json",
      timestamp: 1597712000881,
      sha256: sha256Base64(categoriesJson),
      size: Buffer.byteLength(categoriesJson, "utf8"),
    },
    sentences: [
      {
        name: "动画",
        key: "a",
        path: "./sentences/a.json",
        timestamp: 1797073534018,
        sha256: sha256Base64(sentencesAJson),
        size: Buffer.byteLength(sentencesAJson, "utf8"),
      },
      {
        name: "漫画",
        key: "b",
        path: "./sentences/b.json",
        timestamp: 1797073534018,
        sha256: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        size: Buffer.byteLength(sentencesBJson, "utf8"),
      },
    ],
  });

  const unsupportedVersionJson = JSON.stringify({
    protocol_version: "2.0.0",
    bundle_version: "2.0.0",
    updated_at: 1797860078151,
    categories: { path: "./categories.json", timestamp: 1597712000881 },
    sentences: [],
  });

  const bePage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  bePage.setDefaultTimeout(10000);
  bePage.on("pageerror", (error) => errors.push(error.message));
  await bePage.addInitScript(() => {
    window.copiedPayloads = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.copiedPayloads.push(text);
        },
      },
    });
  });

  await bePage.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(base)) return route.continue();
    if (url === "https://sentences-bundle.hitokoto.cn/version.json") {
      return fulfillJson(route, versionJson);
    }
    if (
      url === "https://cdn.jsdelivr.net/gh/hitokoto-osc/sentences-bundle@v1.0.9999/categories.json"
    ) {
      return fulfillJson(route, categoriesJson);
    }
    if (
      url === "https://cdn.jsdelivr.net/gh/hitokoto-osc/sentences-bundle@v1.0.9999/sentences/a.json"
    ) {
      return fulfillJson(route, sentencesAJson);
    }
    if (
      url === "https://cdn.jsdelivr.net/gh/hitokoto-osc/sentences-bundle@v1.0.9999/sentences/b.json"
    ) {
      return fulfillJson(route, sentencesBJson);
    }
    if (url === "https://example.invalid/v2/version.json") {
      return fulfillJson(route, unsupportedVersionJson);
    }
    return route.abort("failed");
  });

  try {
    // Navigate via ClientRouter from /bundle/ -> /bundle/explorer/
    await bePage.goto(base + "bundle/");
    await bePage.locator('nav.sidebar a[href$="bundle/explorer/"]').click();
    await bePage.waitForURL(base + "bundle/explorer/");

    const exp = bePage.locator("hitokoto-bundle-explorer");
    await exp.waitFor({ state: "visible" });

    // Wait for auto-loaded manifest v1.0.9999
    await exp.locator('[data-role="manifest-strip"]').waitFor({ state: "visible" });
    assert.match(await exp.locator('[data-role="manifest-pills"]').textContent(), /v1\.0\.9999/);
    assert.match(await exp.locator('[data-role="manifest-pills"]').textContent(), /协议 1\.0\.1/);

    // Click category 'a' -> verify EOF SHA-256 pass, list render, Shiki JSON highlight, search & copy
    await exp.locator('button[data-cat-key="a"]').click();
    await exp.locator('[data-role="verify-strip"][data-state="verified"]').waitFor();
    assert.match(
      await exp.locator('[data-role="verify-main"]').textContent(),
      /EOF SHA-256 已验证/,
    );
    assert.equal(await exp.locator('[data-role="sentence-list"] .be-row').count(), 3);
    await exp
      .locator('[data-role="json-host"][data-highlighted="true"] pre.shiki span')
      .first()
      .waitFor();

    // Verify desktop left list pane stretches cleanly to match right detail pane height (no bottom gap)
    const layoutMetrics = await bePage.evaluate(() => {
      const listPane = document.querySelector(".be-list-pane")?.getBoundingClientRect();
      const detailPane = document.querySelector(".be-detail-pane")?.getBoundingClientRect();
      const list = document.querySelector('[data-role="sentence-list"]')?.getBoundingClientRect();
      return {
        paneDelta:
          listPane && detailPane
            ? Math.abs(listPane.height - detailPane.height)
            : Number.POSITIVE_INFINITY,
        listBottomGap:
          listPane && list ? Math.abs(listPane.bottom - list.bottom) : Number.POSITIVE_INFINITY,
      };
    });
    assert.ok(
      layoutMetrics.paneDelta <= 2,
      `Left/right pane height mismatch: ${layoutMetrics.paneDelta}`,
    );
    assert.ok(
      layoutMetrics.listBottomGap <= 2,
      `Left list bottom gap: ${layoutMetrics.listBottomGap}`,
    );

    // Keyword & length filter
    await exp.locator('[data-field="search"]').fill("幸运星");
    assert.equal(await exp.locator('[data-role="sentence-list"] .be-row').count(), 1);
    await exp.locator('button[data-action="reset-filters"]').click();
    assert.equal(await exp.locator('[data-role="sentence-list"] .be-row').count(), 3);

    await exp.locator('[data-field="max-len"]').fill("15");
    assert.equal(await exp.locator('[data-role="sentence-list"] .be-row').count(), 1);
    assert.match(await exp.locator('[data-role="detail-quote"]').textContent(), /面对就好/);
    await exp.locator('button[data-action="copy-json"]').click();
    assert.match(await bePage.evaluate(() => window.copiedPayloads.at(-1)), /"id": 2/);
    await exp.locator('button[data-action="reset-filters"]').click();

    // Click category 'b' -> verify IntegrityMismatch discards provisional records
    await exp.locator('button[data-cat-key="b"]').click();
    await exp.locator('[data-role="verify-strip"][data-state="error"]').waitFor();
    assert.equal(await exp.locator('[data-role="error-code"]').textContent(), "IntegrityMismatch");
    assert.equal(await exp.locator('[data-role="workspace"]').isHidden(), true);

    // Custom URL tab -> verify UnsupportedProtocol error code
    await exp.locator('button[data-source-tab="custom"]').click();
    await exp
      .locator('[data-field="custom-index"]')
      .fill("https://example.invalid/v2/version.json");
    await exp.locator('button[data-action="load-custom"]').click();
    await exp.locator('[data-role="error-panel"]').waitFor({ state: "visible" });
    assert.equal(
      await exp.locator('[data-role="error-code"]').textContent(),
      "UnsupportedProtocol",
    );

    // Local file / directory tab -> verify offline CustomSource + File.stream() + EOF SHA-256
    await exp.locator('button[data-source-tab="local"]').click();
    await exp.locator('input[data-role="file-input"]').setInputFiles([
      {
        name: "version.json",
        mimeType: "application/json",
        buffer: Buffer.from(versionJson, "utf8"),
      },
      {
        name: "categories.json",
        mimeType: "application/json",
        buffer: Buffer.from(categoriesJson, "utf8"),
      },
      {
        name: "sentences/a.json",
        mimeType: "application/json",
        buffer: Buffer.from(sentencesAJson, "utf8"),
      },
    ]);
    await exp.locator('[data-role="manifest-strip"]').waitFor({ state: "visible" });
    await exp.locator('button[data-cat-key="a"]').click();
    await exp.locator('[data-role="verify-strip"][data-state="verified"]').waitFor();
    assert.equal(await exp.locator('[data-role="sentence-list"] .be-row').count(), 3);

    // 390px mobile zero-overflow check while loaded with real workspace content
    await bePage.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await bePage.evaluate(() => document.documentElement.scrollWidth),
      390,
      "Horizontal overflow on 390px for loaded /bundle/explorer/",
    );
    console.log(
      "Verified BundleExplorer (official, IntegrityMismatch, custom URL, local offline, 390px).",
    );
  } finally {
    await bePage.close();
  }
}

async function checkSpaNavigationAndInteractions(page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(base);
  await page.locator("#route-progress").waitFor({ state: "attached" });

  // SPA navigate: Home -> Introduce -> Sentence -> Demo -> Back -> Forward
  await page.locator('.hero .actions a[href$="introduce/"]').click();
  await page.waitForURL(base + "introduce/");
  await page.locator('nav.sidebar a[href$="sentence/"]').click();
  await page.waitForURL(base + "sentence/");

  // Verify TOC active marker updates on scroll
  await page.evaluate(() => {
    document.getElementById("返回信息")?.scrollIntoView({ behavior: "instant" });
  });
  await page.waitForFunction(() => {
    const active = document.querySelector('.hitokoto-toc starlight-toc a[aria-current="true"]');
    return Boolean(active);
  });

  // Verify desktop BackToTop click works even with right sidebar visible (regression check)
  await checkBackToTop(page, "desktop");

  // Navigate to demo page and verify Tabs switching works after ClientRouter swap
  await page.locator('nav.sidebar a[href$="sentence/demo/"]').click();
  await page.waitForURL(base + "sentence/demo/");
  const axiosTab = page.getByRole("tab", { name: "Axios" });
  await axiosTab.click();
  assert.equal(await axiosTab.getAttribute("aria-selected"), "true");

  // Verify browser Back / Forward under ClientRouter
  await page.goBack();
  await page.waitForURL(base + "sentence/");
  await page.goForward();
  await page.waitForURL(base + "sentence/demo/");

  // Verify Ctrl+K search still works cleanly after multiple ClientRouter navigations
  await page.keyboard.press("Control+k");
  await page.locator("dialog input").waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "hidden" });
}

async function checkThemeAndMobile(page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(base + "sentence/");
  const picker = page.locator(".theme-picker select:visible");
  await picker.selectOption("dark");
  await page.locator("html[data-theme=dark]").waitFor();
  // Theme persists across ClientRouter navigation
  await page.locator('nav.sidebar a[href$="core/"]').click();
  await page.waitForURL(base + "core/");
  await page.locator("html[data-theme=dark]").waitFor();
  assert.equal(await picker.inputValue(), "dark");

  await page.reload();
  assert.equal(await picker.inputValue(), "dark");
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await picker.selectOption("auto");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.locator("html[data-theme=dark]").waitFor();

  // Mobile 390px viewport check + BackToTop
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "sentence/");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await checkBackToTop(page, "mobile");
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
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(base);
  const shortcuts = page.getByRole("navigation", { name: "快捷导航" });
  assert.ok(await shortcuts.isVisible());
  await checkHeaderDropdown(page);
  await page.locator("dialog input").waitFor({ state: "attached" });
  await page.keyboard.press("Meta+k");
  await page.locator("dialog input").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "hidden" });
  for (const query of queries) {
    // oxlint-disable-next-line no-await-in-loop
    await checkSearch(page, query);
  }
  await checkCodeBlocksAndGroups(page);
  await checkSentencePlayground(page);
  await checkBundleExplorer();
  await checkSpaNavigationAndInteractions(page);
  await checkThemeAndMobile(page);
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
  console.log(`Browser suite passed (${pages ? "pages" : "main"}).`);
} finally {
  await browser.close();
  await server.stop();
}
