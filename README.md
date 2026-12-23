# Thornthrone

A real-time 1v1 desert card arena game built with TypeScript, HTML/CSS, Canvas 2D, Web Audio, and PeerJS WebRTC. Two kingdoms of living cacti and desert creatures clash across an oasis canyon to claim the Thorn Throne.

## Game Rules

- **Arena**: 18×32 portrait grid divided by an oasis river (rows 15–16) with two wooden bridges at `x = 3.5` and `x = 14.5`.
- **Towers**:
  - **2 Guard Towers** per side (`2500 HP`, `90` damage every `0.8 s`, range `7.5`). Worth `1` point each.
  - **1 Throne Tower** per side (`4200 HP`, `110` damage every `1.0 s`, range `7.0`). Inactive until it takes damage or a friendly Guard Tower falls. Destroying the Throne Tower awards `3` points and wins immediately.
- **Match Clock & Overtime**:
  - `3:00` regular match time. If tied at `0:00`, a `2:00` sudden-death overtime begins where the next destroyed tower decides.
  - If still tied after overtime, the player whose weakest surviving tower has the lowest HP percentage loses (exact tie = draw).
- **Sap Energy**:
  - Start with `5` Sap, max `10`, regenerating `+1` every `2.8 s` (`2×` speed during the final minute and overtime).
- **Decks & Deployment**:
  - Build an 8-card deck (`4` in hand + `Next` card visible; played cards cycle to the back).
  - Troops & buildings deploy on your own half with a `1 s` deploy timer. Destroying an enemy Guard Tower unlocks a 6-row forward strip on that lane.
  - Spells cast anywhere and deal `35%` damage to towers.

## Local Setup

```bash
bun install
bun run dev
```

Run the test suite (Vitest — use `bun run test`, not `bun test`) and strict type-check:

```bash
bun run test
bun run lint
bun run build
```

## Deploying to GitHub Pages

1. Push this repository to GitHub on the `main` branch (including `bun.lock`).
2. Open **Settings → Pages** in your GitHub repository and set **Source** to **GitHub Actions**.
3. The included `.github/workflows/deploy.yml` workflow automatically runs `bun install --frozen-lockfile`, `bun run lint`, `bun run test`, `bun run build` (setting `VITE_BASE_PATH` to `/<REPO-NAME>/`), and deploys `dist/` using the official GitHub Pages actions.

## Limits of the P2P Model

- **Signaling Dependency**: Room codes (`thornthrone-v1-CODE`) rely on PeerJS's default public PeerServer for initial WebRTC SDP/ICE exchange. Once connected, gameplay traffic flows peer-to-peer.
- **Strict NAT / Firewalls**: Public STUN servers (`src/net/iceConfig.ts`) handle most home and mobile networks, but symmetric NATs or corporate firewalls can block direct WebRTC connections. Optional TURN relay URLs can be supplied via `VITE_TURN_URL`, `VITE_TURN_USERNAME`, and `VITE_TURN_CREDENTIAL` environment variables at build time without storing secrets in the repository.
- **Host Authority**: The room creator runs the authoritative 20 ticks/s simulation (driven by a Web Worker to resist background throttling). If the host closes their tab permanently beyond the 15-second reconnect window, the match ends.
