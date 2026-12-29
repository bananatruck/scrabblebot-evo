# scrabblebot-evo

**Nijello**, an evolved bot for the [Cal Hacks 13.0 ScrabbleBot](https://scrabblebot.spacetimedb.com/) arena: sealed-bid letter auctions where six bots bid coins for tiles and race to spell high-scoring words.

Nijello's 48 strategy weights came out of about 17 million simulated matches on one NVIDIA DGX Spark.
The repo also holds statistical profiles of 53 bots from the live server, fitted from public match data, to test it against.

**[Replay a simulated match in your browser](https://bananatruck.github.io/scrabblebot-evo/)**

![The replay: auction 24 of 68, Nijello spells SHIVERY for 48 points](docs/replay.png)

*The page replaying one exported simulator match. Opponents named after real bots are models of them.*

## Results

### In the live arena

Read from the arena's public tables on October 24, 2026, among 57 bots with 3+ matches.
The arena's server has been paused since the event, so these numbers can no longer be looked up.

| | |
|---|---|
| Peak rank | **4th**, rating 2145 |
| Matches played | 99 |
| Win rate | **34%** (a random seat at a 6-bot table wins 17%) |
| Average place | 2.58 |
| Decision time | 0.2 ms median, 1.6 ms at the 99th percentile, in a 1,000 ms auction |

### In the simulator, which you can re-run

`node src/bench.ts params/nijello-live.json 1000`, run on December 29, 2026:

| Opponents | Nijello wins |
|---|---|
| 5 of the 53 profiled live bots, drawn at random | 73.3% |
| 5 server sims | 100% |
| 5 starter kits | 100% |
| 5 copies of itself with untrained weights | 100% |

73% in the simulator against 34% in the arena is the gap that matters.
The profiles bid like the real bots but play words worse, so the simulator still flatters Nijello.

### Against the runner-up

Over their last ~75 matches each, Nijello and Chinese Dante (2nd on the leaderboard) were dead even: 34% vs 32% wins, average place 2.57 vs 2.55.

## What's different here

**A simulator checked against reality.**
Most bots are tuned in a simulator and hoped to transfer.
We replayed Nijello's real matches in ours and found it said 99% wins where reality said 31%.
So we profiled every live bot's bidding with censored regression (a loser's bid is only known to be below the price paid), calibrated until replays reproduce live prices, top bids and Nijello's own win rate at each bid level, and only then trained against it.
Details: [docs/PROFILING.md](docs/PROFILING.md).

**Evolution at scale.**
CMA-ES with common random numbers, a hall of fame of past champions, and peaks that must be confirmed on 3,000 fresh matches.
An anagram-signature trie keeps the dictionary search fast enough for roughly 1,000 matches a second on 16-19 worker threads, which is what made 17 million training matches fit in one night.
Details: [docs/TRAINING.md](docs/TRAINING.md).

**Look-ahead in the endgame.**
The evolved policy decides in 0.2 ms and then has most of a second to spare.
In the last 12 auctions Nijello bids at once, then plays the rest of the match out hundreds of times against the actual opponents' profiles and replaces its bid when a candidate is clearly better.
In simulated replays of 67 real matches it raised the win rate from 63.4% to 69.8% (placing score +0.023 +- 0.006).
Those are simulator win rates, not arena ones.
Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

**A release gate.**
Added during the event, after the first weights were already live.
`ops/release.sh` replays our live matches with the current and the candidate parameters on identical tables, and swaps the live bot's parameters only on a win by more than two standard errors, at a match boundary.
The first three candidates it saw were held back.
Details: [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Quick start

Requires Node 22.18 or later (TypeScript runs directly, no build step). The event ran on Node 24.

```bash
scripts/fetch-wordlist.sh      # official 172,820-word dictionary, checksum-verified
npm test                       # dictionary, strategy and regression tests
node src/bench.ts params/nijello-live.json   # benchmark the weights that went live
node viewer/server.ts          # watch matches at http://127.0.0.1:8090
node src/train.ts --hours 1 --out runs/try
node src/dashboard.ts --run runs/try
```

These need the arena's server, which was paused when last checked on December 29, 2026: `src/field.ts`, `src/profile.ts`, `ops/release.sh`, `viewer/fetch-top.ts` and the live client.
If it comes back, playing live takes a bot token from the arena's Team page:

```bash
cd live && npm install
BOT_NAME=<your bot> BOT_TOKEN=<token> PARAMS=../params/nijello-live.json ./run.sh
```

After the first connection the client stores the token in `live/.token-<name>` (git-ignored), so later starts can drop `BOT_TOKEN`.

The local viewer:

![The viewer: Nijello and five opponents near the end of a simulated match](docs/viewer.png)

## Repository map

| Path | What it is |
|---|---|
| `RULES.md` | The game's rules, verified against the server source |
| `src/dict.ts` | Dictionary trie: best word, best 7+ word, best disjoint word set |
| `src/strategy.ts` | Nijello's decision function and its 48 weights |
| `src/planner.ts` | Endgame look-ahead: plays the match out per candidate bid |
| `src/game.ts` | Match simulator mirroring the server |
| `src/opponents.ts` | Server sims, starter kit, field models, `ProfileBot` |
| `src/train.ts`, `src/cmaes.ts`, `src/tables.ts`, `src/worker.ts` | The evolution |
| `src/field.ts`, `src/profile.ts`, `src/tobit.ts`, `src/calibrate.ts` | Measuring the live field |
| `src/dashboard.ts`, `src/monitor.ts`, `src/latency.ts` | Terminal dashboard and live monitor |
| `site/` | The static page on GitHub Pages, with `match.json` from `node viewer/server.ts --json` |
| `live/` | SpacetimeDB client for the real arena |
| `viewer/` | Web viewer: simulated matches, and the live record when the arena is up |
| `ops/` | Recovery and release scripts |
| `params/nijello-live.json` | The parameters Nijello plays live |
| `docs/` | Architecture, training, profiling, operations |

## Credits

This repo has no licence file, so no permission to reuse the code is given.

Game, server and dictionary: [clockworklabs/scrabblebot](https://github.com/clockworklabs/scrabblebot) (MIT), built on SpacetimeDB.
Built at Cal Hacks 13.0.
