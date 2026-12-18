# Umsetzung – Prototype 01

Dieses Dokument beschreibt, wie der aktuelle Prototyp gebaut ist und welche Entscheidungen dahinterstehen. Es beschreibt den Ist-Zustand, nicht den Plan (siehe [PLAN.md](PLAN.md)).

## Überblick

```
Game (Render-Loop)
 ├─ InputManager        Tastatur, Maus, Pointer Lock
 ├─ Player              Physik und Kollision gegen World
 ├─ InteractionSystem   DDA-Raycast, Abbauen, Platzieren, Hotbar
 ├─ World               Blockdaten der geladenen Chunks (get/setBlock)
 ├─ ChunkManager        Streaming, Jobs an WorkerPool, Three.js-Meshes
 │    └─ WorkerPool ──► WorldWorker: TerrainGenerator + GreedyMesher
 └─ HUD                 FPS, Statistik, Hotbar
```

`World` kennt nur Daten, kein Three.js. `ChunkManager` verbindet Daten, Worker und Szene. Spiellogik (`Player`, `InteractionSystem`) hängt nur von `World` ab, nicht von UI oder Renderer.

## Konstanten (`src/core/Config.ts`)

Chunk 16 × 16 × 128, Meeresspiegel Y = 42, Standard-Sichtweite 6 Chunks, Generatorversion 1.

## Blöcke

- `BlockType` (Enum) vergibt die numerischen IDs, `BlockRegistry` definiert Eigenschaften zentral: solid, opaque, liquid, targetable, Härte, Kacheln für oben/unten/seitlich.
- Aus den Definitionen werden flache Lookup-Tabellen (`IS_OPAQUE`, `IS_SOLID`, `FACE_LAYER`) erzeugt, die der Mesher im Worker direkt nutzt. Neue Blocktypen erfordern nur einen Eintrag im Enum, eine Definition und ggf. eine Kachel.
- Es gibt 16 Typen (Luft, Gras, Erde, Stein, Sand, Wasser, Holz, Blätter, Kohle, Eisenerz, Schnee, Kaktus, Bretter, Glas, Grundgestein, Kies). Das Ziel von ca. 30 Typen inklusive Items ist noch offen.
- Texturen entstehen zur Laufzeit prozedural (`TextureAtlas.ts`, 16×16-Kacheln) und werden als `DataArrayTexture` hochgeladen. Ein Texture-Array statt eines Atlas erlaubt, dass sich Texturen auf großen Greedy-Flächen mit `RepeatWrapping` wiederholen, ohne Bluten zwischen Kacheln.

## Weltgenerierung

`TerrainGenerator(seed)` ist **deterministisch**: ein Chunk hängt nur von Seed, `cx` und `cz` ab, nie von Ladereihenfolge oder Zustand (per Test abgesichert).

**Regeln für Änderungen am Generator**
- `GENERATOR_VERSION` (`Config.ts`) bezeichnet das Weltformat. Jede Änderung, die die erzeugten Blöcke verändert (Noise-Konstanten, Schwellen, Biome, Baumregeln, neue Blöcke im Generator), erfordert eine neue Version.
- `tests/world/golden.test.ts` hält Hashes von Beispiel-Chunks pro Version fest und schlägt bei jeder Abweichung fehl. Bei einer gewollten Änderung: Version erhöhen, neuen Golden-Eintrag anlegen, die alte Version bleibt im Test (später mit Migration für Spielstände).
- Im Generator (`TerrainGenerator.ts`, `Noise.ts`, `WorldSeed.ts`) sind `Math.sin/cos/exp/log/pow` und ähnliche Funktionen verboten, weil ihre Ergebnisse zwischen Browser-Engines minimal abweichen können und dieselbe Welt dann verschieden aussähe. Ein Test prüft das.

- **Seed:** beliebiger String → FNV-1a-Hash → Perlin-Permutation (`Noise.ts`).
- **Höhe:** Kontinent-Noise, Hügel- und Detail-Noise; Gebirge über Ridged Noise mit weich eingeblendeter Gewichtung.
- **Biome:** Temperatur, Feuchtigkeit und Gebirgsgewicht bestimmen Grasland, Wald, Gebirge, Wüste oder Sumpf. Höhen werden über Gewichte gemischt (Sumpf flacht ab), die Oberflächenblöcke wechseln dagegen an harten Schwellen.
- **Oberfläche:** Gras/Erde, Sand in Wüste und an Stränden, Stein und Schnee im Gebirge, Wasser bis Meeresspiegel.
- **Höhlen:** zwei kreuzende 3D-Noise-Felder (Tunnel) plus ein niederfrequentes Feld (Kammern). Die obersten Blöcke unter der Oberfläche bleiben unberührt.
- **Erze:** Kohle, Eisen und Kies über 3D-Noise in Höhenbereichen.
- **Vegetation:** Bäume und Kakteen über einen positionsbasierten Hash. Pro Chunk werden die Spalten mit 2 Blöcken Rand betrachtet, damit Blätter von Nachbar-Chunks korrekt hineinragen. So bleiben Bäume über Grenzen konsistent, ohne Chunks nachträglich zu verändern.

Noch nicht umgesetzt: Blumen, Pilze, Kristalle, Lava, Seen unter der Erde, Strukturen/Ruinen.

## Chunk-Streaming (`ChunkManager`)

1. Aus der Spielerposition wird der Chunk berechnet; ändert er sich, wird die Warteschlange neu aufgebaut.
2. Generiert wird in einem Quadrat der Sichtweite + 1 (nächste zuerst), gemesht in der Sichtweite. Der Extra-Ring liefert die Nachbardaten fürs Meshing.
3. Entladen wird ab Sichtweite + 2. Dabei werden Geometrien mit `dispose()` freigegeben. Unveränderte Chunks werden verworfen (sie lassen sich deterministisch neu erzeugen). **Veränderte Chunks** (`Chunk.modified`, gesetzt in `World.setBlock`) behält `World` als Blockdaten (`removeChunk` / `takeSaved`) und stellt sie beim erneuten Laden wieder her, statt neu zu generieren. Diese Map ist später die Quelle für die Persistenz.
4. Pro Frame werden Mesh-Jobs vor Generier-Jobs vergeben. Chunks mit Spieleränderung (`urgent`) haben höchste Priorität.
5. Ein Chunk wird erst gemesht, wenn seine vier Nachbarn Daten haben. Pro Chunk läuft höchstens ein Mesh-Job; wurde er währenddessen geändert, folgt direkt ein neuer.
6. Ergebnisse für inzwischen entladene Chunks werden verworfen.

## Meshing (`GreedyMesher`)

- Eingabe: Blockdaten mit 1 Block Rand in X/Z aus den Nachbar-Chunks (18 × 128 × 18), damit Chunk-Grenzen korrekt sind. In Y gilt unter der Welt „keine Fläche", über der Welt Luft.
- Pro Achse und Schicht wird eine Maske aus Block-ID und Richtung gebildet und rechteckig zusammengefasst. Flächen verdeckter Seiten entstehen nicht.
- Zwei Durchläufe: **opak** und **transparent** (Wasser, Glas), je mit eigener Geometrie. Das transparente Material ist doppelseitig, schreibt keine Tiefe und wird danach gerendert.
- Vertex-Attribute: Position, UV in Blockeinheiten, Texturlayer, Schattierung pro Seite (oben 1.0, Seiten 0.8/0.68, unten 0.55). Ambient Occlusion gibt es noch nicht.
- Der Mesher ist eine reine Funktion, läuft im Worker und ist ohne Browser testbar.

## Worker

`WorkerPool` startet 2–4 Worker (`hardwareConcurrency − 2`), je höchstens 2 Aufträge gleichzeitig. `WorldWorker` bearbeitet zwei Nachrichtentypen, `gen` (Blockdaten) und `mesh` (Geometrie). Ergebnisse gehen als Transferables zurück, ohne Kopie.

## Rendering (`ChunkMaterials`)

Eigenes `ShaderMaterial` (GLSL 3) mit Texture-Array-Sampling, Distanznebel und einem Licht-Uniform für den späteren Tag/Nacht-Zyklus. Pro Chunk höchstens zwei Meshes; Frustum Culling über manuell gesetzte Bounding Sphere und Box. Kein Mesh pro Block.

## Spieler (`Player`)

- Aufrechte AABB (0,6 × 1,8), Augenhöhe 1,62 (geschlichen 1,37). Schleichen liegt auf C, nicht auf Strg: Strg+W schließt den Browser-Tab und Strg+Klick ist auf dem Mac ein Rechtsklick.
- Bewegung achsenweise (X, Z, Y) in Teilschritten von höchstens 0,4 Blöcken, damit hohe Geschwindigkeiten keine Blöcke überspringen. Kollision direkt gegen die Voxel-Daten.
- Schwerkraft, Sprung, Fallgeschwindigkeitslimit, Rennen, Schleichen, Schwimmen (reduzierte Schwerkraft, Widerstand) und ein Flugmodus zum Testen.
- Steht der Spieler über einem nicht geladenen Chunk, pausiert die Physik. Der Spawn erfolgt erst, wenn der Chunk geladen und gemesht ist, auf dem obersten festen Block eines nahen Landpunkts.
- Noch offen: Stufen-/Hangbehandlung, Kantenschutz beim Schleichen, Fallschaden.

## Interaktion

`raycast()` implementiert Voxel-Traversal nach Amanatides & Woo (DDA) und liefert getroffenen Block, Flächennormale und Distanz (Reichweite 6). Daraus ergeben sich Abbauen (0,18 s Wiederholung), Platzieren auf der Nachbarzelle (nicht im eigenen Körper, nur in Luft oder Wasser) und das Aufnehmen mit der mittleren Taste. Grundgestein ist nicht abbaubar. `World.setBlock` markiert den Chunk und bei Randblöcken auch den Nachbarn zum Neu-Meshen; nur diese Chunks werden neu gebaut.

Im Prototyp gibt es kein Inventar: die Hotbar enthält feste Blöcke mit unbegrenztem Vorrat, Abbauen liefert keine Drops.

## Tests (`tests/`, Vitest)

- Generator-Stabilität: Golden-Hashes je `GENERATOR_VERSION`; Verbot engine-abhängiger `Math`-Funktionen im Generator.
- Welt-Speicher: veränderte Chunks überleben das Entladen, unveränderte werden nicht gehalten.
- Terrain: gleicher Seed und Chunk ergeben identische Daten, unabhängig von der Reihenfolge; unterschiedliche Seeds unterscheiden sich; Grundgestein unten, Luft oben; Bäume entstehen.
- Mesher: ein Block ergibt 6 Flächen; Platten werden zusammengefasst; Innenflächen und Chunk-Grenzen werden korrekt behandelt; Wasser landet im transparenten Mesh.
- Raycast: Treffer samt Normale, diagonal/negativ, Reichweite.

Ausgeführt mit `npm test`. Playwright-Browsertests sind geplant, aber noch nicht eingerichtet.

## Überprüft und offen

**Geprüft:** Typecheck, Build, alle Unit-Tests; Rendern im Browser ohne Konsolenfehler; Abbauen/Platzieren per Skript; Chunk-Entladen und Freigabe der Geometrien beim Wegbewegen.

**Nicht geprüft:** Steuerung mit echter Maus und Pointer Lock, reale Framerate und Speicherverlauf über längere Zeit (das Preview-Fenster erreichte nur etwa 10 FPS), Schwächen beim Biome-Übergang und Spawn-Auswahl in verschiedenen Seeds.

**Bekannte Vereinfachungen:** Wasser ist statisch (kein Fließen); Blätter sind opak; keine Persistenz; Weltgrenzen nur nach oben und unten; Meshing neu bei jeder Änderung des ganzen Chunks.
