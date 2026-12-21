import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parse } from "jsonc-parser";

export async function checkContent($, page) {
  const mdx = ["docs/index.md", "docs/sentence/demo.md"].includes(page.source);
  const file = "src/content/" + page.source + (mdx ? "x" : "");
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
    if (lang === "bash") {
      assert.ok(block.find("figure.is-terminal").length, label);
      assert.equal(block.find(".ln").length, 0, label);
      assert.doesNotMatch(copy, /\\[ \t]+(?:#|$)/m, label);
    }
    if (lang === "yaml") assert.ok(block.find("figure.has-title").length, label);
  });
}

// Counts are the migration baseline for the seven VitePress pages.
export function checkInventory(documents) {
  function count(selector) {
    return documents.reduce((sum, $) => sum + $(selector).length, 0);
  }
  const expected = {
    ".hero .actions a": 2,
    "article.card": 3,
    "aside.starlight-aside--note": 27,
    "aside.starlight-aside--note li": 115,
    "aside.starlight-aside--danger": 2,
    "aside.starlight-aside--caution": 1,
    table: 47,
    "table tbody tr": 151,
    "table td": 524,
    ".expressive-code": 53,
    'pre[data-language="json"]': 18,
    'pre[data-language="jsonc"]': 11,
    'pre[data-language="bash"]': 11,
    'pre[data-language="yaml"]': 2,
    ".expressive-code .ec-section details summary": 4,
  };
  for (const [selector, value] of Object.entries(expected)) {
    assert.equal(count(selector), value, selector);
  }
  const tabs = documents.flatMap(($) =>
    $('[role="tab"]')
      .toArray()
      .map((el) => $(el).text().trim()),
  );
  assert.deepEqual(tabs, ["接口选择器", "Fetch API", "Axios", "jQuery", "XMLHttpRequest"]);
  assert.ok(count(".expressive-code .ln") > 0, "Missing line numbers");
  assert.ok(count(".expressive-code .highlight.mark") > 0, "Missing field markers");
}
