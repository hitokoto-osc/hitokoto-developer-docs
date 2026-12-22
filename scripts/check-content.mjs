import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parse } from "jsonc-parser";

export async function checkContent($, page) {
  const mdx = [
    "docs/index.md",
    "docs/sentence/index.md",
    "docs/sentence/demo.md",
    "docs/sentence/deploy.md",
    "docs/sentence/deploy/docker.md",
    "docs/sentence/deploy/binary.md",
    "docs/sentence/deploy/edge.md",
    "docs/sentence/config.md",
    "docs/bundle/index.md",
    "docs/bundle/explorer.md",
    "docs/bundle/parser/index.md",
    "docs/bundle/parser/js.md",
    "docs/bundle/parser/rust.md",
  ].includes(page.source);
  const resolvedSource =
    page.source === "docs/sentence/deploy.md" ? "docs/sentence/deploy/index.md" : page.source;
  const file = "src/content/" + resolvedSource + (mdx ? "x" : "");
  const markdown = (await readFile(file, "utf8")).replaceAll("\r\n", "\n");
  const edit = "https://github.com/hitokoto-osc/hitokoto-developer-docs/edit/next/" + file;
  const expectedLinks = page.source === "docs/index.md" ? 0 : 1;
  assert.equal(
    $(`a[href="${edit}"]`).length,
    expectedLinks,
    `Incorrect edit link count for ${file}`,
  );
  for (const id of page.anchors) {
    assert.equal($(`[id="${id}"]`).length, 1, `Missing or duplicate anchor ${file}#${id}`);
  }

  const fences = [...markdown.matchAll(/^```(\w+)[^\n]*\n([\s\S]*?)\n```$/gm)];
  const blocks = $(".expressive-code");
  assert.equal(blocks.length, fences.length, `Unrendered code in ${file}`);
  blocks.each((i, el) => {
    const [, lang, source] = fences[i];
    const block = $(el);
    const label = `${file} block ${i + 1} (${lang})`;
    assert.equal(block.find("pre").attr("data-language"), lang, label);
    // Expressive Code encodes line breaks as DEL in the copy button's payload.
    const copy = block.find("button[data-code]").attr("data-code")?.replaceAll("\x7f", "\n");
    assert.ok(copy === source, `Copy text differs from source at ${label}`);
    if (lang === "json") JSON.parse(copy);
    if (lang === "jsonc") {
      const errors = [];
      parse(copy, errors, { allowTrailingComma: false });
      assert.deepEqual(errors, [], label);
    }
    if (lang === "bash" || lang === "shell") {
      if (!block.closest("starlight-tabs").length) {
        assert.ok(block.find("figure.is-terminal").length, label);
      }
      assert.equal(block.find(".ln").length, 0, label);
      assert.doesNotMatch(copy, /\\[ \t]+(?:#|$)/m, label);
      if (lang === "shell") {
        let continued = false;
        let expectedPrompts = 0;
        for (const rawLine of source.split("\n")) {
          const trimmed = rawLine.trim();
          if (!trimmed) {
            continued = false;
            continue;
          }
          if (trimmed.startsWith("#")) continue;
          if (!continued && !/^(?:\$|>) /.test(trimmed)) expectedPrompts++;
          continued = /(?:^|[^\\])\\$/.test(trimmed);
        }
        assert.equal(
          block.find(".ec-line.is-shell-prompt").length,
          expectedPrompts,
          `Unexpected shell prompt line count at ${label}`,
        );
      }
    }
    if (lang === "yaml") assert.ok(block.find("figure.has-title").length, label);
  });
}

// Structural inventory checks across all documentation pages (including v3 sentence splits).
export function checkInventory(documents) {
  function count(selector) {
    return documents.reduce((sum, $) => sum + $(selector).length, 0);
  }
  assert.equal(count(".hero .actions a"), 2, ".hero .actions a");
  assert.equal(count("article.card"), 3, "article.card");
  assert.equal(count("hitokoto-playground"), 1, "hitokoto-playground");
  assert.equal(count("hitokoto-bundle-explorer"), 1, "hitokoto-bundle-explorer");
  assert.equal(count("aside.starlight-aside--danger"), 2, "aside.starlight-aside--danger");
  assert.equal(
    count(".expressive-code .ec-section details summary"),
    4,
    "collapsible code sections",
  );
  assert.ok(count("aside.starlight-aside--note") >= 27, "note asides");
  assert.ok(count("aside.starlight-aside--caution") >= 3, "caution asides");
  assert.ok(count("table") >= 40, "documentation tables");
  assert.ok(count(".param-field") >= 100, "structured parameter fields");
  assert.equal(count(".cat-grid .cat-cell"), 24, "sentence category grid cells");
  assert.ok(count(".expressive-code") >= 75, "expressive-code blocks");

  const tabs = documents.flatMap(($) =>
    $('starlight-tabs [role="tab"]')
      .toArray()
      .map((el) => $(el).text().trim()),
  );
  assert.deepEqual(tabs, [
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
    "pnpm",
    "npm",
    "bun",
    "远端 CDN（推荐）",
    "本地目录（ESM）",
    "批量流式（batch）",
    "浏览器（esm.run）",
    "CommonJS（require）",
    "异步本地目录（FsSource）",
    "异步远端 URL（HttpSource）",
    "同步读取（SentenceIter）",
  ]);
  assert.ok(count(".expressive-code .ln") > 0, "Missing line numbers");
  assert.ok(count(".expressive-code .highlight.mark") > 0, "Missing field markers");
}
