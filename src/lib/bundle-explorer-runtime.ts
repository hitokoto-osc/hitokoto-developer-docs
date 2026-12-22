import {
  JsDecoder,
  openBundle,
  ParseError,
  type Bundle,
  type Categories,
  type Category,
  type CustomSource,
  type ParseErrorCode,
  type Sentence,
  type SentenceRecord,
  type VersionData,
} from "@hitokoto/bundle-parser";

export {
  JsDecoder,
  openBundle,
  ParseError,
  type Bundle,
  type Categories,
  type Category,
  type CustomSource,
  type ParseErrorCode,
  type Sentence,
  type SentenceRecord,
  type VersionData,
};

export interface OfficialPreset {
  readonly id: "jsdelivr" | "pages" | "github";
  readonly label: string;
  readonly shortLabel: string;
  readonly index: string;
  readonly files: string;
  readonly note: string;
}

export const OFFICIAL_PRESETS: readonly OfficialPreset[] = [
  {
    id: "jsdelivr",
    label: "Pages 清单 + jsDelivr 固定 Tag（推荐）",
    shortLabel: "jsDelivr 固定 Tag（推荐）",
    index: "https://sentences-bundle.hitokoto.cn/version.json",
    files: "https://cdn.jsdelivr.net/gh/hitokoto-osc/sentences-bundle@v{bundle_version}/",
    note: "先从官方 Pages 获取最新清单，再按 @v{bundle_version} 不可变路径拉取数据文件，防止跨版本混读。",
  },
  {
    id: "pages",
    label: "官方 Pages 直连",
    shortLabel: "官方 Pages",
    index: "https://sentences-bundle.hitokoto.cn/version.json",
    files: "https://sentences-bundle.hitokoto.cn/",
    note: "清单与数据文件均直连 sentences-bundle.hitokoto.cn，适合对比源站最新内容。",
  },
  {
    id: "github",
    label: "GitHub Raw（master）",
    shortLabel: "GitHub Raw",
    index: "https://raw.githubusercontent.com/hitokoto-osc/sentences-bundle/master/version.json",
    files: "https://raw.githubusercontent.com/hitokoto-osc/sentences-bundle/master/",
    note: "直连 GitHub Raw 原始文件，适合国际网络环境下作为备选镜像。",
  },
];

export interface LocalFileEntry {
  readonly relativePath: string;
  readonly file: File;
}

interface WebKitEntryLike {
  readonly isFile: boolean;
  readonly isDirectory: boolean;
  readonly name: string;
  file?: (success: (file: File) => void, error?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: WebKitEntryLike[]) => void,
      error?: (err: unknown) => void,
    ) => void;
  };
}

function readAllDirectoryEntries(entry: WebKitEntryLike): Promise<WebKitEntryLike[]> {
  return new Promise((resolve, reject) => {
    if (!entry.createReader) {
      resolve([]);
      return;
    }
    const reader = entry.createReader();
    const collected: WebKitEntryLike[] = [];
    const readBatch = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(collected);
          } else {
            collected.push(...batch);
            readBatch();
          }
        },
        (err) => reject(err),
      );
    };
    readBatch();
  });
}

async function walkWebKitEntry(
  entry: WebKitEntryLike,
  prefix: string,
  out: LocalFileEntry[],
): Promise<void> {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((resolve, reject) => {
      entry.file!(resolve, reject);
    });
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    out.push({ relativePath: rel, file });
    return;
  }
  if (entry.isDirectory) {
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const children = await readAllDirectoryEntries(entry);
    for (const child of children) {
      // oxlint-disable-next-line no-await-in-loop
      await walkWebKitEntry(child, nextPrefix, out);
    }
  }
}

export async function collectDroppedFiles(dataTransfer: DataTransfer): Promise<LocalFileEntry[]> {
  const items = [...(dataTransfer.items ?? [])];
  const entries: WebKitEntryLike[] = [];
  for (const item of items) {
    const getter = (item as DataTransferItem & { webkitGetAsEntry?: () => WebKitEntryLike | null })
      .webkitGetAsEntry;
    if (typeof getter === "function") {
      const entry = getter.call(item);
      if (entry) entries.push(entry);
    }
  }

  if (entries.length > 0) {
    const out: LocalFileEntry[] = [];
    for (const entry of entries) {
      // oxlint-disable-next-line no-await-in-loop
      await walkWebKitEntry(entry, "", out);
    }
    if (out.length > 0) return out;
  }

  return [...(dataTransfer.files ?? [])].map((file) => ({
    relativePath: file.webkitRelativePath || file.name,
    file,
  }));
}

export function collectInputFiles(fileList: FileList | null): LocalFileEntry[] {
  if (!fileList) return [];
  return [...fileList].map((file) => ({
    relativePath: file.webkitRelativePath || file.name,
    file,
  }));
}

function cleanRelPath(raw: string): string {
  return raw
    .replaceAll("\\", "/")
    .replace(/^\/+/, "")
    .replace(/^(?:\.\/)+/, "");
}

export function normalizeLocalFiles(entries: readonly LocalFileEntry[]): Map<string, File> {
  const cleaned = entries
    .map((entry) => ({
      path: cleanRelPath(entry.relativePath || entry.file.name),
      file: entry.file,
    }))
    .filter((item) => item.path.length > 0);

  // If version.json lives inside a single subdirectory (e.g., sentences-bundle/version.json),
  // strip that prefix so all relative paths match version.json record paths.
  let rootPrefix = "";
  const hasRootVersion = cleaned.some((item) => item.path === "version.json");
  if (!hasRootVersion) {
    const nestedVersion = cleaned
      .filter((item) => item.path.endsWith("/version.json"))
      .toSorted((a, b) => a.path.length - b.path.length)[0];
    if (nestedVersion) {
      rootPrefix = nestedVersion.path.slice(0, -"version.json".length);
    }
  }

  const map = new Map<string, File>();
  for (const { path, file } of cleaned) {
    const normalized =
      rootPrefix && path.startsWith(rootPrefix) ? path.slice(rootPrefix.length) : path;
    if (normalized) {
      map.set(normalized, file);
    }
  }
  return map;
}

export function createLocalCustomSource(files: Map<string, File>): CustomSource {
  return {
    open(location) {
      const targetPath = location.kind === "index" ? "version.json" : cleanRelPath(location.path);
      const exact = files.get(targetPath);
      if (exact) return exact.stream();
      // Fallback for flat multi-file selection (e.g. version.json + a.json without subdirectories)
      const baseName = targetPath.split("/").at(-1);
      if (baseName) {
        const flat = files.get(baseName);
        if (flat) return flat.stream();
      }
      throw new ParseError("Io", { location: targetPath });
    },
  };
}

function isSentenceLike(value: unknown): value is Sentence {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.id === "number" &&
    Number.isSafeInteger(obj.id) &&
    typeof obj.uuid === "string" &&
    typeof obj.hitokoto === "string" &&
    typeof obj.type === "string" &&
    typeof obj.from === "string" &&
    (typeof obj.from_who === "string" || obj.from_who === null) &&
    typeof obj.creator === "string" &&
    typeof obj.length === "number"
  );
}

export async function decodeStandaloneSentenceFile(
  file: File,
  onProgress?: (count: number, bytesRead: number) => void,
): Promise<{ sentences: Sentence[]; bytes: number; elapsedMs: number }> {
  const started = performance.now();
  const decoder = new JsDecoder(65536);
  const reader = file.stream().getReader();
  const sentences: Sentence[] = [];
  let bytes = 0;

  try {
    while (true) {
      // oxlint-disable-next-line no-await-in-loop
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      const items = decoder.push(value);
      for (const item of items) {
        if (!isSentenceLike(item)) {
          throw new ParseError("Element", { location: file.name });
        }
        sentences.push(item);
      }
      onProgress?.(sentences.length, bytes);
    }
    decoder.finish();
    onProgress?.(sentences.length, bytes);
  } finally {
    try {
      await reader.cancel();
    } catch {
      /* ignore cancel error */
    }
    reader.releaseLock();
  }

  return {
    sentences,
    bytes,
    elapsedMs: Math.max(1, Math.round(performance.now() - started)),
  };
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || Number.isNaN(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function padTwo(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatTimestamp(value: number | string | null | undefined): string {
  if (value == null || value === "") return "—";
  const num = typeof value === "string" ? Number.parseInt(value, 10) : value;
  if (!Number.isFinite(num) || num <= 0) return String(value);
  const ms = num < 1e12 ? num * 1000 : num;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${date.getFullYear()}-${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())} ${padTwo(date.getHours())}:${padTwo(date.getMinutes())}`;
}

export interface ExplorerErrorInfo {
  readonly code: string;
  readonly title: string;
  readonly detail: string;
  readonly hint: string;
  readonly location?: string;
  readonly expected?: string;
  readonly actual?: string;
}

export function describeExplorerError(
  err: unknown,
  mode: "official" | "custom" | "local",
): ExplorerErrorInfo {
  if (err instanceof ParseError) {
    const location = err.location;
    const expected = err.expected !== undefined ? String(err.expected) : undefined;
    const actual = err.actual !== undefined ? String(err.actual) : undefined;
    const base = { code: err.code, location, expected, actual };

    switch (err.code) {
      case "IntegrityMismatch":
        return {
          ...base,
          title: "EOF SHA-256 完整性校验失败",
          detail:
            "文件流到达末尾时，实际计算得到的 SHA-256 摘要与 version.json 清单记录不符；已自动丢弃本轮所有暂定记录。",
          hint: "常见于 CDN 缓存刷新窗口期的跨版本混读，或本地文件被修改但未更新清单。推荐采用 @v{bundle_version} 不可变路径后重试。",
        };
      case "SizeMismatch":
        return {
          ...base,
          title: "EOF 文件字节数与清单不符",
          detail:
            "解压后的原始 JSON 字节总数与 version.json 中的 size 字段不一致；已自动丢弃本轮暂定记录。",
          hint: "请检查传输是否被截断，或确认清单与数据文件来自同一句库发布版本。",
        };
      case "UnsupportedProtocol":
        return {
          ...base,
          title: "语句包协议版本不兼容",
          detail: "当前解析器仅支持稳定版 1.0.x 协议（拒绝预发布后缀或更高次/主版本）。",
          hint: "请确认 version.json 中的 protocol_version 为 1.0.0 或 1.0.1，或升级 @hitokoto/bundle-parser 版本。",
        };
      case "InvalidBundleVersion":
        return {
          ...base,
          title: "句库版本号格式非法",
          detail: "version.json 中的 bundle_version 不是合法的语义化版本号。",
          hint: "请检查清单文件的 bundle_version 字段（例如 1.0.1437）。",
        };
      case "TypeMismatch":
        return {
          ...base,
          title: "句子分类标识与所属文件不匹配",
          detail:
            "分类 JSON 数组中存在某条句子的 type 字段与清单索引 key 不一致；已丢弃本轮暂定记录。",
          hint: "请检查该分类句子文件是否放错目录或混入了其他分类的数据。",
        };
      case "Http":
        return {
          ...base,
          title: "网络请求失败或被 CORS 阻断",
          detail:
            "浏览器无法完成对该地址的 fetch 请求，可能是跨域响应头缺失、请求超时或网络连接中断。",
          hint:
            mode === "custom"
              ? "请确认目标服务器返回了 Access-Control-Allow-Origin 响应头，且在 HTTPS 页面下不要请求未加密的 HTTP 地址。"
              : "可尝试切换至其他官方镜像（如官方 Pages 或 GitHub Raw），或检查当前网络代理状态后重试。",
        };
      case "HttpStatus":
        return {
          ...base,
          title: `远端返回异常状态码${actual ? `（HTTP ${actual}）` : ""}`,
          detail: "语句包解析器要求清单与数据文件均返回 HTTP 200 OK。",
          hint: "请确认 URL 拼写与路径模板（含 {bundle_version} 占位符）指向真实存在的文件。",
        };
      case "InvalidUrl":
        return {
          ...base,
          title: "远端地址格式非法",
          detail:
            "仅允许 http:// 或 https:// 协议地址，且严禁在 URL 中内嵌用户名或密码（userinfo）。",
          hint: "请检查 index 与 files 输入框中的链接格式。",
        };
      case "InvalidRecordPath":
        return {
          ...base,
          title: "清单包含非法相对路径",
          detail: "检测到绝对路径、.. 目录穿越、反斜杠或非法字符，解析器已安全拦截。",
          hint: "请检查 version.json 中的 path 字段（应为 ./categories.json、./sentences/a.json 等相对路径）。",
        };
      case "Io":
        return {
          ...base,
          title: mode === "local" ? "缺少本地数据文件" : "读取数据流失败",
          detail:
            mode === "local"
              ? `清单引用的文件 ${location ?? ""} 未包含在本次拖入或选择的本地文件中。`
              : "读取字节流过程中发生 I/O 中断。",
          hint:
            mode === "local"
              ? "请使用「选择语句包目录」或将完整的 sentences-bundle 目录（含 version.json、categories.json 与 sentences/）一并拖入。"
              : "请重试或切换其他镜像源。",
        };
      case "ByteOrderMark":
        return {
          ...base,
          title: "检测到非法 UTF-8 BOM",
          detail: "语句包协议要求所有 JSON 文件为无 BOM 的纯 UTF-8 编码。",
          hint: "请将目标 JSON 文件重新保存为 UTF-8（无 BOM）后重试。",
        };
      case "Index":
      case "IndexTooLarge":
      case "DuplicateCategory":
      case "UnknownCategory":
        return {
          ...base,
          title: "清单或分类元数据校验失败",
          detail: `解析或校验清单时返回错误码 ${err.code}。`,
          hint: "请确认所加载文件符合一言语句包 1.0.x 协议结构，且清单文件未超过 1 MiB 上限。",
        };
      default:
        return {
          ...base,
          title: `流式 JSON 解析失败（${err.code}）`,
          detail: "在流式分帧或逐条解码句子对象时遇到不符合协议格式的内容。",
          hint: "请检查目标 JSON 文件是否存在尾随逗号、语法损坏、缺失必填字段或单条句子超过 64 KiB 上限。",
        };
    }
  }

  const message = err instanceof Error ? err.message : String(err);
  return {
    code: "UnknownError",
    title: "加载或解析失败",
    detail: message || "发生未知异常。",
    hint: "请检查网络连接或所选文件内容后重试。",
  };
}
