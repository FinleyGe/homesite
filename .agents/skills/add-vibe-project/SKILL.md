---
name: add-vibe-project
description: Add a vibe-project to the homesite /projects showcase. Use when adding a new GitHub repository to the vibe-projects list.
---

# Add a Vibe-Project

## 1. Resolve repository metadata

Accept a GitHub URL, `owner/repo`, or bare repo name (default owner: `FinleyGe`).

1. Fetch live metadata via `gh api repos/<owner>/<repo>` (or `https://api.github.com/repos/<owner>/<repo>` if `gh` is unavailable) to get `stargazers_count` and `description`. Read the repo's README when `description` is empty or too thin to summarize accurately.
2. Read `projects/app/app/const/projects.json` and confirm the new `id` and `repo` are unique.

Done when `repo`, live `stargazers_count` (or `0` if unreachable, flagged for the final reply), and accurate summary context are gathered, and uniqueness is verified.

## 2. Add the entry to `projects/app/app/const/projects.json`

Append a project object to the array in `projects/app/app/const/projects.json` (or insert where the user specified):

- `id`: kebab-case slug matching the repository name.
- `title`: Title Case display name.
- `repo`: `"<owner>/<name>"`.
- `href`: `"https://github.com/<owner>/<name>"`.
- `description`: one concise sentence each for `en` and `zh` stating what the project is, its notable stack/runtime, and key capabilities, matching existing entries in length and tone.
- `fallbackStars`: non-negative integer from step 1.

Done when the new object is valid JSON in `projects/app/app/const/projects.json` with all six fields populated.

## 3. Verify green

Run:

```sh
pnpm --filter app test && pnpm --filter app typecheck
```

Done when both Vitest and Nuxt typecheck exit `0`.
