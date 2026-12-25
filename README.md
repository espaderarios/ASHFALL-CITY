# Ashfall City

The project is being built in small, testable milestones with React, TypeScript,
and Three.js. The playable world is loaded from the Ashfall City environment GLB.

## Run locally

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
```

## Deploy to Cloudflare Pages

The existing Pages project is named `3r-city`. Authenticate locally, then
build and deploy:

```sh
npm run cloudflare:login
npm run deploy
```

To use `3rc.dev`, remove only the `3rc.dev/*` route from the `3r-city` Worker
in **Workers & Pages → 3r-city → Settings → Domains & Routes**. Keep the
`game.3rc.dev` route. Then open the `3r-city` Pages project, go to **Custom
domains**, and set up `3rc.dev`. Do not add a DNS CNAME manually; Pages should
create the required DNS record. There may be a short interruption while the
root domain is moved.

Wrangler opens Cloudflare's authorization flow for you; credentials are not
stored in the project.

Open the local URL printed by Vite. First-time players see the Ashfall City
loading screen and introduction before the main menu; the introduction can be
skipped and is not shown again after it is completed. Choose **New Game** to
open the account screen. Online registration and sign-in use the Cloudflare Pages Functions API and the
dedicated `ashfall-city-auth` D1 database. Use **Play Offline** to create or
select a browser-local profile instead. After selecting a profile,
a second loading screen prepares the Ashfall City environment, Dmitri, and the
persistent town scene before enabling gameplay. Each profile's first gameplay
session on this browser plays the `Stand Up - Scheduled Frame 158` clip in
`public/assets/animations/intro.glb` from a head-tracked first-person view with
movement and camera input locked. Dmitri stays with the bus through frame 157,
walks to the nearest bus door during frames 158–168, then walks to the bus-stop
platform during frames 169–178 and idles there. The bus stops at frame 158,
opens its doors by frame 168, closes them by frame 200, and departs through
frame 500. Control starts when Dmitri reaches the bus-stop platform at frame
178; the bus departure and intro dialogue continue until frame 500. At frame
500 the bus is hidden and the intro finishes; the town and stop remain in the
world afterward.
To adjust the town's placement or ground clearance, edit `TOWN_PLACEMENT_CENTER`
and `TOWN_GROUND_CLEARANCE` in `src/game/scenes/AshfallScene.tsx`. The player
spawn height above the bus-stop platform uses `BUS_STOP_SPAWN_CLEARANCE`. The
ruined city size is controlled by `RUINED_CITY_SCALE`; it scales the ruined
town and its ground only, not the bus or bus stop. The intro's frame timings
and bus path are controlled by the `INTRO_*` constants
near the top of that file. Edit the intro animation clip names in the
`BUS_ANIMATION_FRAME0` and `INTRO_PLAYER_ACTION_FRAME*` constants. The bus
samples the ruined-town ground beneath its tire nodes, aligns its body to the
sampled slope, and adjusts each tire to the local ground height. The ruined-town
buildings move together with that ground. The bus-stop platform top is aligned
to a ground sample plus `BUS_STOP_PLATFORM_GROUND_CLEARANCE` for walk-up access. Only the
platform is collidable; the shelter meshes are visual so they cannot trap the
player. Neither uses the main city ground for elevation. A curved, textured
transition mesh follows the ruined-town ground perimeter and fades into the
main city ground; its width is controlled by `TOWN_EDGE_TRANSITION_WIDTH`.
`INTRO_BUS_STOP_CLEARANCE` sets the side gap between the middle door and
platform. `INTRO_BUS_STOP_LONGITUDINAL_OFFSET` moves the bus along its length:
positive values move it forward, negative values backward.
`INTRO_DOOR_STANDOFF_DISTANCE` controls how far outside the door Dmitri stops
before walking to the platform. The intro uses the `Walking` clip from
`public/assets/characters/Dmitri.glb` on the intro character's matching rig.
Edit intro dialogue text, inclusive frame ranges, and each line's
`audioSrc` in `src/app/IntroDialogue.tsx`. Click **Enable narration** on the
dialogue card once to allow playback; the matching clip then starts with each
line automatically. Browsers require this click before playing audio.
On foot, Dmitri uses the regular `Idle` animation by default. `Breathing Idle`
plays for five seconds after he stops running.
Intro completion is saved per profile in browser storage. Continue remains
disabled until save data is connected to the gameplay state.
In game, use **W/S** to move forward or backward relative to Dmitri's facing,
**A/D** to turn, **Shift + W/S** to run, and **Space** to jump. Walk near the
contact and press **E** to talk; press **Escape** to close the dialogue. On foot,
**A/D** turns Dmitri while the third-person camera holds its heading, making
his rotation visible; walking straight recenters the camera behind him. Dragging
orbits the camera independently. In first-person, the camera follows Dmitri's
facing direction. Press **C** to cycle
third-person, over-the-shoulder, and first-person views. Use the mouse wheel
to zoom and press **[** or **]** to adjust orbit sensitivity. Vehicle entry
and driving remain unavailable until an owned vehicle is supplied by game
state.

## Online accounts and D1

The Pages Functions API provides Google sign-in, session restore/logout,
profile updates, and per-player save slots. Google identities are verified
using an OpenID Connect ID token, and the browser receives only an HTTP-only
session cookie. Session tokens are hashed before storage in D1. Offline profiles
are stored locally in the browser.

Google sign-in uses an OAuth 2.0 authorization-code flow with PKCE and a
server-verified OpenID Connect ID token. Configure
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the Cloudflare Pages project's
production/preview variables and secrets. For local Pages Functions, copy
`.dev.vars.example` to `.dev.vars` and fill in the credentials; never commit
`.dev.vars`. In Google Cloud Console, allow the origin
`https://ashfallcity.3rc.dev` and add the exact redirect URI
`https://ashfallcity.3rc.dev/api/auth/google/callback`. Local Pages preview also
requires the origin `http://localhost:8788` and redirect URI
`http://localhost:8788/api/auth/google/callback`. A Google identity with an
email already linked to another player is not automatically linked.

Email/password registration and login are disabled on this free Workers
deployment because PBKDF2 password hashing exceeds its per-request CPU budget.
The endpoints return an explicit `501` response instead of attempting the hash.
Use Google sign-in or an offline profile; enabling password accounts requires a
hosting plan/provider that supports the required password-hashing cost.

Apply the initial schema locally before running the Pages Functions preview:

```sh
npm run db:migrate:local
npm run dev:pages
```

For production, apply the schema before deploying Pages:

```sh
npm run db:migrate:remote
npm run deploy
```

The regular `npm run dev` command remains the Vite-only frontend and supports
offline profiles; use `npm run dev:pages` to exercise the API against local D1.
Email verification, password recovery, and a published privacy notice/terms
page still require provider/configuration work and are not enabled.
The save API is ready for up to three JSON save slots, but current gameplay
progress is not yet wired to it. Treat client save fields as untrusted; money,
inventory ownership, and mission rewards need server-side validation before
they become authoritative.

## Where the code lives

- `src/main.tsx` — React application entry point.
- `src/app/App.tsx` — coordinates launch, account, and game screens.
- `src/app/LaunchScreen.tsx` — first-launch loading, intro, title menu, and
  settings/exit panels.
- `src/app/AccountScreen.tsx` — online account forms and offline profile flow.
- `src/services/authService.ts` — browser-side account API calls.
- `functions/api/` — Cloudflare Pages Functions for auth, profile, and saves.
- `functions/_lib/` — request validation, password hashing, sessions, and rate
  limiting shared by the API handlers.
- `migrations/` — D1 schema migrations.
- `src/app/GameScreen.tsx` — playable game HUD, objective, dialogue, and
  world-loading overlay.
- `src/app/App.css` — shared interface styling and responsive layout.
- `src/services/saveService.ts` — typed client calls for the cloud save API.
- `src/game/scenes/AshfallScene.tsx` — Three.js scene lifecycle, input,
  animation playback, camera, and game interactions.
- `public/assets/environment/AshfallCity.glb` — the static city environment.
- `src/game/physics/collision.ts` — player and vehicle collision bounds.
- `src/game/physics/physicsWorld.ts` — Rapier world lifecycle, fixed stepping,
  sector colliders, trigger dispatch, and debug data.
- `src/game/physics/playerPhysicsController.ts` — authoritative player capsule,
  gravity, jumping, grounding, movement, and stuck recovery.
- `src/game/physics/collisionLayers.ts` and
  `src/game/physics/triggerSystem.ts` — collision masks and trigger lifecycle.
- `src/game/physics/environmentColliders.ts` — GLB mesh-to-collider conversion.
- `src/game/entities/characters.ts` and `src/game/entities/vehicle.ts` — scene
  character setup and vehicle movement tuning.
- `src/game/player/animations.ts` — player animation names and movement settings.
- `src/game/systems/vehicles/` — named vehicle points, proximity detection,
  character state transitions, and seat attachment.
- `src/game/core/disposeObject.ts` — Three.js resource cleanup.
- `src/data/` — reserved for game content definitions as those systems are added.
- `src/state/` — reserved for shared game state and persistence.

`AshfallScene.tsx` loads `AshfallCity.glb` as one static environment and aligns
its largest flat ground mesh with the game’s ground level. Rapier is loaded
through `@dimforge/rapier3d-compat` because Vite 5 does not bundle Rapier’s
standard WASM ESM module directly. The compatibility build is loaded as a
separate lazy chunk and initializes before gameplay becomes available.

The physics world uses a fixed 1/60-second step with at most four catch-up
steps per rendered frame. Dmitri uses a 0.34 m capsule radius and 1.74 m total
capsule height, gravity of 24 m/s², 7.8 m/s jump speed, 0.28 m maximum
autostep, 50-degree climbable slopes, and 0.12 m ground snapping. The physics
capsule owns Dmitri’s world position; the scaled GLB model remains a visual child.
The Rapier controller handles grounding, falling, wall sliding, stairs, and
collision-aware movement. Press **F3** in development to show physics
colliders. Player movement queries exclude sensors through Rapier's native
filters, while trigger sensors enable kinematic/fixed and kinematic/kinematic
pairs for event delivery. Overlap recovery checks are reserved for teleports and
out-of-bounds recovery.

The GLB currently uses `Solid_*` and `Visual_*` object names. Blender
collection membership alone is not exported as glTF nodes, so the runtime reads
names on mesh objects or exported parent nodes instead. Name mesh objects
accordingly, or parent them under Empty objects with those names. `Collision_*`,
`Collider_*`, `COL_*`, and `UCX_*` are recognized as authored collision
geometry; `Trigger_*` and `Sensor_*` create non-blocking trigger volumes.
Re-export `AshfallCity.glb` after changes. Solid and collision meshes within
the collider size limit are registered as static triangle meshes; the large
flat ground is a box collider. Visual meshes render without blocking movement,
except walkable names such as `Road`, `Asphalt`, `Pavement`, `Patio`, `Floor`,
`Stair`, and similar terms, which may contribute walkable triangles.
If tagged solid/collision meshes do not provide usable collider bounds, the
runtime falls back to automatic collision bounds for eligible environment
meshes.

Collision categories and their interaction masks live in
`src/game/physics/collisionLayers.ts`. Trigger enter/stay/exit bookkeeping and
duplicate-event filtering are in `src/game/physics/triggerSystem.ts`. The
current NPC contact uses a Rapier sensor. Named
environment triggers currently log enter/exit events; gameplay actions can
register callbacks through the physics trigger API.

The world is still a single static GLB, not a streamed map. `PhysicsWorld`
provides sector registration and disposal so future environment loading can
remove collider sets with their sector, but no active streamer exists to call
that API. There is also no authored building-door system or enterable interior
flow yet; moving/locked building doors need their own collider and interaction
bindings. Vehicle entry, exit, and driving infrastructure remains, but no
vehicle is spawned until an owned vehicle is supplied by the game state.

The ruined town and bus stop are loaded from `public/assets/animations/intro.glb`
and placed on an open section of the city's ground plane. Their meshes use the
same collision processing as the environment. The playable character is loaded
from `public/assets/characters/Dmitri.glb`.
Future vehicle models should provide `Seat_Driver`, `Exit_Driver`, and
`DriverEntry` anchors before being connected to owned-vehicle data.

### Physics test procedure

Run `npm run dev`, start an offline profile, and wait for the environment and
physics initialization to finish. In development, press **F3** to inspect
colliders. Walk against a building wall and along it, cross a road/patio/stair,
walk off a ledge and land, and try **Space** while grounded and while airborne.
Use **E** near the NPC and check that its prompt clears after leaving its
volume. Vehicle entry cannot be tested until an owned vehicle is connected. The current repository
does not have an automated test runner; these in-game checks and the TypeScript
and production-build checks are the available validation.
