---
tags:
  - pwb
  - session
  - planet
date: 2026-11-29
---

# 29 November — World Inspector & society

[Sessions](my-react-app/README.md) · [Final project](README_Final%20Project.md#29-november) · [Planet](my-react-app/src/assets/README/NOTEBOOK/10-planet/README.md)

Live: [https://pwb2026-3cb0f.web.app/#planet](https://pwb2026-3cb0f.web.app/#planet)

## Progress

- Household villagers (capacity, day leave/return, no extra houses).
- Infrastructure requests from real trips (approve-only).
- World mods: chop / mine / farm / gather + inventory + regen.
- Controls simplified into a compact accordion.
- **World Inspector** replaces Debug inside Controls (last section, collapsed).
- Movement trails: robots red, villagers blue, Clear Trails, surface-following glow lines.
- Deployed to Firebase Hosting.

## Today's script

1. Open the live Planet tab.
2. State the rule: settlement follows the ground.
3. Controls → World Inspector → Maps (Land & Water, Height, Roads).
4. Movement Trails on (red agents, blue villagers).
5. Villagers / Infrastructure panels if needed. Approve only.
6. Clear Trails. Collapse World Inspector.

## Code

`planetVillagers.js`, `planetInfrastructure.js`, `planetWorldMods.js`, `planetTrails.js`, `debugLayers.js`, `PlanetCanvas.jsx`, `App.jsx`, `App.css`.
