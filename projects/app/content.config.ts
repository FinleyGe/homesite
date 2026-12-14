import { defineContentConfig, defineCollection, z } from "@nuxt/content";

export default defineContentConfig({
  collections: {
    about: defineCollection({
      type: "page",
      source: "about/*.md",
    }),
    blog: defineCollection({
      type: "page",
      source: "blog/**/*.md",
      schema: z.object({
        tags: z.array(z.string()),
        create: z.string(),
        update: z.string(),
        lang: z.string(),
        cover: z.string().optional(),
        coverAlt: z.string().optional(),
        coverGenerated: z
          .object({
            provider: z.string(),
            model: z.string(),
            acceptedVersion: z.number(),
            createdAt: z.string(),
          })
          .optional(),
        ai: z
          .object({
            ratio: z.number().min(0).max(100).optional(),
            contributions: z
              .array(
                z.object({
                  model: z.string(),
                  ratio: z.number().min(0).max(100).optional(),
                  note: z.string().optional(),
                }),
              )
              .optional(),
          })
          .optional(),
        readingTime: z
          .object({
            minutes: z.number().int().min(0),
            words: z.number().int().min(0),
          })
          .optional(),
      }),
    }),
  },
});
