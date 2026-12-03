# CyberBattleBoard

A futuristic translucent-glass territory control & cyber-warfare tactical card strategy game played across a **50×50 holographic grid** (plus optional **24×24 Blitz** mode), blending the tactile 3D fanned card architecture of *Forty-Five* with a full-screen Minesweeper-clean neon command deck.

**Live GitHub Pages Demo:** https://dboss212121.github.io/cyberbattleboard/

## Core Gameplay

- **50×50 Cyber Grid:** Player 1 (**Purple**, Rows 1–15) vs. Player 2 (**Teal**, Rows 36–50). Both start controlling their entire backline.
- **Dual-Condition Victory (Must satisfy BOTH):**
  1. **Condition 1 — Home Sector Dominance:** Control at least **12 of your 15 Home Rows** (≥12 tiles & leading opponent per row; 6/8 on Blitz).
  2. **Condition 2A — Midline Supremacy:** Hold strict majority (>50%, 26+ tiles) on **both Row 25 & Row 26**, **OR**
  3. **Condition 2B — Backline Breach:** Hold strict majority (26+ tiles) on your **opponent's back row**.
- **Interactive Board Landmarks:**
  - **⇄ Trading Posts (4 gold 2×2 pads):** Occupying any Trading Post tile grants an additional `-1` card discount at the Trading Post (stacks with *Trade Optimizer* down to 1 card).
  - **◈ Neural Relay Nodes (6 cyan beacons):** Capturing an active Relay unleashes an instant **25-tile diamond Signal Cascade**.
  - **⛨ Midline Firewall Bunkers (2 hex anchors):** Fortify adjacent Midline tiles against one non-piercing enemy hit.
- **3D Translucent Glass Cards:**
  - **Flip Cards:** *Pistol* (Upgrade Key), *Drone* (+1 Draw), *Trident*, *Longshot* (Flip-on-Touch Viral), *Crossfire*, *Shotgun*, *Grenade*, *EMP Wave*, *Prism Fork*, *Virus Seed*, plus Elite Trading Post payloads: *Railgun* (full 50-tile row/column beam!), *Nova Grid*, *Carpet Bomb*, *Spy* (flood-fill hijack), and *Orbital Ion*.
  - **Tech Cards:** *Data Purge* (Force Discard), *Packet Siphon* (Steal), *Deep Scan* (Reveal Hand + Shields), *Uplink Jam* (Skip Draw), *System Freeze* (Skip Action), *EMP Scramble* (Shield Breaker).
  - **Shield Reactions:** *Minimize*, *Deflect* (rotates 90° & redirects), *Reflect* (mirrors Flip or Tech right back at the attacker!), and *Cancel*.
  - **Permanent Upgrades:** *Rapid Uplink*, *Attack Booster*, *Trade Optimizer*, *Shield Accelerator*, *Neural Overclock*, and *Aegis Capacitor*.
- **3 AI Commander Personalities:** Challenge **VEX-9** (*The Snarky Tactician*), **KRAKEN.EXE** (*The Chaos Blitzkrieg*), or **AEGIS-0** (*The Grandmaster Citadel*) with live animated waveform comms and distinct strategic playstyles — or play **Local 2-Player Hotseat**.

## Architecture

Clean separation between headless game rules and rendering/UI layers:

```text
js/
├── core/      # Constants, card catalog, CyberBattleGame state machine
├── board/     # 50x50 typed-array grid, zones, landmarks, bunkers, virus seeds
├── engine/    # Pattern generator, placement validation, cascades, victory eval
├── systems/   # Markets, Shield Intercept transforms, Upgrade Forge, Tech resolver
├── players/   # Deck/hand/discard management, auto-reshuffle, upgrades
├── ai/        # Tactical heatmap AI evaluator & 3 Commander personalities
├── ui/        # High-DPI 60fps Canvas board, 3D glass card builder, flight animator, Web Audio synth, floating corner HUD
└── app.js     # Thin controller binding headless engine <-> UI
tests/
└── engine.test.mjs  # Headless Node unit test suite
```

## Running Locally & Testing

```bash
# Run headless rule engine unit tests
node --test tests/engine.test.mjs

# Serve static files locally (zero build step)
python3 -m http.server 8080
```
