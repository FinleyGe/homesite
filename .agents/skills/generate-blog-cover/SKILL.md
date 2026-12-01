---
name: generate-blog-cover
description: Generate or replace a blog post cover image for homesite. Use when adding a missing cover or regenerating an existing cover for a post in projects/app/content/blog/.
---

# Generate Blog Cover

## 1. Read the post and draft the visual brief

Accept a blog slug, file path, or article title and resolve it to `projects/app/content/blog/<slug>.md`.

1. Read the post's frontmatter (`lang`, `tags`, existing `cover`/`coverAlt`) and body.
2. Distill a visual brief tailored to the article:
   - **Aesthetic**: quiet editorial still life or tactile illustration with restrained composition, warm natural or structured directional light, subtle texture, and balanced negative space.
   - **Metaphor**: express the article's core idea through concrete, small symbolic objects—calm workbench, layered translucent geometry, or routed physical paths for technical posts; open notebook, window light, or quiet desk objects for reflective essays. Keep the scene purely visual with no embedded text, letters, logos, or UI screenshots.
   - **`coverAlt`**: one concise descriptive sentence matching the post's `lang` (e.g., Chinese for `zh`, English for `en`).

Done when the target Markdown file exists, `<slug>` is resolved, and both the image prompt and `coverAlt` are drafted.

## 2. Generate and inspect the 3:2 cover

1. Generate a `3:2` landscape image (`AspectRatio: "3:2"`, matching `.article-header__cover` in `projects/app/app/pages/blog/[title].vue`) using the available image-generation tool. When revising an existing cover or matching the blog's visual tone, pass the reference image if helpful.
2. View the generated image to confirm `3:2` framing, tonal fit with the article, and clean visual execution free of stray text or artifacts. Regenerate or refine if it misses the mark.

Done when an inspected `3:2` image satisfies the visual brief.

## 3. Save the asset and update frontmatter

1. Save the image to `projects/app/public/images/blogs/<slug>/cover.<ext>` matching its actual format (`jpg`, `png`, or `webp`; create the directory if missing, and remove any stale `cover.*` with a different extension).
2. Update the YAML frontmatter of `projects/app/content/blog/<slug>.md` while preserving all existing fields:
   - `cover: /images/blogs/<slug>/cover.<ext>`
   - `coverAlt: <concise alt text matching lang>`
   - Remove any legacy `coverGenerated` block if replacing a previously script-generated cover.

Done when `projects/app/public/images/blogs/<slug>/cover.<ext>` exists on disk and the post frontmatter contains valid `cover` and `coverAlt` fields.

## 4. Verify green

Run:

```sh
pnpm --filter app test && pnpm --filter app typecheck
```

Done when both Vitest and Nuxt typecheck exit `0`.
