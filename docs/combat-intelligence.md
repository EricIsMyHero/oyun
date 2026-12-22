# Combat Intelligence

Run from the repository root with Node 24. The simulator uses ArenaEngine without a renderer or bots. It never modifies balance data. Use a new output folder for each run.

## Reproduce the sample

```sh
node scripts/combat-intelligence.mjs --probe --runs 10 --out output/probe
node scripts/combat-intelligence.mjs --teams hammies+scrapy,nitrox+nortex,venomora+henry --runs 10 --levels 0,1,2,3,4 --out output/duos
```

The first run covers Hammies, Scrapy, Nitrox, Nortex, Venomora and Henry. Each of the 15 pairs plays 10 encounters at 3 vs 3, 10 at 4 vs 3 and 10 at 3 vs 4. Only the upgraded side counts in the fourth-star standings. Both sides count in the baseline. This estimates the marginal effect of the fourth star under fixed opposition.

In the 450-encounter sample, Nitrox won 20 of 50 encounters at each level. Against Scrapy, eight losses became draws. With half credit for draws, Nitrox rose from 40% to 48%. Henry won all 50 baseline encounters despite ranking fifth in base Power among these six cards. This is a reason to investigate mana cost and matchups before changing a stat.

The second run compares three ordered pairs at five levels, for 150 encounters. Venomora followed by Henry won all 100 encounters it entered. It costs 15 mana, compared with 13 for Nitrox and Nortex and 7 for Hammies and Scrapy. Test other opponents and both deployment orders before drawing conclusions about synergy.

## Experiment rules

- Use comma-separated root IDs for `--teams`. Join two distinct IDs with `+` to play them in that order. Only battle-ready cards can deploy. Ascension partners must be on the same team. Unplayed deck fillers exclude those partners. Ethereal cards use `--form 1` by default or `--form 2`.
- Each side starts with normal mana. Every quarter-second it tries to pay for the next card and place it on a designated route, starting six tiles from its base and falling back toward the castle. Each card deploys once. The engine handles summons, attacks, fog, terrain, recovery and mana regeneration. No spells or subsequent cycles are played.
- Every pair of runs uses the same seed and map with seats reversed. The default is two runs per pair per level. Ten runs cover all five maps once in each seat. Supply a positive even `--runs`, a positive integer `--seed` and optionally `--maps verdant,waterfall,lava,swamp,prison`. Preserve team order, run settings and code revision when comparing experiments.
- A castle result takes precedence. Once both teams finish deployment and shots in flight resolve, a side without surviving units or queued deployment streams loses. Simultaneous elimination draws. At the time limit, higher castle HP wins and equal HP draws. The default limit is 60 seconds, adjustable with `--seconds` up to 420. An incomplete deployment at timeout fails the trial.
- Normal `--levels` compares equal opponents at each chosen level (0 means base). Use `--probe` separately. Neither mode estimates live player win rates or Survival balance.

## Reports and scale

Read `report.md` for standings and `report.json` for individual matchups and map results. Each run also writes `settings.json` and `battles.jsonl`. Raw mana and castle HP are ordered by team A then B regardless of seat. Win percentage includes draws in the denominator. Score counts each draw as half a win. Rank compares scores within a level against the sum of base Codex Power. Counter candidates are up to three opponents with more wins than losses against that team. Always check sample sizes.

```sh
node scripts/combat-intelligence.mjs --teams all --runs 100 --plan
```

At 148 ready roots this schedules 10,878 pairings and 1,087,800 encounters at one level. Remove `--plan` to execute. The full run can take many hours. For separate workers split pairings across identical checkouts using distinct output directories. Merge complete shards to calculate global rankings.

```sh
node scripts/combat-intelligence.mjs --teams all --runs 100 --shard 1/2 --out output/first
node scripts/combat-intelligence.mjs --teams all --runs 100 --shard 2/2 --out output/second
node scripts/combat-intelligence.mjs merge output/merged output/first output/second
```
