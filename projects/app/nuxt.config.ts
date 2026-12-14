import { readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { resolveBlogReadingTime } from "./shared/utils/reading-time";

const getBlogRoutes = () => {
  const blogDir = join(process.cwd(), "content/blog");
  const routes: string[] = [];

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
        routes.push(`/blog/${slug}`);
      }
    }
  };

  walk(blogDir);

  return routes;
};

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

  nitro: {
    prerender: {
      routes: ["/blog", "/moments", "/zh/moments", ...getBlogRoutes()],
    },
  },

  routeRules: {
    "/blog/rss.xml": {
      static: true,
      prerender: true,
    },
  },
});
