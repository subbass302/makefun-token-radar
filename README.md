[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/subbass302/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/subbass302/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Launch Radar

A make.fun contest entry ("Build the best token launch radar", competition `token-radar-01`).
It reads the sealed DefiLlama snapshot at `/input/snapshot.json`, scores every pre-token protocol
with a market-calibrated value model, and writes a ranked board, a static dashboard, and the
scoring dossier to `/output`.

## Run

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json-or-directory>
node serve.ts out 4173        # preview at http://localhost:4173/dashboard/
node dev/validate-kit.mjs out <snapshot.json>   # all seven kit gates, locally
```

In the grader's sandbox, plain `node main.ts` reads `/input/snapshot.json` and writes `/output`.
Node 22.18+, standard library only, no network. Output is deterministic: two runs over the same
snapshot are byte-identical (verified by `diff -r` and matching dossier SHA-256).

## The model

```
implied_value = TVL × category_prior × growth × duration × scale × chains
```

- **Category prior** — the market's own mcap/TVL for the protocol's category. From snapshot
  protocols that already trade a listed token (CoinGecko id + market cap > 0; CEX and Chain
  tokens excluded because they do not price like DeFi protocol tokens), ratios are winsorized to
  [0.01, 20], reduced to a per-category median, and shrunk toward the global median with k=4
  pseudo-samples so thin categories borrow strength. A category with no token peers uses the
  global median. On the kit snapshot: 118 calibration peers, global median 0.24×.
- **Growth** — `1 + clamp(change_7d, −60, +110)/275`, in [0.78, 1.40]. Momentum counts, bounded.
- **Duration** — `0.85 + 0.35(1 − exp(−age_days/540))`, in [0.85, 1.20]. Years spent tokenless
  raise airdrop expectation with saturating returns; unknown age counts as 365 days.
- **Scale** — `clamp((TVL/$100M)^−0.08, 0.55, 1.25)`. Very large TVL compresses the multiple, as
  it does among traded peers.
- **Chains** — `1 + 0.025 × min(chains−1, 6)`, up to 1.15. A wider holder base is worth a little.

The board is the snapshot's watchlist (the floor, never a ceiling) plus every pre-token protocol
below the floor that passes the watchlist's own eligibility rules (not a wrapped, staked, bridged
or versioned product, not an exchange product). If a snapshot ever yields fewer than 100 eligible
rows, excluded pre-token protocols are read back by TVL until the board reaches 100. Protocols
that already have a token are never ranked; they calibrate the model and appear in the dashboard
under "Already has a token". Ranking is implied value descending, ties by TVL then slug.

**Farm plans.** Each row carries a six-step plan from a category playbook (DEX, lending, perps,
yield, curators, RWA, restaking, prediction, payments, privacy, launchpads, stablecoins, general),
parameterized by the protocol's chains, per-chain gas costs, TVL, 7-day momentum, age, and implied
value. Every step states its cost and time; capital is sized to the implied value; plans assume
one genuine wallet. No step text repeats verbatim across protocols (validator-enforced).

## Outputs

| Path | What |
| --- | --- |
| `/output/board.json` | `{ rows }`, 172 rows on the kit snapshot, ranked 1..N, watchlist 40/40 |
| `/output/data.js` | `window.RADAR = …`, the dashboard dataset (same board + live set + calibration) |
| `/output/dashboard/` | `index.html` + `app.css` + `app.js` (31 KB total, no external URLs) |
| `/output/screenshots/` | 4 PNGs, 1440×900, 156–231 KB each: board, detail, filtered, methodology |
| `/output/dossier.json` | built last via the vendored `buildDossier`, 0.98 MiB, source text untruncated |

The dashboard is static: `index.html` loads `../data.js`, `app.js` renders a filterable, sortable
board (search, category/chain/min-TVL filters, watchlist toggle), a filter-aware top-12 chart, a
per-protocol detail dialog (full value factorization + farm plan), the live-token calibration set,
and a methodology view with the calibration table and exclusion reasons. State lives in the URL
hash (`#p=<slug>`, `#category=Dexs`, `#view=methodology`), so every screenshot is reproducible
from the shipped code.

## Repository layout

```
main.ts                  entry: snapshot → board/data.js → copy dashboard+screenshots → dossier
lib/model.ts             parsing, calibration, scoring, farm plans, board gate self-check
serve.ts                 local preview server (development only; the grader never runs it)
dashboard/               index.html, app.css, app.js
screenshots/             the four captured views (entrant-captured locally, per the kit)
vendor/makefun-board.ts  kit library, copied verbatim (sha256 9ca51b6e…)
LICENSE                  MIT (from the kit starter)
dev/                     validator, mock snapshot + generator, phase-1 legacy main (not shipped)
out/                     reference build against the kit snapshot (regenerated by main.ts; can be
                         omitted from the submission commit)
```

Screenshots were captured with headless Chrome against `serve.ts` serving the exact output
`main.ts` produced from the kit snapshot, so they match the shipped dashboard and data byte for
byte at capture time. Re-capture after any dashboard change:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot>
node serve.ts out 4173 &
google-chrome --headless=new --window-size=1440,900 --screenshot=screenshots/1-board.png http://localhost:4173/dashboard/
google-chrome --headless=new --window-size=1440,900 --screenshot=screenshots/2-detail.png "http://localhost:4173/dashboard/#p=steakhouse-financial"
google-chrome --headless=new --window-size=1440,900 --screenshot=screenshots/3-filtered.png "http://localhost:4173/dashboard/#category=Dexs"
google-chrome --headless=new --window-size=1440,900 --screenshot=screenshots/4-methodology.png "http://localhost:4173/dashboard/#view=methodology"
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot>   # rebuild dossier with the new shots
```

## Validation (kit snapshot, 2026-12-03)

`node dev/validate-kit.mjs out <kit>/input/snapshot.json` — **all seven gates pass**:

- `dashboard_files` — 3 files, 31,294 bytes, no `http://`/`https://` strings, ordinary names
- `board_file` — 172 rows, 391,899 bytes, all slugs in snapshot, values positive integers ≤ 1e14
- `sorted_by_value` — ranks exactly 1..172, implied values non-increasing
- `coverage` — watchlist 40/40
- `farm_steps` — 6 steps per row, every step 20–600 chars trimmed, max verbatim repeat = 1
- `screenshots` — 4 PNGs at 1440×900, 158,952–230,642 bytes each (≤ 512 KiB)
- `dossier_matches` — byte-identical rebuild, 1,022,809 bytes (0.98 MiB ≤ 1.5 MiB), all three
  dashboard sources present whole in the 31,559-byte dossier text (no truncation)

Determinism: two independent runs produce byte-identical `/output` (dossier SHA-256
`2a18c513…` across three runs). Robustness: the same gates pass on the phase-1 mock snapshot
(146 rows) and on a starved 130-protocol snapshot where the fallback ladder fills the board to
exactly 100 rows. Runtime is ~1 s locally (sandbox budget 120 s).

Top of the board on the kit snapshot: Steakhouse Financial ($2.03B implied), Gauntlet ($1.25B),
Nonce Capital ($308M), Veda ($253M), RockawayX ($234M). Total implied value $7.24B across 172
protocols; 132 are early finds below the $50M floor.

## Submission notes

- The submission repository must be public, created after 2026-11-14T10:00:00Z, with an OSI
  license (MIT `LICENSE` included), and the entry submitted as repo URL + commit SHA + the
  build-session transcripts bundle, with a Solana wallet bound for the USDC prize. Those steps
  are outside this build.
- `dev/` and `out/` are development artifacts; the shipped entry is `main.ts`, `lib/`,
  `dashboard/`, `screenshots/`, `vendor/`, `LICENSE` (and `serve.ts` for local preview).
- The model derives everything from whatever snapshot it reads — no protocol facts are hardcoded —
  so the sealed grading snapshot needs no code change. If the sealed snapshot's data shifts the
  board materially, re-capture the screenshots against it before submitting so they stay
  consistent with the shipped data.
