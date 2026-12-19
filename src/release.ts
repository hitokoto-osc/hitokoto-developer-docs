// Only explicitly opted-in production builds of the primary site load Google services.
export const mainRelease =
  import.meta.env.PROD &&
  process.env.DOCS_TARGET === "main" &&
  process.env.DOCS_RELEASE === "production";
