import { createHighlighterCore, type HighlighterCore } from "@shikijs/core";
import { createJavaScriptRegexEngine } from "@shikijs/engine-javascript";
import langGo from "@shikijs/langs/go";
import langJavascript from "@shikijs/langs/javascript";
import langJson from "@shikijs/langs/json";
import langPython from "@shikijs/langs/python";
import langRust from "@shikijs/langs/rust";
import langShell from "@shikijs/langs/shellscript";
import themeDark from "@shikijs/themes/github-dark-default";
import themeLight from "@shikijs/themes/github-light-default";

export type HighlightLang = "bash" | "js" | "python" | "go" | "rust" | "json";

let highlighterPromise: Promise<HighlighterCore> | undefined;

function getHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighterCore({
      themes: [themeDark, themeLight],
      langs: [langShell, langJavascript, langPython, langGo, langRust, langJson],
      engine: createJavaScriptRegexEngine(),
    });
  }
  return highlighterPromise;
}

const langAlias: Record<HighlightLang, string> = {
  bash: "shellscript",
  js: "javascript",
  python: "python",
  go: "go",
  rust: "rust",
  json: "json",
};

export async function highlightCode(code: string, lang: HighlightLang): Promise<string> {
  const highlighter = await getHighlighter();
  return highlighter.codeToHtml(code, {
    lang: langAlias[lang],
    themes: {
      dark: "github-dark-default",
      light: "github-light-default",
    },
    defaultColor: false,
  });
}
