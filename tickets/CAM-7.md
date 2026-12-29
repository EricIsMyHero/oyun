---
id: CAM-7
title: Align Arena and regression checks with authored Mundane stats
status: done
sprint: 1
---

The author confirmed the new base stats and star levels in rarity/mundane.json are intentional. Preserve them. Do not regenerate that file from the old role defaults.

- Run node scripts/audit-mundane.mjs. Hammies should reach 52 health, 9 damage and 1575 speed. Arena previously computed 52.2, 8.8 and 1650.
- Check stat identities, units, fourth-star hooks and the generator separately. Matching numeric strings alone cannot verify those.
- At 0814e5a, 23 of 958 tests failed before tooling changes. Review each failure against the authored values. Soldier range is now 4275, while tests/arena-catalog.test.cjs expects 4000.

Acceptance — Arena upgrades and Codex agree, regeneration preserves authored values, and node --test tests/*.test.cjs passes without weakening coverage.

The authored targets now drive Arena. The generator skips Mundane. Historical tests use the pre-update field changes in tests/fixtures/pre-mundane-balance.json.
