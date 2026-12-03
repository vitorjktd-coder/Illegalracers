# LONGSHOT PROTOCOL

A mobile-first 3D sniper shooter built with Three.js. Three operations share one large
procedural valley — village, military base, forest, mountain ring — with full ballistics,
stealth, enemy patrols, weather, progression and cinematic killcams. No external assets,
no network calls, no build step: everything is generated at runtime.

## Play

The game is a static site. Serve the repository root with any static server:

```bash
python3 -m http.server 3002
# then open http://localhost:3002
```

Landscape (16:9) is recommended on phones. A WebGL2-capable browser is required.

## Controls

**Desktop**

| Action | Input |
| --- | --- |
| Move | `W A S D` |
| Look | Mouse |
| Sprint | `Shift` |
| Fire | Left click / `Space` |
| Scope / aim | Right click / `Q` |
| Cycle zoom | Mouse wheel (while scoped) |
| Reload | `R` |
| Crouch | `C` |
| Interact / exfil | `E` |
| Hold breath | `Shift` while scoped (or hold aim) |
| Cycle zero range | `Z` |
| Pause | `Esc` / pause button |

**Mobile / touch**

- Drag the left joystick to move; drag anywhere on the screen to look.
- `SCOPE`, `AIM`, `FIRE`, `RELOAD`, `CROUCH`, `USE`, breath and zero buttons are on screen.
- Sensitivity, scope sensitivity, invert-Y, volume, quality and render scale are in Settings.
- Touch hardware is auto-tuned to medium quality / 0.9 render scale on first launch.

## Features

- **Ballistics** — gravity drop, wind acceleration, bullet travel time, segment collision,
  scope zeroing (100–700 m) and range readout.
- **Stealth & AI** — patrols, suspicion/alert states, vision cones, line-of-sight checks,
  gunshot alerts, alarm escalation, suppression and area damage.
- **Killcam** — shots predicted to hit beyond 68 m trigger a slow-motion bullet follow and
  impact orbit, with distance, flight time and headshot callouts.
- **Missions** — three sequential operations with unique spawns, objectives, weather and
  enemy layouts:
  1. *Ashes of Kalinov* — daylight village, eliminate Colonel Varga, destroy the radio, exfil.
  2. *Night Watch* — storm-lit military base, rupture three fuel cells, eliminate the officer.
  3. *Whiteout* — dawn blizzard, clear six hunter patrols, kill the tower marksman, exfil.
- **Progression** — XP, levels, credits, star ratings, sequential unlocks and a persistent
  armory (three rifles, four optics, four finishes) saved to `localStorage`.
- **World** — continuous heightfield terrain, vertex-coloured mountain ring, instanced
  forest, village and base props, destructible crates/barrels/fuel cells, extraction zones,
  rain and snow particles, day/night/dawn lighting and dynamic weather.
- **Presentation** — synthesized WebAudio gunshots, impacts, bolt/reload foley, UI tones,
  adaptive HUD, damage flash, compass, objective markers and a field manual.

## Project layout

```
index.html            UI, menus, HUD, touch controls
styles.css            tactical UI and responsive/mobile layout
js/main.js            entry point, WebGL guard, error surface
js/game.js            mission lifecycle, objectives, firing, stats, debug API
js/world.js           terrain, mountains, props, colliders, weather, LOS
js/player.js          movement, camera, viewmodel, scope, bolt/reload, damage
js/enemies.js         AI states, hit spheres, tower snipers, detection, tracers
js/projectiles.js     ballistic simulation, hit resolution, killcam camera
js/input.js           keyboard, mouse, pointer lock, joystick, touch actions
js/ui.js              menus, armory, settings, debrief, killcam UI
js/config.js          weapons, scopes, skins, missions, save defaults
js/effects.js         muzzle flashes, impacts, explosions, decals, weather FX
js/audio.js           synthesized WebAudio sound effects
js/storage.js         localStorage save/load/reset
js/utils.js           math, seeded noise, procedural canvas textures
vendor/three.module.js  vendored Three.js r160
```

## Notes

- Save data lives under `longshot_protocol_save_v1`. Use Settings → Reset Progress to clear it.
- The game exposes `window.game` and `window.__LONGSHOT__` for debugging; helpers include
  `debugStart(id)`, `debugTeleport(x,z,yaw,pitch)`, `debugAimAt(x,y,z)`, `debugKillAll()`,
  `debugWin()` and `debugShoot()`.
- Performance: choose `low` quality on older phones (disables shadows, reduces vegetation
  and render scale). `medium` is the mobile default; `high` targets desktop.

<!-- omgithub:readme:start -->
## 🚀 Build, play, and remix with OMGithub

**Remixed using [OMGithub.com](https://go.ondev.store/).**

[![OMGithub](https://img.shields.io/badge/OMGithub-Open%20project-orange?style=for-the-badge)](https://go.ondev.store/vitorjktd-coder/Illegalracers)
[![GitHub](https://img.shields.io/badge/GitHub-Source-181717?logo=github&style=for-the-badge)](https://github.com/vitorjktd-coder/Illegalracers)

- 🎮 [Open the project](https://go.ondev.store/vitorjktd-coder/Illegalracers).
- ✨ [Remix this project](https://go.ondev.store/vitorjktd-coder/Illegalracers?remix=1).
- 💻 [Explore the source](https://github.com/vitorjktd-coder/Illegalracers).
- 🛠️ [Check build runs](https://github.com/vitorjktd-coder/Illegalracers/actions).
- 🐛 [Report an issue](https://github.com/vitorjktd-coder/Illegalracers/issues).
- 👤 [Explore the creator's projects](https://go.ondev.store/vitorjktd-coder).
- 🌍 [Create with OMGithub](https://go.ondev.store/).
- 🧬 [Explore the remix source](https://github.com/vitorjktd-coder/Illegalracers).
<!-- omgithub:readme:end -->
