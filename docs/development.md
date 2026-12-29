# Development workflow

## Plan with Sprintdown

Install [Sprintdown v0.7.0](https://github.com/delefrati/sprintdown/releases/tag/v0.7.0) for your platform and verify its checksum. From the repository root run the following commands.

```sh
sprintdown check
sprintdown serve --no-push
```

Use the local URL printed by the command. The board follows origin/main. Its edits can create local commits. Automatic pushing is disabled in sprintdown.yml. For a normal Git review, edit [the Markdown files](../tickets/) directly on your working branch and run the check before committing. The initial sprint dates are planning estimates. Six shipped milestones are recorded as done in the backlog to keep them out of current velocity.

[CAM-7](../tickets/CAM-7.md) tracks the failing tests on 0814e5a. Reproduce with `node --test tests/*.test.cjs` and compare against the specific changes before adjusting card data or tests.

Run `node scripts/audit-mundane.mjs` for a read-only review of the first three upgrade targets. This does not check passive behavior. The star-levels generator skips mundane.json. Verify the passive rules with `node --test tests/card-stars.test.cjs`.

## Prepare context with CodePiler

Run these commands from the repository root with Bash, Node and npm. The first invocation downloads [CodePiler 0.2.0](https://github.com/noobCoderVP/codepiler) through npx. It reads selected files locally. No API key is needed.

```sh
bash scripts/context.sh charms
bash scripts/context.sh arena architecture
bash scripts/context.sh arena performance
bash scripts/context.sh charms unused
bash scripts/context.sh balance refactor
bash scripts/context.sh cards tests
```

The first argument selects a file group. The second selects a prompt preset and defaults to listing files and estimated token counts. The cards group focuses on Mundane. Update the file lists in [context.sh](../scripts/context.sh) as work changes. The 100k budget covers the generated prompt only. Inspect it before use. A prompt does not run an audit, modify code or execute tests. Bundles are written under a fresh private directory in /tmp, outside the published site. Delete them after use.

## Arena and reward flow

```mermaid
flowchart LR
  Data[Card and spell JSON] --> Catalog[catalog.mjs]
  Catalog --> App[app.mjs]
  App --> Replay[replay.mjs]
  Replay --> Engine[engine.mjs]
  Engine --> Bot[bot.mjs]
  Engine --> Map[map.mjs]
  App --> Renderer[renderer.mjs]
  Renderer --> Landscape[landscape.mjs]
  App -->|Completed live matches| Charms[js/core/charms.js]
  Chest[js/modules/chests.js] -->|Successful chest opening| Charms
  Inventory[js/modules/charms.js] --> Charms
  Road[js/modules/trophyroad.js] -->|Reads trophy count| Charms
  Charms --> Storage[(Browser local storage)]
```

Battle playback must never grant a second reward. Verify changes across both entry points with `node --test tests/charms.test.cjs` and `node tests/arena-replay.browser.cjs` using Playwright and Chromium.
