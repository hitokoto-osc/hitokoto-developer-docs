import { defineRouteMiddleware } from "@astrojs/starlight/route-data";

// Hero actions come from frontmatter, outside the Markdown link processor.
export const onRequest = defineRouteMiddleware(({ locals }) => {
  const base = import.meta.env.BASE_URL;
  for (const action of locals.starlightRoute.entry.data.hero?.actions ?? []) {
    if (/^\/(?!\/)/.test(action.link) && !action.link.startsWith(base)) {
      action.link = base + action.link.slice(1);
    }
  }
});
