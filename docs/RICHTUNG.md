# Richtung: Vom Prototyp zur Weltsimulation

Stand: 20.12.2026, R1 bis R8 entschieden. Dieses Dokument hält fest, wohin elmocraft sich entwickelt. Es ersetzt die Phasen 3 bis 7 der [ROADMAP](ROADMAP.md) und präzisiert die „Offenen Ideen“ der [VISION](VISION.md). Die Entscheidungen hat der Projektleiter festgelegt.

## Leitsatz

elmocraft wird kein größeres Minecraft, sondern eine **hierarchisch simulierte, prozedurale Voxel-Welt**: Geologie, Klima, Wasser und Bauwerke hängen zusammen, Untergrund, Oberfläche und Himmel sind Teile einer Welt. Chunks sind nur die Einheiten, in denen dieses Weltmodell gespeichert, geladen, simuliert und gezeigt wird.

Die Welt ist ein Zustand aus prozeduralem Ausgangszustand, gespeicherten Änderungen und Simulationszuständen. Meshes, Fernsicht und Chunk-Dateien sind daraus abgeleitet.

## Entschieden (20.12.2026)

| Nr. | Frage | Entscheidung |
| --- | --- | --- |
| R1 | Was ist die Browser-Version? | **Ein Labor für das Weltmodell.** Sie soll gut laufen, aber sie ist kein vollständiges Spiel. Die vorhandenen Survival-Inhalte bleiben, neue Inhalte (Landwirtschaft, Dungeons, Rüstung, Koop) ruhen, bis das Weltmodell steht. |
| R2 | Form der Welt | **Torus.** Die Welt wiederholt sich in X und Z nach einem festen Umfang. Y wiederholt sich nicht (Grenze siehe R8). Ersetzt D2 („unbegrenzt“). |
| R3 | Plattform | **Rust-Kern.** Weltdaten, Generator, Licht, Meshing und Simulation entstehen in Rust und laufen im Browser als WebAssembly. Später ersetzt wgpu den Renderer, dann laufen Browser- und Desktop-Version aus demselben Code. Siehe „Plattform“ unten. |
| R4 | Alte Welten | **Neu anfangen.** Spielstände aus dem Prototyp (Säulen-Chunks, unbegrenzte Koordinaten) werden nicht umgewandelt. Der heutige Stand bleibt als Git-Tag „Prototyp 01“ erhalten. |
| R5 | Chunk-Größe | **Wird gemessen:** 16³ gegen 32³ (Speicher, Meshing-Zeit, Draw Calls, Bildrate), Entscheidung in Schritt 2. |
| R6 | Umfang des Torus | **2²² = 4 194 304 Blöcke** je Richtung. |
| R7 | Maßstab | **Ein Block ist 1 m.** Der Torus ist damit etwa 4 194 km je Richtung. |
| R8 | Höhe der Welt | **Nicht höher als breit:** höchstens 2²² Blöcke, Y von −2²¹ bis 2²¹ − 1. Ein Rand ist das praktisch nie, er dient nur der Adressierung. |

## Was vom Prototyp bleibt

Der Prototyp hat Grundlagen, die genau zu diesem Ziel passen. Sie werden übernommen, nicht neu erfunden:

- **Determinismus:** Gleicher Seed ergibt dieselbe Welt, auf jedem Rechner. Verbot engine-abhängiger Math-Funktionen im Generator, Golden-Tests je Generatorversion.
- **Generatorversion je Chunk (D4):** Ein neuer Generator bricht alte Welten nicht.
- **Gitter ist die Wahrheit (A2):** Dichtefelder gibt es nur im Generator. Gespeichert und gespielt wird das Gitter.
- **Command-Schicht (A1), feste Ticks und zentrale Zufallsquelle (A3):** Grundlage für Simulation und späteres Koop.
- **Statik nach Reichweite:** lesbar, lokal, deterministisch. Bleibt das Modell für Bauwerke.

Die Golden-Tests sind beim Umstieg auf eine andere Plattform der Beweis, dass dieselbe Welt entsteht.

## Plattform (entschieden: Rust-Kern)

### Optionen

| Option | Laufzeit | Entwicklung | Browser | Bewertung |
| --- | --- | --- | --- | --- |
| **TypeScript bleiben** | Garbage Collector, keine echten geteilten Daten zwischen Threads, kein SIMD, Speicher begrenzt | schnell, vertraut | ja | Gut für das Labor, aber die Decke ist niedrig. Simulation in großem Maßstab passt nicht hinein. |
| **Rust + wgpu (eigene Engine)** ✅ | nativ schnell (Threads, SIMD, Speicherkontrolle), im Browser als WebAssembly etwa 1,5- bis 3-mal schneller als JS bei Generierung und Meshing | Lernkurve, längere Kompilierzeit; gut mit KI-Unterstützung | ja: dieselbe Codebasis läuft im Browser (WebGPU, Rückfall WebGL2) und nativ (Vulkan, Metal, DirectX 12) | **Gewählt.** Einzige Option, die Browser und native Version aus einem Kern bedient. |
| Bevy (Rust-Engine) | wie Rust | ECS und Werkzeuge geschenkt, aber die API ändert sich oft | ja | Möglich als Hülle um den eigenen Kern. Den Kern nicht an Bevy binden. |
| C++ mit eigenem Renderer | am schnellsten | langsamste Entwicklung, Speicherfehler | nur mühsam (Emscripten) | Kein Vorteil gegenüber Rust, der die Mühe lohnt. |
| Godot | gut für Spiele mit Standard-Inhalten | schnell, Editor | ja, eingeschränkt | Renderer und Streaming nicht für Millionen Chunks, LOD und Torus gebaut. Der Kern müsste ohnehin als C++/Rust-Erweiterung entstehen. |
| Unreal | stark bei Grafik | schwer, Engine arbeitet gegen eigene Chunk-Logik und Torus | nein | Passt nicht. |

Eine Voxel-Weltsimulation braucht immer einen eigenen Kern: eigene Datenstrukturen, eigenes Meshing, eigenes LOD, eigene Simulation. Eine fertige Engine nimmt davon wenig ab. Deshalb lohnt sich eine Sprache, in der dieser Kern schnell ist und überall läuft.

### Weg: kein harter Umstieg, sondern ein wachsender Rust-Kern

1. **Jetzt:** Der Kern (Weltdaten, Generator, Meshing, Licht, später Simulation) entsteht in Rust und läuft im Browser als WebAssembly in den bestehenden Workern. Three.js, UI und Gameplay bleiben vorerst TypeScript.
2. **Regel:** Was für die Würfel-Chunks (Schritt 2) ohnehin neu geschrieben werden muss, wird gleich in Rust geschrieben. Nichts wird nur um des Portierens willen übersetzt.
3. **Später:** Der Renderer wechselt von Three.js zu wgpu. Dann läuft dasselbe Programm im Browser und als Desktop-Anwendung. Gameplay wandert nach und nach in den Kern. Ein Koop-Server ist derselbe Kern ohne Grafik.

So läuft die Browser-Version die ganze Zeit und wird schneller, und es gibt keinen Tag, an dem alles neu geschrieben wird.

### Was dabei zu beachten ist

- **Determinismus in Rust:** `+ − × ÷` und `sqrt` sind in nativem Code und WebAssembly bitgleich. `sin`, `cos`, `exp`, `powf` und Ähnliche hängen von der Plattform ab und bleiben im Generator verboten (wie heute). Kein `relaxed-simd`. Ein Test prüft, dass nativ und WebAssembly dieselben Golden-Hashes liefern.
- **Threads im Browser:** WebAssembly mit geteiltem Speicher braucht die Header COOP und COEP. Die nginx-Konfiguration in `deploy/` muss sie setzen.
- **WebGPU:** Chrome, Edge und Safari haben es, Firefox unter Windows und Apple-Macs. Unter Linux ist es noch lückenhaft. wgpu fällt im Browser auf WebGL2 zurück, deshalb ist das kein Hindernis.

## Torus

- **Umfang:** 2²² = 4 194 304 Blöcke je Richtung (R6), bei 1 m je Block etwa 4 194 km. Als Zweierpotenz ist er ein Vielfaches jeder Chunk-Größe und jeder Rauschperiode von 2ᵏ Blöcken.
- **Koordinaten:** X und Z werden immer auf `0 … Umfang − 1` gebracht. Chunk-Schlüssel ohne Vorzeichen-Trick (heute `chunkKey` mit ±32 768 Chunks, das reicht nicht). Mit Chunks von 32 Blöcken sind es 2¹⁷ Chunks je Richtung, mit 16 Blöcken 2¹⁸. Im Rust-Kern ist der Schlüssel aus cx, cz und cy ein `u64`. In TypeScript reichen ganze Zahlen bis 2⁵³: Bei 32³ sind es 3 × 17 = 51 Bit, das passt. Bei 16³ wären es 3 × 18 = 54 Bit, dann braucht die TS-Seite einen Schlüssel aus zwei Zahlen oder eine Zeichenkette. Das gehört in die Messung von R5.
- **Rendern relativ zur Kamera:** Bei Millionen Blöcken ist die Genauigkeit von 32-Bit-Gleitkommazahlen zu grob (Abstand 0,25 bis 0,5 Blöcke). Meshes werden relativ zu einem Ursprung nahe der Kamera gezeichnet.
- **Kürzester Weg:** Abstände (LOD, Spawns, Geräusche, KI, Wasser) rechnen immer über die kürzere Richtung um den Torus. An der Naht wird ein Chunk an der Position gezeichnet, die der Kamera am nächsten ist.
- **Periodisches Rauschen:** Jedes Rauschfeld wiederholt sich genau nach dem Umfang. Bei Perlin-Rauschen heißt das: das Gitter der Gradienten wird modulo Periode gelesen.
- **Klima:** Ein Torus hat keine Pole. Temperaturbänder müssen in Z periodisch sein, z. B. eine Dreieckswelle (ohne `cos`, siehe Determinismus) mit je einem warmen und einem kalten Gürtel.
- **Große Objekte** (Gebirge, Flüsse, Höhlen, Bauwerke) dürfen über die Naht reichen. Die Naht ist keine Grenze, nur eine Stelle in der Zahlendarstellung.

**Entschieden (20.12.2026):** In Schritt 1 wird das Gelände noch nicht periodisch. Die Naht des Torus zeigt sich deshalb an der Stelle, an der der Generator auf die Welt-Grenze trifft. Den Naht-Test (Spieler läuft ohne Sprung um eine Test-Welt) verschieben wir auf Schritt 3, wo der Generator v7 ohnehin periodisch wird. So ändern sich Generatorversion und Format nur einmal pro Schritt (Regel 2 der ROADMAP).

## Schritte im Labor

Reihenfolge nach dem Grundsatz: Was später teuer zu ändern ist, kommt zuerst.

| Schritt | Inhalt | Abnahme |
| --- | --- | --- |
| 0 Werkzeugkette | Rust-Crate für den Kern, Build nach WebAssembly im Vite-Build, erstes Modul: Hash und periodisches Rauschen | Dieselben Werte nativ (cargo test) und im Browser. Build und Deploy laufen. **Stand:** umgesetzt in `kern/` (Hash, Wertrauschen auf dem Torus, Ganzzahl-Arithmetik). Referenzwerte in `kern/golden.txt`, geprüft nativ und per WebAssembly in Node (`npm test`). Die fertige `.wasm` liegt committet in `public/kern/`, damit Build und Deploy kein Rust brauchen; neu bauen mit `npm run kern:build`. Im Browser noch nicht geprüft (Kern ist noch nicht im Spiel verdrahtet). |
| 1 Koordinaten und Torus | Normierte Weltkoordinaten, neue Chunk-Schlüssel, Rendern relativ zur Kamera, kürzester Abstand | Spieler läuft (fliegend) einmal um eine Test-Welt mit kleinem Umfang, ohne Naht und ohne Zittern. **Stand:** umgesetzt in `src/world/Torus.ts` (Umbruch, kürzester Weg, Chunk-Schlüssel), `src/core/RenderOrigin.ts` (Bezugspunkt, Kamera im Ursprung), in Welt, Chunks, Spieler, Fernsicht und Entitäten verdrahtet. Geprüft: 331 Tests, Browser über die Naht (Chunks beidseitig geladen, Positionen korrekt, Umbruch der Position). **Offen nach Entscheidung:** Der Naht-Test (ohne sichtbare Kante) entfällt bis Schritt 3, weil das Gelände dort noch nicht periodisch ist; die Kante ist deshalb sichtbar. |
| 2 Würfel-Chunks | Chunks 16³ und 32³ messen (R5), dann eine Größe festlegen; Datenmodell, Licht und Meshing im Rust-Kern; Speicher, Statik und Spielerphysik angepasst | Höhlen, Überhänge und Bauten über und unter beliebiger Höhe. Leere und volle Chunks kosten fast nichts. Bildrate wie heute. |
| 3 Generator v7 | Hierarchisch: Makrokarte (Kontinente, Gebirgszüge), Hydrologie auf der Makrokarte (Abflussrichtung und -menge ergibt Flüsse und Seen), Erosion bei der Erzeugung, Klima aus Breite, Höhe und Regenschatten, Biome nur als Ergebnis. 3D-Dichte für Überhänge, Höhlensysteme, schwebende Inseln und die Unterwelt. Periodisch. | Flüsse fließen bergab ins Meer oder in Seen. Ein Gebirge erzeugt eine trockene Leeseite. Golden-Test für v7. |
| 4 Voxel-LOD | Fernsicht aus zusammengefassten Voxeln (2×, 4×, 8× …) statt Höhenfläche, im Worker, mit eigenem Material je Stufe und Hysterese beim Wechsel | Ein Berg in 10 km Entfernung sieht aus wie Voxel, nicht wie ein Polygonnetz. Schwebende Inseln sind aus der Ferne sichtbar. Keine sichtbaren Sprünge beim Annähern. |
| 5 Zellzustand und Füllstand | Zustandsbyte je Zelle (D5), erweitert um einen Füllstand: Schnee- und Sandschichten, halbe Blöcke | Schnee liegt in Schichten. Treppe und Tür nutzen Zustandsbits statt eigener IDs. |
| 6 Lokale Flüssigkeit | Zellautomat, der Wassermenge erhält, auf festen Ticks mit Budget | Wasser verschwindet und entsteht nicht. Eine Flut bleibt im Tick-Budget. |

Echte Sub-Voxel (4×4×4 je Block) sind kein Schritt im Labor. Der Füllstand aus Schritt 5 bringt den größten Teil des sichtbaren Nutzens. Mesher, Licht, Kollision und Statik würden mit echten Sub-Voxeln um ein Vielfaches aufwendiger.

## Später (mit dem Rust-Renderer und der nativen Version)

Diese Themen sind eigene Forschungsprojekte. Sie bauen auf den Schritten 1 bis 6 auf:

- Simulation in mehreren Auflösungen: nah voll, mittel vereinfacht, fern periodisch geschätzt, mit Abgleich gegen den gespeicherten Zustand.
- Erosion und Flussbett-Veränderung zur Laufzeit.
- Ökologie mit Rückkopplung (Wald verändert Boden und Wasser).
- Flüssigkeiten in mehreren Auflösungen (Ozean, Fluss, Bach, Grundwasser, Lava), Übergänge erhalten die Menge.
- LOD für Spielerbauten und Siedlungen (Grundriss, Silhouette, Materialien, Licht).
- Lastberechnung für Bauwerke über die Reichweite hinaus, falls das Spiel es braucht.
- Koop über einen Server aus demselben Kern.

## Was ruht

Aus der [ROADMAP](ROADMAP.md): Phase 4 (Bauen), 5 (Lebendige Welt), 6 (Abenteuer) und 7 (Koop) ruhen. Aus Phase 3 bleiben A1, A3 und D5 gültig, sie werden in den Schritten oben umgesetzt. Phase 0 und 1 werden abgeschlossen. Phase 2 wird zu: den heutigen Stand als „Prototyp 01“ markieren (Git-Tag) und ausliefern.

## Offene Fragen

| Nr. | Frage | Stand |
| --- | --- | --- |
| R5 | Chunk-Größe 16³ oder 32³ | Messung in Schritt 2 |
