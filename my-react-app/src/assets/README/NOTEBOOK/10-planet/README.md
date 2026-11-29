---
tags:
  - pwb
  - planet
  - process
date: 2026-10-28
---

# Planet

[All areas](my-react-app/README.md) · [[README_Final Project]]

The Field tab is a height on a plane. This view wraps the same noise around a ball, then asks a harder question: if the land is real, where is a house allowed to stand?

Open the app on **Planet**, or go to [http://localhost:5173/#planet](http://localhost:5173/#planet). The published copy is [https://pwb2026-3cb0f.web.app/#planet](https://pwb2026-3cb0f.web.app/#planet).

## Position

Settlement has to follow the ground. **Stepped** only changes the color. The mesh stays a smooth hill, the way [Messenger](https://messenger.abeto.co/) keeps a round planet. Trees and houses sample that mesh. They are not a second layer, and they are not allowed in the water.

## Method

1. Sample the noise stack at each vertex (`planetHeight` in `planet.js`).
2. Normalize height to 0–1 across this planet (`aElev`).
3. Push the vertex out by the raw noise height. Stepped color is a shader read of `aElev`. It does not stair-step the mesh.
4. Build a surface sampler so later queries hit the mesh, not a second copy of the noise.
5. Lay roads on dry land. Place a house only if the whole footprint sits above the shore. Place a tree the same way, then sink it a little so the trunk meets the ground.

The look starts from Messenger. Roads as a painted mask, toon ink, a walker. The land rule comes from **SimCity** and **Cities: Skylines**: a town is a road network on dry ground, not props on a picture. Full list: [[README_Final Project#References]].

## Process film

Dock tab **Process**. Tiny Glade-style reveal of this planet. The world is already built. Play turns layers on in order: wire sphere → height → color → sea → roads → houses → trees → lamps and cars → UFO → walker → hold. **3:30 at 1×.** Pause, rate, scrub, record a WebM. Hide puts the panel away. Full write-up: [[README_Final Project#11 November]].

## World Inspector

Controls accordion → **World Inspector** (last section, collapsed by default). Large buttons, short labels.

- **View:** Grid, Coordinates, Wireframe
- **Visibility:** Ocean, Buildings, Robots
- **Movement Trails:** Agent Trails (red), Villager Trails (blue), Clear Trails
- **Maps:** Land & Water, Height, Roads

Trails are read-only overlays on the sphere. Full write-up: [[README_Final Project#29 November]].

## Code

`planet.js`, `PlanetCanvas.jsx`, `planetTown.js`, `planetWalker.js`, `planetAgent.js`, `planetVillagers.js`, `planetInfrastructure.js`, `planetWorldMods.js`, `planetTrails.js`, `worldProcess.js`, `ProcessFilm.jsx`, `debugLayers.js`.
