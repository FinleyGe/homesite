import { readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveBlogReadingTime } from "./shared/utils/reading-time";

const appRootDir = fileURLToPath(new URL(".", import.meta.url));
const contentDir = join(appRootDir, "content");

const getBlogSlugs = () => {
  const blogDir = join(contentDir, "blog");
  const slugs: string[] = [];

  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);

      if (entry.isDirectory()) {
        walk(path);
        continue;
      }

      if (entry.isFile() && extname(entry.name) === ".md") {
        const slug = relative(blogDir, path)
          .replace(/\\/g, "/")
          .replace(/\.md$/, "");
        slugs.push(slug);
      }
    }
  };

  walk(blogDir);

  return slugs;
};

const blogSlugs = getBlogSlugs();
const blogRoutes = blogSlugs.map((slug) => `/blog/${slug}`);
const blogMarkdownRoutes = blogSlugs.map((slug) => `/blog/${slug}.md`);

export default defineNuxtConfig({
  // experimental: {
  //   componentIslands: true,
  // },
  // postcss: {
  //   plugins: {
  //     autoprefixer: {},
  //   },
  // },

  devtools: { enabled: true },
  pages: true,
  modules: [
    "@nuxt/eslint",
    "@nuxt/ui",
    "@nuxtjs/color-mode",
    "@nuxtjs/i18n",
    "@vueuse/nuxt",
    "@pinia/nuxt",
    "pinia-plugin-persistedstate/nuxt",
    "@nuxt/content",
  ],
  ui: {
    fonts: false,
  },
  colorMode: {
    preference: "system",
    fallback: "dark",
    storage: "localStorage",
    classSuffix: "",
  },
  content: {
    experimental: {
      sqliteConnector: "native",
    },
    build: {
      markdown: {
        remarkPlugins: {
          "remark-gfm": {},
          "remark-math": {},
          // "remark-mermaidjs": {},
        },
        highlight: {
          theme: {
            default: "catppuccin-latte",
            dark: "catppuccin-macchiato",
            light: "catppuccin-latte",
          },
        },
        rehypePlugins: {
          "rehype-katex": {
            options: {
              output: "htmlAndMathml",
              strict: "ignore",
            },
          },
          // "rehype-mermaid": {},
        },
      },
    },
  },
  app: {
    pageTransition: {
      name: "page",
      mode: "out-in",
    },
  },

  css: ["~/assets/styles/main.css", "katex/dist/katex.min.css"],

  i18n: {
    locales: ["en", "zh"],
    defaultLocale: "en",
    vueI18n: "i18n.config.ts",
    strategy: "prefix_except_default",
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: "i18n_redirected",
      redirectOn: "root",
    },
  },

  compatibilityDate: "2025-07-15",

  hooks: {
    "content:file:afterParse"(ctx) {
      if (ctx.collection.name !== "blog" || typeof ctx.file.body !== "string") {
        return;
      }

      ctx.content.readingTime = resolveBlogReadingTime(
        ctx.file.body,
        ctx.content.readingTime,
      );
    },
  },

  runtimeConfig: {
    contentDir,
  },

  nitro: {
    prerender: {
      routes: [
        "/robots.txt",
        "/sitemap.xml",
        "/llms.txt",
        "/llms-full.txt",
        "/now.md",
        "/uses.md",
        "/blog/rss.xml",
        "/blog",
        "/moments",
        "/zh/moments",
        ...blogRoutes,
        ...blogMarkdownRoutes,
      ],
    },
  },

  routeRules: {
    "/blog/rss.xml": {
      static: true,
      prerender: true,
    },
  },
});
