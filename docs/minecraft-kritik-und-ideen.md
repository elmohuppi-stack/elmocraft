# Minecraft: Kritik und Ideen

Ausgangstext, unverändert übernommen (Englisch).

Yes — there's a real distinction between "I want more goals" (a preference) and "the game is structurally broken in ways that hurt *any* player." Several critiques fall squarely in the latter category:

**Onboarding is genuinely broken**
The advancement system is *reactive* (notifies you after you do something, never tells you what to do next), *incomplete* (jumps from iron to diamonds, completely skips redstone, lapis, and most mid-game ores), and *misleading* (implies a single "correct" path). A new player with no wiki access is essentially unguided. This isn't a preference issue — it's a failure to communicate the game's own systems.

**Progression is skippable, which defeats its own purpose**
A player can go from wood to full iron gear in under an hour, making wooden swords, stone shovels, and leather armor functionally irrelevant. Copper was added to fill a gap and is still trivially skipped. If the game *pretends* to have progression but the player can bypass every stage, the progression system is not working — it's decoration.

**Content is structure-gated, not exploration-gated**
Blaze rods require finding a Nether Fortress. Ender pearls require a stronghold. Armor trims require a specific structure. This means a player who explores 10,000 blocks of overworld terrain gets *nothing* from it — the meaningful content is in 5–6 structure types. That's a design choice, but it creates a real problem: the "infinite world" promise is hollow if 90% of the world is mechanically identical and the interesting stuff is in fixed locations.

**Accretion without integration**
Mojang's update philosophy is to add new mechanics on top without reworking old ones. Elytras made ice highways, horses, and minecarts mostly obsolete. New ores don't integrate with old crafting chains. The "tech tree" is described by players as a compost pile — old neglected mechanics at the bottom, new disconnected ones on top. This is a genuine structural problem, not a preference.

**Building has zero mechanical stakes**
Unlike Dwarf Fortress, Factorio, or even Terraria, there is no engineering challenge. A dirt box and a 500-block castle are functionally identical — no physics, no structural integrity, no resource cost difference beyond time. The building system doesn't *test* anything. This is a design *choice*, but it's a missed opportunity that makes the "sandbox" feel less like a system to master and more like a drawing program.

**Where it becomes preference, not error:**
- "I want a boss every 2 hours"
- "I want combat to be the main loop"
- "I want a skill tree"

These are valid *wants* for a different game. The errors above are things that are wrong even for a player who loves the sandbox: you can't have a progression system that's skippable, a tutorial that doesn't teach the core systems, or a tech tree where every update obsoletes the last one — and call any of those "working as intended."

Since you're starting from zero, the voxel format opens up several systems that would be *architecturally impossible* or prohibitively expensive to retrofit into Minecraft's existing codebase:

## Technical possibilities

**Structural physics / stress simulation**
The core idea: each voxel tracks connections to neighbors (a constraint graph). When a block is removed, you check whether the remaining cluster is still "anchored" to the ground. If not, it becomes a physics body. You can also do a simplified stress calculation per layer — if the weight above exceeds the strength of a layer, it fails and fragments. This is what Teardown does (and what their dev Dennis Gustafsson has discussed publicly). It turns building into a real engineering challenge rather than a drawing program.

**Real fluid simulation**
Minecraft's water is a cellular automaton with a few hard-coded rules. You can instead run a proper Eulerian fluid solver on the voxel grid (pressure projection, advection, viscosity). This gives you: fluids that pool at arbitrary angles, interact with terrain shape, create pressure differentials, flow through pipes you build, and can even be heated into steam. The Springer paper on integrating real-time fluid sim with voxel engines (2016) demonstrates this is feasible at game frame rates.

**Non-cubic geometry via marching cubes / dual contouring**
Instead of rendering each voxel as a cuboid face, you store a *density field* (scalar per voxel) and extract a smooth mesh with marching cubes or dual contouring. This gives you:
- Smooth organic shapes (caves, rivers, terrain) without the "staircase" look
- Sub-voxel precision (a block can be 40% filled, and the mesh reflects that)
- LOD transitions (Transvoxel) for distant terrain
- The same voxel data still works for collision and physics — the mesh is just the visual layer

**Graph-driven procedural generation**
Instead of a fixed pipeline (heightmap → biomes → trees → ores), you build a *node graph* where each node is an operation (noise, erosion, carve, fill, L-system, cellular automata) and the user (or your AI) composes them. This is what Voxel Tools (Godot) and Meta Graphs do. It means terrain generation becomes a *designable system* rather than a fixed algorithm — you can have biomes that emerge from combining parameters rather than being hand-authored.

**Deterministic multiplayer destruction sync**
Teardown's approach: don't send voxel state over the network. Instead, send *destruction commands* (e.g., "apply force F at position P") and let every client simulate the same result deterministically. This scales to hundreds of simultaneous explosions without bandwidth issues. If you want multiplayer, this is the architecture to design in from day one.

## Game-design possibilities (unlocked by the above)

| System | What it enables | Why Minecraft can't add it |
|---|---|---|
| Structural integrity | Buildings that collapse, bridges that need support, tension/compression | Would require reworking the entire block storage format |
| Material properties | Wood bends, stone doesn't; tools crafted from real material behavior | The crafting system is a lookup table, not a physics model |
| Fluid pressure | Water wheels, hydraulic lifts, steam engines, flood-based puzzles | CA water has no pressure concept |
| Erosion over time | Rivers carve valleys, wind shapes dunes, caves grow | World gen is static after creation |
| Sub-voxel placement | Objects that don't snap to the grid; a sword can lean at 30° | The entire interaction model is grid-aligned |
| Emergent crafting | You carve a bow from a specific wood type; its strength depends on the grain | Crafting recipes are flat and context-free |

## What I'd actually prioritize

If you're solo or small-team, the highest-leverage additions in order:

1. **Constraint-graph structural physics** — it's the single biggest differentiator from Minecraft and the most "obviously cool" to players. Even a simplified version (blocks fall if unsupported) is a massive gameplay shift.
2. **Real fluid sim** — even a basic one (pressure + flow, not full Navier-Stokes) unlocks an entire category of emergent gameplay.
3. **Marching cubes rendering** — makes the world *look* fundamentally different from Minecraft and removes the "it's just Minecraft but with X" comparison.
4. **3D noise + erosion world gen** — gives you overhangs, realistic cave systems, and river valleys that actually carve the terrain rather than being painted on.

The key principle: in Minecraft, the voxel is a *storage and interaction* format. In your game, it can be a *simulation* format — the world is a physical system, not a data grid that happens to have a render layer on top.
