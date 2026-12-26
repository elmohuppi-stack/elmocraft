# Umsetzung – Prototype 01

Dieses Dokument beschreibt, wie der aktuelle Prototyp gebaut ist und welche Entscheidungen dahinterstehen. Es beschreibt den Ist-Zustand, nicht den Plan (siehe [PLAN.md](PLAN.md)).

## Überblick

```
Game (Render-Loop)
 ├─ InputManager        Tastatur, Maus, Pointer Lock
 ├─ Player              Physik und Kollision gegen World
 ├─ InteractionSystem   DDA-Raycast, Abbauen mit Fortschritt, Platzieren, Hotbar
 │    └─ Mining         Abbauzeit und Drops (reine Funktionen)
 ├─ Inventory           ItemContainer (36 Plätze), Stapel, Klick-Logik
 ├─ ScreenController    Bildschirme: Inventar, Werkbank, Ofen, Truhe (DOM)
 ├─ World               Blockdaten und Block-Entities der geladenen Chunks
 │    └─ BlockEntities  Truhe und Ofen (Schmelzlogik, Tick)
 ├─ ChunkManager        Streaming, Jobs an WorkerPool, Three.js-Meshes
 │    └─ WorkerPool ──► WorldWorker: TerrainGenerator + GreedyMesher
 └─ HUD                 FPS, Statistik, Hotbar, Abbaubalken, Meldungen
```

Items, Rezepte und Blockdaten liegen in `src/items`, `src/crafting` und `src/blocks`. Die Spiellogik (`Mining`, `Recipes`, `BlockEntities`) ist ohne DOM testbar.

`World` kennt nur Daten, kein Three.js. `ChunkManager` verbindet Daten, Worker und Szene. Spiellogik (`Player`, `InteractionSystem`) hängt nur von `World` ab, nicht von UI oder Renderer.

## Konstanten (`src/core/Config.ts`)

Chunk 16 × 16 × 256, Meeresspiegel Y = 42, Standard-Sichtweite 6 Chunks, Generatorversion 6.

## Blöcke

- `BlockType` (Enum) vergibt die numerischen IDs, `BlockRegistry` definiert Eigenschaften zentral: solid, opaque, liquid, targetable, Härte, Kacheln für oben/unten/seitlich.
- Aus den Definitionen werden flache Lookup-Tabellen (`IS_OPAQUE`, `IS_SOLID`, `FACE_LAYER`) erzeugt, die der Mesher im Worker direkt nutzt. Neue Blocktypen erfordern nur einen Eintrag im Enum, eine Definition und ggf. eine Kachel.
- Es gibt 20 Typen (Luft, Gras, Erde, Stein, Sand, Wasser, Holz, Blätter, Kohleerz, Eisenerz, Schnee, Kaktus, Bretter, Glas, Grundgestein, Kies, Werkbank, Ofen, Truhe, Fackel). Neue Typen werden nur hinten angehängt, damit IDs für Spielstände stabil bleiben.
- Jeder Block hat optional eine passende Werkzeugart (`tool`), eine Mindeststufe für den Drop (`minTier`) und eine Drop-Liste (`drops`, Item-Schlüssel). Ohne Angabe fällt der Block selbst, wenn er platzierbar ist.
- Texturen entstehen zur Laufzeit prozedural (`TextureAtlas.ts`, 16×16-Kacheln) und werden als `DataArrayTexture` hochgeladen. Ein Texture-Array statt eines Atlas erlaubt, dass sich Texturen auf großen Greedy-Flächen mit `RepeatWrapping` wiederholen, ohne Bluten zwischen Kacheln.

## Weltgenerierung

`TerrainGenerator(seed)` ist **deterministisch**: ein Chunk hängt nur von Seed, `cx` und `cz` ab, nie von Ladereihenfolge oder Zustand (per Test abgesichert).

**Regeln für Änderungen am Generator**
- `GENERATOR_VERSION` (`Config.ts`) bezeichnet das Weltformat. Jede Änderung, die die erzeugten Blöcke verändert (Noise-Konstanten, Schwellen, Biome, Baumregeln, neue Blöcke im Generator), erfordert eine neue Version.
- `tests/world/golden.test.ts` hält Hashes von Beispiel-Chunks pro Version fest und schlägt bei jeder Abweichung fehl. Bei einer gewollten Änderung: Version erhöhen, neuen Golden-Eintrag anlegen, die alte Version bleibt im Test (später mit Migration für Spielstände).
- Im Generator (`TerrainGenerator.ts`, `Noise.ts`, `WorldSeed.ts`, `Relief.ts`, `GeneratorVersions.ts`) sind `Math.sin/cos/exp/log/pow/hypot` und ähnliche Funktionen verboten (Wurzel `Math.sqrt` ist erlaubt, sie ist exakt gerundet). Eingefrorene Fassungen unter `legacy/` sind ausgenommen, weil ihre Ergebnisse zwischen Browser-Engines minimal abweichen können und dieselbe Welt dann verschieden aussähe. Ein Test prüft das.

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
3. Entladen wird ab Sichtweite + 2. Dabei werden Geometrien mit `dispose()` freigegeben. Unveränderte Chunks werden verworfen (sie lassen sich deterministisch neu erzeugen). **Veränderte Chunks** (`Chunk.modified`, gesetzt in `World.setBlock`) behält `World` als Blockdaten (`removeChunk` / `takeSaved`) und stellt sie beim erneuten Laden wieder her, statt neu zu generieren. Diese Map ist die Quelle für die Persistenz (siehe Abschnitt Speicherung).
4. Pro Frame werden Mesh-Jobs vor Generier-Jobs vergeben. Chunks mit Spieleränderung (`urgent`) haben höchste Priorität.
5. Ein Chunk wird erst gemesht, wenn seine vier Nachbarn Daten **und Licht** haben (siehe Licht). Pro Chunk läuft höchstens ein Mesh-Job; wurde er währenddessen geändert, folgt direkt ein neuer.
6. Ergebnisse für inzwischen entladene Chunks werden verworfen.

## Meshing (`GreedyMesher`)

- Eingabe: Blockdaten mit 1 Block Rand in X/Z aus den Nachbar-Chunks (18 × 256 × 18), damit Chunk-Grenzen korrekt sind. In Y gilt unter der Welt „keine Fläche", über der Welt Luft.
- Pro Achse und Schicht wird eine Maske aus Block-ID und Richtung gebildet und rechteckig zusammengefasst. Flächen verdeckter Seiten entstehen nicht.
- Zwei Durchläufe: **opak** und **transparent** (Wasser, Glas), je mit eigener Geometrie. Das transparente Material ist doppelseitig, schreibt keine Tiefe und wird danach gerendert.
- Vertex-Attribute: Position, UV in Blockeinheiten, Texturlayer, Schattierung pro Seite (oben 1.0, Seiten 0.8/0.68, unten 0.55) und das Licht der angrenzenden Zelle. Ambient Occlusion gibt es noch nicht.
- Flächen werden nur zusammengefasst, wenn Block **und** Licht gleich sind. Dadurch entstehen bei unterschiedlichem Licht mehr Quads (zu messen).
- Fackeln (`cross`) erzeugen keine Würfelflächen, sondern zwei gekreuzte Flächen im transparenten Durchlauf (doppelseitig, Alpha-Test).
- Der Mesher ist eine reine Funktion, läuft im Worker und ist ohne Browser testbar.

Bekannt: An Chunk-Grenzen erzeugt `meshChunk` die Fläche eines Nachbarblocks mit, die der Nachbar selbst auch erzeugt. Diese Flächen liegen also doppelt (gefunden am 25.12. bei der R5-Messung, noch nicht behoben).

## Worker

`WorkerPool` startet 2–4 Worker (`hardwareConcurrency − 2`), je höchstens 2 Aufträge gleichzeitig. `WorldWorker` bearbeitet zwei Nachrichtentypen, `gen` (Blockdaten) und `mesh` (Geometrie). Ergebnisse gehen als Transferables zurück, ohne Kopie.

## Rendering (`ChunkMaterials`)

Eigenes `ShaderMaterial` (GLSL 3) mit Texture-Array-Sampling, Distanznebel und Voxel-Licht pro Vertex. `uDaylight` skaliert das Himmelslicht und ist der Ansatzpunkt für den Tag/Nacht-Zyklus. Pro Chunk höchstens zwei Meshes; Frustum Culling über manuell gesetzte Bounding Sphere und Box. Kein Mesh pro Block.

## Spieler (`Player`)

- Aufrechte AABB (0,6 × 1,8), Augenhöhe 1,62 (geschlichen 1,37). Schleichen liegt auf C, nicht auf Strg: Strg+W schließt den Browser-Tab und Strg+Klick ist auf dem Mac ein Rechtsklick.
- Bewegung achsenweise (X, Z, Y) in Teilschritten von höchstens 0,4 Blöcken, damit hohe Geschwindigkeiten keine Blöcke überspringen. Kollision direkt gegen die Voxel-Daten.
- Schwerkraft, Sprung, Fallgeschwindigkeitslimit, Rennen, Schleichen, Schwimmen (reduzierte Schwerkraft, Widerstand) und ein Flugmodus zum Testen.
- Steht der Spieler über einem nicht geladenen Chunk, pausiert die Physik. Der Spawn erfolgt erst, wenn der Chunk geladen und gemesht ist, auf dem obersten festen Block eines nahen Landpunkts. Die Suche (`Game.findSpawnSpot`, Radius 24) nimmt zuerst eine freie Stelle: auf dem Untergrund kein Laub und kein Holz, und im Umkreis von zwei Blöcken kein fester Block auf Körperhöhe (sonst steht man zwischen Stämmen). Gibt es keine solche Stelle, nimmt sie irgendeinen begehbaren Untergrund. Die Suche wartet, bis alle Felder im Radius geladen sind.
- Noch offen: Stufen-/Hangbehandlung, Kantenschutz beim Schleichen, Fallschaden.

## Interaktion

`raycast()` implementiert Voxel-Traversal nach Amanatides & Woo (DDA) und liefert getroffenen Block, Flächennormale und Distanz (Reichweite 6). Daraus ergeben sich Abbauen mit Fortschritt (linke Taste halten), Platzieren auf der Nachbarzelle (nicht im eigenen Körper, nur in Luft oder Wasser, aus dem Inventar) und das Aufnehmen mit der mittleren Taste (holt einen Block aus dem Inventar in die Hotbar). Rechtsklick auf Werkbank, Ofen oder Truhe öffnet deren Bildschirm. Grundgestein ist nicht abbaubar. `World.setBlock` markiert den Chunk und bei Randblöcken auch den Nachbarn zum Neu-Meshen; nur diese Chunks werden neu gebaut.

## Items und Inventar

- `src/items/Items.ts`: Item-Registry mit String-Schlüsseln (`voxel:iron_pickaxe`). Jeder platzierbare Block ist automatisch ein Item mit gleichem Schlüssel. Dazu kommen Stock, Kohle, Eisenbarren und 9 Werkzeuge (Spitzhacke, Axt, Schaufel in drei Stufen). Werkzeuge tragen Stufe, Geschwindigkeit und Haltbarkeit.
- `ItemContainer` ist die gemeinsame Basis für Inventar (36 Plätze: 0–8 Hotbar, 9–35 Hauptinventar), Truhe (27), Ofen (3) und Crafting-Raster. Stapelgrenzen kommen aus der Definition (64 für Blöcke und Material, 1 für Werkzeuge).
- `add` gibt den nicht passenden Rest zurück. `canAddAll` prüft vorab ohne Änderung. Abbau und Truhen-Inhalt werden nur ausgeführt, wenn alles ins Inventar passt, sonst bleibt der Block stehen („Inventar voll“).
- `clickSlot` implementiert die Mausbedienung: Links aufnehmen, ablegen, stapeln oder tauschen; rechts halbieren bzw. eins ablegen. Ein `accept`-Filter verhindert falsche Ablage (z. B. Holz im Ofen-Eingang).

## Abbau (`gameplay/Mining.ts`)

- Der Fortschritt läuft im festen Takt (`InteractionSystem.tick`, 20 je Sekunde). Das Bild bestimmt nur das Ziel; ein Klick zwischen zwei Ticks zählt noch. Schlagen und Platzieren laufen weiter je Bild.
- Zufall: eine eigene Folge je System (`animals`, `hostiles`, `mining`, `loot` in `core/Random.ts`), jede wird mitgespeichert. Alte Stände leiten die Folgen aus der früheren gemeinsamen ab. Tier-Spawns hängen weiter davon ab, welche Chunks geladen sind, verschieben aber nur noch die Folge der Tiere.

- Abbauzeit = Härte ÷ Werkzeuggeschwindigkeit (Hand 1, Holz 2, Stein 4, Eisen 6). Nur die passende Werkzeugart beschleunigt.
- Drops hängen an der Mindeststufe: Kohleerz braucht Holzspitzhacke, Eisenerz und Ofen brauchen Steinspitzhacke. Ohne passendes Werkzeug fällt nichts.
- Jeder Abbau mit Werkzeug kostet eine Haltbarkeit, bei 0 verschwindet das Werkzeug.

## Rezepte (`crafting/Recipes.ts`)

- Rezepte sind Daten: geformte Muster mit Zeichen und formlose Zutatenlisten. Das Muster wird auf seine Bounding-Box zugeschnitten, deshalb funktioniert ein Rezept an jeder Stelle des Rasters.
- Zwei Stationen: `hand` (2×2 im Inventar) und `workbench` (3×3). Ein 2×2-Rezept funktioniert auch an der Werkbank, umgekehrt nicht.
- Schmelzrezepte: Eisenerz → Eisenbarren (10 s), Sand → Glas (8 s). Brennstoff: Kohle (80 s), Bretter und Holz (15 s), Stock (5 s).

## Block-Entities (`world/BlockEntities.ts`)

- Truhe und Ofen liegen als `BlockEntity` pro Zellenindex im Chunk. Sie werden zusammen mit dem Chunk gespeichert, wenn der Chunk verändert ist, und beim Laden wiederhergestellt.
- Ein Block-Wechsel entfernt die Entity an dieser Stelle. Beim Abbau wandert der Inhalt ins Inventar.
- Der Ofen tickt nur in geladenen Chunks. Brennstoff wird nur nachgelegt, wenn etwas zu schmelzen ist und die Ausgabe Platz hat.

## Bildschirme (`ui/ScreenController.ts`)

- E öffnet das Inventar, Rechtsklick auf Werkbank, Ofen oder Truhe öffnet deren Bildschirm. Dabei wird die Maus freigegeben. E oder Esc schließt, nicht gelegte Items gehen zurück ins Inventar.
- Bewegung und Abbau stehen still, solange ein Bildschirm offen ist. Das Overlay bleibt dann ausgeblendet.
- Die Slots (`ui/SlotView.ts`) aktualisieren nur geänderte Teile, damit der Render-Loop nicht jede Frame den DOM neu baut. Items ohne Block-Kachel zeigen eine farbige Kurzbeschriftung.

## Licht (`world/Lighting.ts`, Stufe 1)

- Pro Block zwei Werte 0–15: Himmelslicht und Blocklicht, gepackt in ein Byte (oberes Nibble Himmel, unteres Nibble Block). Ein Chunk hat 32 KiB Licht.
- `computeLight(blocks, Nachbarlicht)` ist eine reine Funktion. Himmelslicht: je Säule von oben, Luft lässt 15 durch, andere Transparente (Wasser, Glas, Fackel) schwächen um eine Stufe. Opake Blöcke blockieren. Blocklicht kommt von Quellen (`light` in der Block-Definition, Fackel 14). Danach Breitensuche: jeder Schritt minus eins.
- Licht wird **nicht gespeichert**, sondern nach dem Laden aus den Blockdaten berechnet. Geänderte Chunks bekommen ihre Blöcke zurück und berechnen das Licht neu.
- Die Ränder: Licht, das von einem Nachbarn über die Grenze kommt, wird als Startwert übernommen. Ändert sich die Lichtkante eines Chunks (`edgeChanged`), werden seine Nachbarn ebenfalls neu berechnet. Die Schleife endet, weil Licht bei jedem Schritt schwächer wird.
- `ChunkManager` berechnet pro Frame höchstens 3 Chunks (`LIGHT_PER_FRAME`), nähere zuerst. Gemesht wird erst, wenn der Chunk und seine Nachbarn gültiges Licht haben. Der Mesh-Job bekommt das Licht des gepolsterten Rands mit, wie die Blöcke.
- Änderungen: `World.setBlock` markiert den eigenen Chunk zur Neuberechnung. Die volle Neuberechnung eines Chunks ist günstiger und einfacher als ein Entfernen von Licht über Ketten; bei Stufe 2 wird das ggf. inkrementell.

## Hintergrundmusik (`audio/AmbientMusic.ts`)

- Keine Audiodateien: die Musik entsteht per Web Audio. Ein Akkordteppich (Cmaj7, Am7, Fmaj7, G6, alle 9 s weiter) aus je zwei leicht verstimmten Oszillatoren, dazu gelegentliche Einzeltöne aus der C-Dur-Pentatonik. Hall über einen Faltungsbus.
- Schalter: **M** im Spiel, Schaltfläche im Startmenü. Die Wahl bleibt in `localStorage` (Schlüssel `voxel-worlds:music`), Standard ist an.
- Browser erlauben Ton erst nach einer Eingabe. `unlock()` wird bei jedem Klick oder Tastendruck aufgerufen und startet die Musik nur, wenn sie an ist und noch nicht läuft.
- Ausschalten blendet aus und hält den Audiokontext nach 2,5 s an, damit er keine Rechenzeit verbraucht.

## Überleben (`gameplay/Survival.ts`)

- Gesundheit und Hunger, je 20 Punkte. Hunger sinkt im Stehen langsam (ca. 1 Punkt je 90 s), beim Gehen und Rennen schneller.
- Ab Hunger 18 heilt der Spieler langsam, bei Hunger 0 verliert er Gesundheit.
- Fallschaden: ab 4 Blöcken Fallhöhe ein Herz je Block darüber (`Game.trackFall`), kein Schaden im Wasser oder beim Fliegen.
- Nach dem Tod Neustart am Spawnpunkt mit vollen Werten. Das Inventar bleibt erhalten.
- Essen per Rechtsklick mit Nahrung in der Hand: Apfel 4, rohes Fleisch 2, gebratenes Fleisch 8. Äpfel fallen selten beim Abbau von Blättern (5 %). Rohes Fleisch brät man im Ofen.

## Tag und Nacht (`world/DayCycle.ts`)

- Ein Tag dauert 600 s. `time` läuft von 0 (Mitternacht) bis 1, 0,25 ist Sonnenaufgang, 0,5 Mittag.
- Himmelsfarbe, Nebel, Umgebungs- und Sonnenlicht folgen der Tageszeit. Nachts bleibt ein schwaches Mondlicht (`uDaylight` = 0,18), damit die Welt erkennbar bleibt.

## Körper und Tiere (`engine/VoxelBody.ts`, `entities/Animals.ts`)

- `VoxelBody` ist die gemeinsame AABB-Physik mit Kollision gegen die Voxel-Daten, aus `Player` herausgelöst. Der Spieler ergänzt Eingabe, Wasser und Fliegen, Tiere ergänzen Zustände.
- Tiere: Schwein und Schaf, Quader als Modell. Zustände stehen, wandern und fliehen. Sie springen über Stufen und drehen bei Hindernissen um.
- Spawn: höchstens zehn gleichzeitig, im Umkreis von 14 bis 70 % der Sichtweite, nur auf Gras mit freiem Raum darüber. Tiere, die mehr als 72 Blöcke entfernt sind, verschwinden.
- Treffer: linke Maustaste auf ein Tier (5 Lebenspunkte, 1 je Schlag, 0,5 s Pause). Ein Tier, das näher ist als der Block, hat Vorrang vor dem Abbau. Beim Tod fallen 1 bis 3 Stück rohes Fleisch.
- Tiere werden nicht gespeichert (siehe [DECISIONS.md](DECISIONS.md), L5).

## Soundeffekte (`audio/SoundFx.ts`)

- Synthetisch über Web Audio: Abbau, Platzieren, Essen, Treffer, Schaden, Tod eines Tieres. Ohne Web Audio bleibt das Spiel stumm, läuft aber weiter.
- Musik und Effekte nutzen einen gemeinsamen Audiokontext (`audio/audioContext.ts`).

## Würfelwelt (`cubes/`, der normale Weg)

Seit dem 26.12. ist sie die Welt des Spiels; die Säulenwelt läuft noch mit `?alt=1` oder einem alten Link mit `?world=…`. Es ist **dasselbe Spiel** auf einem anderen Untergrund. `core/Backend.ts` nennt, was darunter liegt: eine Welt (`World`), wie sie geladen und gezeichnet wird, und wie sie gespeichert wird. `core/ColumnBackend.ts` ist die bisherige Säulenwelt, `cubes/backend.ts` die Würfelwelt. Abbauen, Inventar, Handwerk, Ofen, Truhe, Statik, Tiere, Gegner, Tag und Nacht sind damit derselbe Code.

- `CubeWorld.ts` erweitert `World`: Würfel 32³ im Umkreis, ohne Höhengrenze und ohne Umbruch der Koordinaten (`Unbounded` in `world/Torus.ts`). Jenseits eines Randes liegt der gespiegelte Würfel des Grundrechtecks; Änderungen, Truhen und Öfen stehen nur dort. Ein Ofen läuft, sobald irgendein Abbild seines Würfels geladen ist, und dann genau einmal.
- Licht und Flächen rechnet `kern/src/view.rs` im Worker. Für die Regeln der Gegner gibt es nur eine Näherung (`lightAt`: Dach über der Stelle, Fackeln in der Nähe ohne Wände).
- Speicher (K28): Beim Start sind nur die Schlüssel der veränderten Würfel bekannt. Im Arbeitsspeicher liegen die im Umkreis von 3584 Blöcken (Fernsicht plus Rand), ab 4096 Blöcken verlassen sie ihn wieder. Ein gespeicherter, noch nicht gelesener Würfel gilt als unbekannt und kann nicht überschrieben werden.
- Speichern (`store.ts`, `save.ts`): eigene IndexedDB `voxel-cubes`, je Welt die Metadaten wie beim Spiel und die veränderten Würfel im Format 2, in einer Transaktion, kurz nach jeder Änderung. In den Metadaten stehen auch die Zeit der letzten Änderung je Region (512 × 512 Blöcke) und ein noch leeres Protokoll für Anomalien (E4). Ohne IndexedDB liegt alles nur im Speicher, das Spiel sagt das. Export und Import als Datei: `archive.ts`.
- Welt-ID: Seed, Form und Größe; Welten aus dem Menü bekommen zusätzlich eine eigene Kennung (D7). Ein Link ohne Größe meint die Welt in der Standardgröße 65 536 (E15), oder die unter der früheren Standardgröße 2²² gespeicherte, falls es sie gibt.
- **Geländeversion:** Gespeichert sind ganze Würfel; sie passen nur in das Gelände, mit dem sie entstanden sind. Die Version (`VERSION` in `kern/src/terrain.rs`, `CUBE_GENERATOR` in `cubes/save.ts`) steht im Spielstand. Weicht sie ab, wird die Welt weder gespielt noch überschrieben. `kern/golden.txt` hält Prüfsummen von zwölf Würfeln in allen drei Formen fest, nativ und als WebAssembly geprüft. Was mit alten Welten beim nächsten Gelände geschieht, ist noch offen (E14).
- `kern/src/terrain.rs` (Rust): Kontinente, Gebirge mit Überhängen, Meer (Höhe 64), Höhlen und Gänge ohne untere Grenze, schwebende Inseln um 336, Bäume, Erze. Keine Flüsse und noch nicht das Klima der Karte. Die Landschaftsebene wird je Würfelsäule zwischengespeichert, das räumliche Rauschen alle 8 (waagrecht) und 4 (senkrecht) Blöcke berechnet und dazwischen gemittelt. Gemessen am 26.12.: im Mittel 2,5 ms je Würfel.
- `kern/src/world.rs` und `form.ts`: Form (Torus, Kleinsche Flasche, projektive Ebene) und Größe (Vielfaches von 4096, Standard 2²²). Gitterpunkte des Rauschens, die dieselbe Stelle sind, bekommen denselben, mitgespiegelten Gradienten. Würfel jenseits eines Randes sind gespiegelte Würfel des Grundrechtecks, Änderungen gelten für alle Abbilder. Die Spielerposition wird nie umgebrochen. Wahl oben rechts oder per `?form=klein&size=8192`. Die Regeln des Torus in „Weltgenerierung“ und das heutige Spiel sind davon unberührt.
- Treppen, Türen und Lagerfeuer meldet der Kern nur als Stelle mit Zustand und Licht; die Flächen baut `boxMesh` aus denselben Teilkästen wie im Säulen-Spiel. In gespiegelten Würfeln drehen sich Treppen mit, offene Türen nicht.
- Fernsicht in 3D (`farView.ts`, `kern/src/terrain/lod.rs`): ein Baum aus groben Würfeln mit 16³ Zellen zu 2 bis 32 Blöcken, nahe fein, ferne grob, bis 2560 Blöcke. Gezeigt werden Gelände mit Überhängen, schwebende Inseln, Wasser, Bäume bis 4er-Zellen und Verändertes (verkleinert, fest ab einem Viertel). Grob wird nie gezeigt, wo die vollen Würfel zu sehen sind, deshalb scheint nichts durch Gegrabenes; beim Stufenwechsel bleibt der alte Stand, bis der neue da ist. Zwei eigene Worker, unter Tage (y ≤ 24) aus. Messung am 26.12. auf dem Messrechner (1280 × 800, Sichtweite 6): aufgebaut nach rund 6 s, 60 Bilder/s.
- Versuch Detail je Grad (Taste B oder `?fein=0…3`, ROADMAP Schritt 3): Ein Würfel der Ferne wird geteilt, solange er näher ist als `ratio` mal seine Zellgröße. Stufe 0 ist der bisherige Stand (bis 2,9° je Zelle), dann 2°, 1° und ½°. Die Obergrenze von 32 Blöcken je Zelle besteht noch. Gemessen am 26.12., Sichtweite 6, 60 Hz, je ein ungestörter Lauf:

  | Feinheit | Aufbau s | Dreiecke | Fliegen p95 / Max ms · Rechenzeit |
  | --- | --- | --- | --- |
  | bisher | 8 | 141 000 | 16,7 / 33 · 8,7 |
  | 2° | 9 | 162 000 | 16,7 / 33 · 9,1 |
  | 1° | 16 | 250 000 | 16,8 / 33 · 11,7 |
  | ½° | 61 | 565 000 | 33,3 / 67 · 18,3 |
- Überblenden (`cubes/fade.ts`): Wechselt ein Stück der Ferne die Stufe, oder kommen und gehen volle Würfel, werden alt und neu 0,5 s lang beide gezeichnet, jedes in einem Teil der Bildpunkte, die sich genau ergänzen. Änderungen am selben Würfel sind sofort da. Altes geht erst, wenn sein Ersatz ganz berechnet ist: Grobe Stücke und entladene volle Würfel halten so lange den Platz (`e2e/wuerfel-ferne.e2e.ts`). Gemessen am 26.12. (Sichtweite 6, 60 Hz, Fliegen): Rechenzeit je Bild rund 0,5 ms höher, Bildzeit unverändert.
- Versuch hohe Berge (`?berge=1`, `?weit=` Sichtweite in km, Standard 32, höchstens 64): Berge bis etwa 3500 m (über 500 m rund 8–12 % der Fläche, über 1000 m 2–6 %), Zellen bis 512 Blöcke, ab 32er-Zellen immer Polygone. Die Fernsicht rechnet nur Würfel, in deren Höhenband Gelände liegen kann; die Tiefe steht im Logarithmus. Die Welt liegt nur im Arbeitsspeicher und wird nicht gespeichert. Aufbau 7 s für 32 km, 8 s für 64 km (26.12., 355 000–430 000 Dreiecke). Offen: Bauten in weiter Ferne (ab 64er-Zellen) und schwebende Inseln ab 64er-Zellen fehlen, Höhen und Schneegrenze sind grob abgestimmt.
- Versuch drei Formen (Taste V oder `?form=0…2`): nur Klötze (Standard), Klötze und ab 4er-Zellen freie Polygone, nur freie Polygone. Nah bleiben in allen Formen die vollen Würfel (A2). Die Polygone (`kern/src/terrain/surface.rs`, Surface Nets über die Zellmitten) folgen der wahren Geländehöhe samt Überhängen und Inseln; Baumkronen werden in den feinen Stufen zu Buckeln, gröber nur zur Farbe des Bodens. Feinheit mit Taste B oder `?fein=0…2`: 2° (Standard), 1°, ½°. Gemessen am 26.12. (Sichtweite 6, 60 Hz, je ein ungestörter Lauf):

  | Form, Feinheit | Aufbau s | Dreiecke | Fliegen p95 / Max ms · Rechenzeit |
  | --- | --- | --- | --- |
  | Klötze, 2° | 8 | 162 000 | 16,7 / 17 · 6,9 |
  | Klötze, 1° | 15 | 254 000 | 16,7 / 17 · 8,2 |
  | Klötze, ½° | 67 | 571 000 | 33,3 / 50 · 17,3 |
  | gemischt, 2° | 8 | 275 000 | 33,3 / 50 · 8,7 |
  | gemischt, 1° | 24 | 496 000 | 16,8 / 17 · 8,5 |
  | gemischt, ½° | 72 | 1 100 000 | 33,4 / 67 · 19,5 |
  | Polygone, 2° | 8 | 282 000 | 33,3 / 67 · 9,8 |
  | Polygone, 1° | 23 | 553 000 | 16,8 / 33 · 8,5 |
  | Polygone, ½° | 77 | 1 503 000 | 49,9 / 67 · 20,6 |
- **Grenzen:** Höhlen fehlen in der Ferne, ebenso Bauteile, die weniger als ein Viertel einer Zelle füllen. An der Grenze zum vollen Bereich ist im Wasser ein hellerer Rand zu sehen.

## Speicherung (`persistence/`)

- **Ablage:** IndexedDB, Datenbank `voxel-worlds-2`. Die Chunks liegen in **Würfeln zu 32³** (Ablage `cubes`, Kodierung im Rust-Kern, Block-Palette mit Schlüsseln wie `voxel:stone`). Das Spiel arbeitet noch mit Säulen von 16 × 16 × 256; `src/persistence/cubeStorage.ts` rechnet um, ein Würfel enthält vier Säulenstücke. `columns` merkt sich die gespeicherten Säulen, `regions` den Zeitstempel je 512 × 512 Blöcke, `anomalies` ist reserviert (E4). Alles wird in einer Transaktion geschrieben. Die frühere Datenbank `voxel-worlds` wird nicht gelesen und nicht gelöscht (R4). Ohne IndexedDB oder Kern läuft das Spiel mit einer reinen Speicher-Ablage weiter und meldet das. Gemessen am 25.12. in Node: eine Säule speichern etwa 9 ms, laden 3 ms; vier Säulen belegen rund 14 KB statt 512 KB.
- **Welt-Kennung:** der Seed. Eine Welt je Seed.
- **Format:** Blöcke werden über eine Palette mit Schlüsseln gespeichert (`voxel:stone`), nicht über die Enum-Zahlen. Umsortieren im Code oder neue Blöcke ändern alte Spielstände nicht. Unbekannte Blöcke werden zu Luft, unbekannte Items entfallen; beides wird gezählt. Block-Entities (Truhe, Ofen) liegen als Liste mit Zellenindex. `CHUNK_FORMAT` wird bei Änderungen am Aufbau erhöht.
- **Was gespeichert wird:** nur veränderte Chunks (`Chunk.modified`). Unveränderte Chunks entstehen beim Laden neu. Dazu die Metadaten: Generatorversion, Tageszeit und der Spielerstand (Position, Blickrichtung, Gesundheit, Hunger, 36 Inventarplätze).
- **Änderungen merken:** `Chunk.saveDirty` zeigt, ob seit dem letzten Speichern etwas geändert wurde. Entladene veränderte Chunks bleiben in `World.saved` mit eigenem Flag. `World.collectDirty()` liefert nur die geänderten Chunks; `markUnsaved` setzt das Flag zurück, wenn das Schreiben fehlschlägt.
- **Ablauf:** `main.ts` öffnet den Speicher und lädt die Welt, bevor die Schleife startet. Danach speichert das Spiel alle 30 Sekunden (`AUTOSAVE_SECONDS`), beim Verstecken des Tabs und beim Verlassen. Schreibvorgänge laufen nacheinander, damit sich Stände nicht überholen.
- **Spielstart:** Der Spieler steht wieder an der gespeicherten Stelle samt Höhe. Ist dort inzwischen ein Block oder fehlt die Höhe (alte Exportdateien), wird er oben auf den obersten festen Block gesetzt. Der Spawnpunkt für den Tod bleibt der ursprüngliche.
- **Generatorversion je Chunk (D4):** Jeder Chunk wird mit der Version erzeugt, mit der er zum ersten Mal entstand. Dieser Wert steht im Welt-Index (eigene Ablage `generated`, nur eine Zahl je Chunk) und wird beim Wiederladen verwendet. Die Generatoren früherer Versionen bleiben in `src/world/GeneratorVersions.ts` eingefroren (`legacy/ReliefV5.ts`). Welten ohne Index (vor diesem Update) erzeugen Gelände ab dem Update mit der aktuellen Version. Eine unbekannte Version wirft einen Fehler.
- **Naht des Torus:** Das Rauschen ist noch nicht periodisch. Der Generator rechnet deshalb mit Koordinaten von −Umfang/2 bis +Umfang/2, die Kante liegt gegenüber dem Start. Bei der großen Welt ist das rund 2 Mio. Blöcke entfernt, **bei den kleinen Größen im Menü aber mitten im sichtbaren Gelände** (bei „Lang“ 512 Blöcke in Z). Am 26.12. gemessen: an der Kante springt die Höhe im Mittel um 10 bis 39 Blöcke, höchstens um 107; vom Projektleiter in einer „Lang“-Welt gesehen, auch in der Fernsicht. Diese Korrektur gilt ohne neue Generatorversion für alle Versionen, als bewusste Ausnahme von D4.
- **Laden:** Beim Start wird nur die Liste der gespeicherten Säulen gelesen, die Daten erst beim Betreten.
- Tiere und Licht werden nicht gespeichert (siehe [DECISIONS.md](DECISIONS.md), L5).

## Hauptmenü und Einstellungen (`index.html`, `main.ts`, `core/Settings.ts`)

- Das Menü erscheint, wenn die Maus nicht gefangen ist. Ein Klick außerhalb des Menüs oder auf **Spielen** startet das Spiel. Klicks im Menü gehen nicht an das Spiel durch.
- **Gespeicherte Welten:** Liste aus IndexedDB, neueste zuerst, mit Speicherdatum. **Spielen** lädt die Seite mit `?seed=…`. **Löschen** entfernt Metadaten und Chunks nach Rückfrage. Die aktive Welt lässt sich nicht löschen, weil ihr Autosave sie sonst wieder anlegen würde.
- **Neue Welt:** Seed eingeben oder mit **Zufall** erzeugen (bis 32 Zeichen). Leer = zufälliger Seed. Vorschläge bleiben als feste Welten erhalten.
- **Einstellungen** (in `localStorage`, Schlüssel `voxel-worlds:settings`): Sichtweite (4–12 Chunks, wirkt sofort; eine Sichtweite in der URL mit `rd=` hat Vorrang), Mausempfindlichkeit (0,4–2,5, wirkt sofort), Soundeffekte an oder aus. Die Musik hat weiter ihren eigenen Schalter (M).
- Tastatureingaben in Textfeldern lösen keine Spielaktionen aus (kein Musik-Umschalten beim Tippen).
- `parseSettings` ist rein und begrenzt ungültige Werte auf die Standardwerte.

## Performance (Messung)

Messrechner ist der Linux-Entwicklungsrechner (Intel Iris Xe, 8 Threads), nicht mehr das MacBook Air M2. Wiederholen mit `npm run messung -- 3 HEAD 6,10` (`scripts/messung.mjs`, gemessen wird die Würfelwelt, mit `WELT=alt` die alte): Läufe mit mehr als 15 % Fremdlast werden wiederholt.

### Würfelwelt (26.12.2026)

Headless-Chromium mit der echten Grafikkarte, 2456 × 1380 bei Faktor 1,25, Kreativmodus, Seed `messung`, Median aus drei ungestörten Läufen. Je Zelle Median / p95 / Maximum der Bildzeit in ms, dahinter die Rechenzeit des Hauptthreads je Bild.

| Welt, Sichtweite, Takt | Laden s | Stehen | Bauen | Fliegen (20 Blöcke/s) |
| --- | --- | --- | --- | --- |
| Würfel, 6, 60 Hz | 12,9 | 16,7 / 16,8 / 17 · 7,8 | 16,7 / 16,7 / 17 · 8,4 | 16,7 / 16,8 / 33 · 8,7 |
| Alt, 6, 60 Hz | 9,2 | 16,7 / 16,7 / 17 · 3,4 | 16,7 / 16,7 / 17 · 3,9 | 16,7 / 16,8 / 67 · 8,0 |
| Würfel, 6, frei | 5,6 | 4,2 / 5,7 / 21 · 4,3 | 4,4 / 7,0 / 17 · 4,7 | 4,7 / 11,0 / 31 · 5,5 |
| Alt, 6, frei | 6,3 | 2,0 / 3,5 / 90 · 2,5 | 2,1 / 4,1 / 37 · 2,7 | 2,4 / 11,2 / 73 · 3,8 |
| Würfel, 10, 60 Hz | 14,4 | 16,7 / 16,7 / 17 · 11,1 | 16,7 / 16,7 / 17 · 11,9 | 16,7 / 16,8 / 33 · 12,1 |
| Alt, 10, 60 Hz | 21,3 | 16,7 / 16,7 / 17 · 5,1 | 16,7 / 16,7 / 17 · 5,6 | 16,7 / 16,8 / 67 · 12,1 |
| Würfel, 10, frei | 11,3 | 7,6 / 10,8 / 16 · 7,8 | 8,3 / 12,9 / 31 · 9,0 | 9,3 / 30,9 / 55 · 12,1 |
| Alt, 10, frei | 11,0 | 3,1 / 15,4 / 56 · 5,2 | 3,4 / 16,7 / 131 · 5,3 | 19,8 / 36,1 / 128 · 20,7 |

- Beide Welten halten mit 60 Hz im p95 60 Bilder/s. Die Würfelwelt braucht im Stehen und Bauen etwa doppelt so viel Rechenzeit, hat beim Fliegen aber die kleineren Aussetzer.
- Geladen wird bis zur vollständigen Ferne (2560 Blöcke) gemessen; beide Welten sind ähnlich schnell. Einzelne Läufe streuen bis 45 s.
- JavaScript-Speicher am Ende eines Laufs: unter 50 MB (ohne Worker und Grafikkarte).

Statik (Zeit, um einen Block auf eine gebaute Gruppe zu setzen, ms, Spanne der Mediane aus sechs Läufen mit nebenher laufender Last):

| Blöcke in der Gruppe | Würfelwelt | Alte Welt |
| --- | --- | --- |
| 1 000 | 11 bis 30 | 9 bis 19 |
| 4 000 | 18 bis 51 | 33 bis 60 |
| 16 000 | 62 bis 107 | 63 bis 112 |

Kein Unterschied zwischen den Welten, der über die Streuung hinausgeht. Ab einigen Tausend Blöcken kostet jedes Setzen mehrere Bilder (K31).

### Alte Welt (25.12.2026 und davor)

Messrechner ist der Linux-Entwicklungsrechner (Intel Iris Xe, 8 Threads), nicht mehr das MacBook Air M2. Wiederholen mit `npm run messung -- 3 Prototyp-01,HEAD 6,10` (`scripts/messung.mjs`): Die Stände laufen abwechselnd, Läufe mit mehr als 15 % Fremdlast werden wiederholt.

Messung vom 25.12.2026: sechs Stände, je drei saubere Läufe, Headless-Chromium mit der echten Grafikkarte, 2456 × 1380 bei Faktor 1,25, Kreativmodus, Seed `messung`. Werte sind der Median der drei Läufe beim Fliegen (20 Blöcke/s) mit 60 Hz. 16,7 ms ist das Bestmögliche, 33 ms ein ausgelassenes Bild. „Rechenzeit“ ist die Zeit des Hauptthreads je Bild.

| Stand | Sichtweite 6: p95 / Max / Rechenzeit | Sichtweite 10: p95 / Max / Rechenzeit | Laden bei 6 / 10 |
| --- | --- | --- | --- |
| 18.12. (`4291f77`) | 17 / 17 / 5 ms | 17 / 17 / 8 ms | 1,7 / 2,4 s |
| 19.12. (`c4dd2cb`) | 17 / 17 / 6 ms | 17 / 17 / 9 ms | 1,7 / 2,5 s |
| 22.12. (`963bd10`) | 17 / 67 / 10 ms | 17 / 67 / 13 ms | 2,6 / 4,2 s |
| `Prototyp-01` (`b84be4e`) | 17 / 83 / 10 ms | 17 / 83 / 14 ms | 3,2 / 4,8 s |
| 25.12. (`aa8d0a7`) | 17 / 67 / 10 ms | 17 / 83 / 14 ms | 3,2 / 4,9 s |

- Alle Stände halten im p95 60 Hz. Die neueren haben einzelne Aussetzer bis 83 ms, das Kriterium „keine Bilder über 33 ms“ ist damit nicht erfüllt.
- Eine erste Messreihe zeigte bei Sichtweite 10 für die Stände ab 22.12. rund 24 ms Rechenzeit und ein p95 von 33 ms. Die Nachmessung konnte das nicht wiederholen, die Ursache ist ungeklärt. Mit 14 von 16,7 ms ist wenig Luft, unter anderen Bedingungen kann es ruckeln.
- Grenzen: Die Stände erzeugen verschiedenes Gelände. Gemessen ist ohne Fenster und ohne echte Maus.

**Eingrenzung des Sprungs** (Fliegen, Sichtweite 10, acht Zwischenstände, je drei Läufe): Bis PR 10 sind es 9 ms und 2,5 s Laden. PR 12 („Höhe und Fernsicht“) bringt 13,4 ms und 3,4 s, PR 13 („Geländetypen“) 14 ms und 4,2 s. Danach bleibt es gleich.

**Profil des Hauptthreads:** Die Lichtberechnung (`flood` und `computeLight` in `world/Lighting.ts`) braucht beim Fliegen rund 5 ms je Bild vor PR 12 und 8 ms heute, das ist mehr als die Hälfte der Rechenzeit. PR 12 hat die Welthöhe von 128 auf 256 Blöcke verdoppelt. Die Fernsicht fällt im Profil nicht auf.

**Leeren Himmel überspringen (25.12.):** `computeLight` rechnet nur noch bis 15 Schichten über dem höchsten Block oder dem höchsten Nachbarlicht; darüber ist überall voller Himmel. Das Ergebnis ist zellgenau dasselbe (Vergleichstest in `tests/world/lighting.test.ts`). Einzeln gestoppt (36 erzeugte Chunks, ein Nachbar, Node, alt und neu abwechselnd): 11,9 ms je Chunk vorher, 3,7 ms nachher. Gemessen im Energiesparmodus, deshalb zählt nur das Verhältnis.

Nachgemessen im Spiel (25.12., Energiemodus „Ausgeglichen“, je drei Läufe, keiner gestört; Rechenzeit beim Fliegen, in Klammern das Maximum der Bildzeit):

| Stand | Sichtweite 6 | Sichtweite 10 | Laden bei 6 / 10 |
| --- | --- | --- | --- |
| 19.12. (`c4dd2cb`) | 3,7 ms (17) | 5,5 ms (17) | 1,3 / 1,9 s |
| vor der Änderung (`6808112`) | 5,8 ms (33) | 8,0 ms (50) | 2,3 / 3,5 s |
| mit der Änderung (`0e87484`) | 4,7 ms (33) | 6,3 ms (33) | 2,3 / 3,3 s |

Die Rechenzeit sinkt um rund 20 %, beim Stehen und Bauen mit Sichtweite 10 um rund 25 %. Die Ladezeit bleibt fast gleich. Alle Stände halten im p95 60 Hz. Die absoluten Werte liegen deutlich unter denen der Messung oben (dort 14 statt 8 ms für denselben Code bei Sichtweite 10), warum, ist ungeklärt. Vergleichbar sind deshalb nur Werte aus derselben Messreihe.

### Chunk-Größe (R5, 25.12.)

Wiederholen mit `npm run r5` (`scripts/r5.mjs`, `scripts/r5/main.ts`). Gleiches erzeugtes Gelände (Seed `messung`, Höhe 0 bis 255) und gleiches Licht, einmal als Würfel mit 16³, einmal mit 32³, dazu die heutigen Säulen. Drei Runden, Median, TypeScript im Browser mit der echten Grafikkarte, 2456 × 1380 bei Faktor 1,25. Die zwei Werte je Zelle gelten für 192 und 320 Blöcke Kantenlänge (entspricht etwa Sichtweite 6 und 10).

| | 16³ | 32³ | Säulen (heute) |
| --- | --- | --- | --- |
| Draw Calls (Median beim Drehen) | 316 / 1024 | 61 / 173 | 144 / 322 |
| Hauptthread je Bild fürs Zeichnen | 2,3 / 5,6 ms | 0,4 / 1,5 ms | 0,9 / 2,1 ms |
| Bildzeit mit Warten auf die Grafikkarte | 14,6 / 16,7 ms | 10,3 / 16,2 ms | 13,0 / 18,0 ms |
| Meshing der ganzen Fläche | 507 / 1518 ms | 453 / 1377 ms | 1342 / 3747 ms |
| Ein Stück neu meshen (Median) | 0,4 ms | 2,6 ms | 9,3 ms |
| Block- und Lichtdaten (gleichförmige Stücke ohne Speicher) | 11 / 30 MB | 13 / 37 MB | 27 / 75 MB |
| Geometrie | 31 / 90 MB | 31 / 88 MB | 32 / 93 MB |

- **Empfehlung: 32³.** Rund ein Fünftel der Draw Calls, weniger Arbeit auf dem Hauptthread, und der Chunk-Schlüssel passt in eine JavaScript-Zahl (RICHTUNG.md). Dafür dauert das Neu-Meshen nach einer Änderung länger (im Worker unkritisch) und die Daten brauchen rund ein Fünftel mehr Speicher. **Entschieden (25.12.): vorläufig 32³**, vom Projektleiter. Offen bleibt das Licht: Vor 2c wird es je Würfel gemessen, und die Größe kann sich dann noch ändern.
- **Nicht gemessen:** Licht je Würfel (die Regel aus E11 ist noch nicht gebaut; ein 32er-Würfel hat achtmal so viele Zellen), Rust statt TypeScript, Gelände mit Höhlen und schwebenden Inseln, Verdeckung.

### Langzeittest

Beim Laden neuer Chunks sinkt die Bildrate kurzzeitig; sobald die Warteschlange leer ist, läuft das Spiel wieder mit dem Anzeigetakt. Langzeittest (`e2e/longrun.e2e.ts`, 10 Minuten, Spieler fliegt im Kreis um den Spawn, dadurch laden und entladen sich ständig Chunks): Nach einer Aufwärmphase von rund 40 s bleibt der Speicher flach. JS-Heap plus Typed-Array-Speicher schwankt zwischen 54 und 72 MB ohne Trend, die Chunk-Zahl bleibt bei 246 bis 255, die GPU-Geometrien schwanken zwischen 120 und 270. Keine Seitenfehler. Die Bildrate im Headless-Chromium mit SwiftShader lag bei etwa 48 pro Sekunde und ist nicht mit Referenzhardware vergleichbar. Ergebnisse werden in `test-results/longrun.json` geschrieben.

## Sprint 9: Gefahr (`entities/Hostiles.ts`, `gameplay/Bed.ts`)

Umsetzung der Features F1 bis F3 aus [FEATURE-IDEEN.md](FEATURE-IDEEN.md).

- **Nachtgegner (F1):** Gegner „Schleicher“, dunkle Figur mit roten Augen, 10 Lebenspunkte, Angriff mit 2 Punkten (ein Herz) alle 1 s im Nahkampf. Sie spawnen nur an Standflächen (fester Block mit zwei freien Blöcken darüber, auch Höhlenböden) im Dunkeln: Blocklicht ≤ 7 und Himmelslicht ≤ 7, oder Tageslicht unter 0,35. Verfolgung ab 14 Blöcken, sonst Umherirren. Im Hellen verschwinden sie nach 4 s, ab 48 Blöcken Entfernung ebenfalls. Obergrenze 8. Im Kreativmodus gibt es keine Gegner. Gegner werden nicht gespeichert (wie Tiere).
- **Schwert und Kampf (F2):** Holz-, Stein- und Eisenschwert (Schaden 4, 5, 7; Haltbarkeit wie die Werkzeuge). Ein Schlag mit dem Schwert nutzt es ab. Gegner und Tiere reagieren gleich: Rückstoß und rotes Aufblinken beim Gegner. Der Spieler blinkt rot, wenn er Schaden nimmt (HUD-Schleier).
- **Bett (F3):** Rezept an der Werkbank aus drei Wolle und drei Brettern. Wolle fällt beim Schaf (1 bis 2 Stück) zusätzlich zum Fleisch. Rechtsklick auf das Bett setzt den Respawnpunkt. Nachts (Tageslicht unter 0,5) und ohne Gegner im Umkreis von 24 Blöcken springt die Zeit zum Morgen. Nach dem Tod erscheint man auf dem Bett, wenn es noch steht und sein Chunk geladen ist; sonst am Spawnpunkt. Die Bettposition wird im Spielerstand gespeichert.

Entscheidungen: Gegner-Schaden und Werte sind Vorschläge zum Ausprobieren, nicht balanciert. Das Bett ist ein voller Würfel mit eigener Textur, keine halbe Höhe wie in Minecraft (Nicht-Würfel-Geometrie folgt mit F11). Der Friedlich-Schalter aus F1 ist inzwischen da (Einstellungen).

## Sprint 10: Fortschritt (`gameplay/Armor.ts`, `entities/ItemDrops.ts`, `entities/Particles.ts`)

Umsetzung der Features F4, F5 und F14 aus [FEATURE-IDEEN.md](FEATURE-IDEEN.md). Setzt auf Sprint 9 auf (Gegner und Schwerter).

- **Erze und Werkzeugstufe (F4):** Golderz (Tiefe unter y 30) und Kristallerz (unter y 22) mit Mindeststufe Eisen. Golderz schmilzt zu Goldbarren. Kristallerz gibt einen Kristallsplitter. Mit Kristall gibt es die Werkzeugkette bis zur vierten Stufe: Spitzhacke, Axt, Schaufel und Schwert (Haltbarkeit 400, Schwertschaden 9). Die Generatorversion ist auf 2 gestiegen. Der Golden-Test hat dafür einen Eintrag für Version 2; Chunks ohne tiefe Erze bleiben gleich. Ältere Welten erzeugen unveränderte Bereiche beim Laden neu.
- **Rüstung (F5):** Helm, Brustpanzer, Beinschienen und Stiefel aus Eisen und Kristall, an der Werkbank. Vier eigene Plätze links im Inventar, jeder nimmt nur sein Teil an. Schutz: je Punkt 4 Prozent weniger Schaden, höchstens 80 Prozent. Volle Eisenrüstung 15 Punkte (60 Prozent), volle Kristallrüstung 20 Punkte (80 Prozent). Rüstung wird mit dem Spielerstand gespeichert. Rüstung hat keine Haltbarkeit.
- **Items in der Welt und Partikel (F14):** Abgebaute Blöcke lassen Items fallen. Sie drehen sich, fallen mit Schwerkraft und werden beim Darüberlaufen aufgesammelt, wenn Platz im Inventar ist. Bleibt ein Teil übrig, liegt der Rest weiter. Nach 120 Sekunden verschwinden sie. Mit Q lässt man das Item aus der gewählten Hotbar-Zelle fallen. Beim Abbau fliegen Bruchstücke in der Farbe des Blocks auf. Im Kreativmodus gehen Drops direkt ins Inventar, wie bisher. Tierdrops bleiben direkt im Inventar.

Entscheidungen: Gold hat vorerst keine Verwendung außer als Barren; eine Verwendung folgt zusammen mit dem Kompass (F13). Gegenstände in der Welt werden seit dem 25.12. mitgespeichert; wer den Chunk verlässt, friert sie ein, bis er zurückkommt. Bruchstücke fallen ohne Kollision.

**Fehlerbehebung aus Sprint 9:** Die Haltbarkeitsanzeige im Slot las die Haltbarkeit aus den Werkzeugen. Bei Schwertern gab es dort einen Laufzeitfehler, der den Render-Loop bei jedem Frame abbrach. Jetzt holt `maxDurability` den Wert für Werkzeuge und Waffen.

## Tests (`tests/`, Vitest)

- Generator-Stabilität: Golden-Hashes je `GENERATOR_VERSION`; Verbot engine-abhängiger `Math`-Funktionen im Generator.
- Welt-Speicher: veränderte Chunks überleben das Entladen, unveränderte werden nicht gehalten.
- Terrain: gleicher Seed und Chunk ergeben identische Daten, unabhängig von der Reihenfolge; unterschiedliche Seeds unterscheiden sich; Grundgestein unten, Luft oben; Bäume entstehen.
- Mesher: ein Block ergibt 6 Flächen; Platten werden zusammengefasst; Innenflächen und Chunk-Grenzen werden korrekt behandelt; Wasser landet im transparenten Mesh.
- Raycast: Treffer samt Normale, diagonal/negativ, Reichweite.
- Inventar: Stapeln, Rest bei vollem Inventar, `canAddAll`, Slot-Klicks (aufnehmen, tauschen, halbieren, Filter).
- Rezepte: Muster unabhängig von der Position, Zutatenliste, Werkbank-Rezepte nicht im 2×2-Raster, Verbrauch und Werkzeug-Haltbarkeit.
- Abbau: Abbauzeit mit und ohne Werkzeug, Mindeststufen für Drops, Grundgestein.
- Überleben: Hunger und Heilung, Schaden mit Schutzzeit, Essen, Tod. Tag-Nacht: Tageszeit, Tageslicht und Bezeichnung. `VoxelBody`: Fall auf den Boden, Wand, Kollision. Tiere: Treffer-Raycast, Schaden und Tod, Drop. Gegner (Sprint 9): Dunkelheit-Regel, Spawn nur im Dunkeln, Angriff und Abklingzeit, Verschwinden im Hellen, Kreativmodus ohne Gegner. Bett: Schlaf-Sperren, Respawnpunkt aus gespeicherten Daten. Schwerter: Rezepte, Schaden je Material, Haltbarkeit. Sprint 10: Rüstung (Schutzrechnung, Plätze), Kristall-Werkzeuge und Rüstungsrezepte, Golderz schmilzt, Erze liegen in der Tiefe, Items in der Welt (Aufnehmen, Wartezeit, Restbestand, Lebensdauer), Bruchstücke (Anzahl, Lebensdauer, Obergrenze).
- Licht: Himmelslicht in Säulen, Dach und Schatten, Wasser, Übergabe über die Chunk-Grenze, Blocklicht mit Abnahme, Wände blockieren, Lichtkante erkennt nur Randänderungen.
- Mesher mit Licht: unterschiedliches Licht trennt Flächen, Fackeln als gekreuzte Flächen im transparenten Mesh, Stein neben Fackel bleibt sichtbar.
- Block-Entities: Ofen-Schmelzen und Brennstoff, Ausgabegrenze, Entity bleibt mit verändertem Chunk erhalten, Blockwechsel entfernt Entity.
- Spawn: offener Boden, Laub und Holz als Untergrund, Wasser, Sperrbereich um den Spieler, nicht geladene Felder.
- Speicherung: Codec-Roundtrip mit Palette und Block-Entities, unbekannte Blöcke und Items, Format-Prüfung; nur veränderte Chunks werden geschrieben, Wiederholung nach fehlgeschlagenem Schreiben, Wiederherstellung nach Neuladen. Die Umrechnung in Würfel prüft `tests/persistence/cube-storage.test.ts`; IndexedDB selbst nur die Browsertests.

Ausgeführt mit `npm test`.

## Browsertests (`e2e/`, Playwright)

- Start: `npm run test:e2e` (startet den Vite-Dev-Server selbst). Die Dateien heißen `*.e2e.ts`, damit Vitest sie nicht einsammelt.
- Läuft mit Chromium und SwiftShader (WebGL ohne GPU). Echte Mausbedienung mit Pointer Lock wird nicht getestet.
- `persistence.e2e.ts` prüft: Startseite ohne Fehler, Neustart mit verändertem Block und Spielerstand, Welt im Menü als „aktiv“, Autosave (alle 2 s), Öffnen und Löschen aus der Liste (aktive Welt nicht löschbar), neuer Seed über das Formular, Sichtweite aus den Einstellungen.
- **Bekannter Fehler:** Verlässt man die Seite, ohne dass der Autosave gerade lief, gehen Änderungen seit dem letzten Speichern verloren. Ein manuell ausgelöstes `pagehide` speichert dagegen korrekt, daher liegt es am Entladen: der Schreibvorgang kommt nicht an. Der Test ist als `test.fail` markiert und wird rot, sobald der Fehler behoben ist. Die Markierung muss dann entfernt werden.
- `longrun.e2e.ts`: Langzeittest (siehe unten).

## Überprüft und offen

**Geprüft:** Typecheck, Build, alle Unit-Tests; Rendern im Browser ohne Konsolenfehler; Abbauen/Platzieren per Skript; Chunk-Entladen und Freigabe der Geometrien beim Wegbewegen; Browsertests (Playwright, 8 Tests) und Langzeittest über 10 Minuten (siehe oben).

**Nicht geprüft:** Steuerung mit echter Maus und Pointer Lock, reale Framerate auf Referenzhardware (der Langzeittest lief mit SwiftShader im Headless-Chromium; das Preview-Fenster erreichte nur etwa 10 FPS), Schwächen beim Biome-Übergang und Spawn-Auswahl in verschiedenen Seeds.

**Sprint 5 (Inventar, Rezepte, Stationen) im Browser geprüft:** Herstellen im Raster, Werkbank öffnet 3×3, Ofen schmilzt Eisenerz mit Kohle, Abbau liefert Drop und senkt die Haltbarkeit, Platzieren verbraucht ein Item, Konsole ohne Fehler. Nicht geprüft: echte Maussteuerung mit Pointer Lock, Verhalten bei vollem Inventar im Spiel.

**Offener Fehler:** Verlässt man die Seite zwischen zwei Autosaves, gehen die Änderungen dieser Zeit verloren. Der Test dazu ist als `test.fail` markiert (siehe Abschnitt Browsertests).

**Bekannte Vereinfachungen (Stand 25.12.):** Wasser ist statisch (kein Fließen); Blätter sind opak; Start mit leerem Inventar in einer neuen Welt; Meshing neu bei jeder Änderung des ganzen Chunks. Licht Stufe 1: kein Smooth Lighting, Licht ist pro Fläche konstant; an Chunk-Grenzen kann es kurz um einige Stufen abweichen, weil Nachbarn erst im nächsten Berechnungsschritt nachziehen; Licht wird nicht gespeichert. Fackeln stehen als gekreuzte Flächen mittig in der Zelle.
