# Richtung: Vom Prototyp zur Weltsimulation

Stand: 22.12.2026. R1 bis R8 wurden am 20.12.2026 entschieden. Am 22.12.2026 kam das [Weltspiel-Konzept](../weltspiel_konzept_und_technische_architektur.docx) des Projektleiters dazu; es ändert R2, R6 und R8 und ergänzt R9 bis R13. Das Konzept beschreibt das Ziel, dieses Dokument den Weg dorthin. Dieses Dokument hält fest, wohin elmocraft sich entwickelt. Es ersetzt die Phasen 3 bis 7 der [alten Roadmap](archiv/ROADMAP-bis-2026-12-26.md) und präzisiert die „Offenen Ideen“ der [VISION](VISION.md). Die Entscheidungen hat der Projektleiter festgelegt.

## Leitsatz

elmocraft wird kein größeres Minecraft, sondern eine **hierarchisch simulierte, prozedurale Voxel-Welt**: Geologie, Klima, Wasser und Bauwerke hängen zusammen, Untergrund, Oberfläche und Himmel sind Teile einer Welt. Chunks sind nur die Einheiten, in denen dieses Weltmodell gespeichert, geladen, simuliert und gezeigt wird.

Die Welt selbst ist der wichtigste Inhalt. Sie ist beständig: Orte, Wege und Bauwerke behalten über lange Zeit ihre Bedeutung. Sie verändert sich langsam und nachvollziehbar, und ganz selten stimmt etwas nicht.

Die Welt ist ein Zustand aus prozeduralem Ausgangszustand, gespeicherten Änderungen und Simulationszuständen. Meshes, Fernsicht und Chunk-Dateien sind daraus abgeleitet.

## Entschieden (20.12.2026, geändert und ergänzt am 22.12.2026)

| Nr. | Frage | Entscheidung |
| --- | --- | --- |
| R1 | Was ist die Browser-Version? | **Ein Labor für das Weltmodell.** Sie soll gut laufen, aber sie ist kein vollständiges Spiel. Die vorhandenen Survival-Inhalte bleiben, neue Inhalte (Landwirtschaft, Dungeons, Rüstung, Koop) ruhen, bis das Weltmodell steht. |
| R2 | Form der Welt | **Geschlossen, je Welt festgelegt** (geändert 22.12.). Der Seed bestimmt die Form: Torus, Kleinsche Flasche oder projektive Ebene. Sie wird gespeichert und ändert sich nie. Der Torus kommt zuerst, die anderen Formen in Schritt 8. Y wiederholt sich nicht (Grenze siehe R8). Ersetzt D2 („unbegrenzt“). **Geändert 25.12.:** Die projektive Ebene entfällt (E12). **Geändert 26.12.:** E12 ist zurückgenommen, der Projektleiter will Kleinsche Flasche und projektive Ebene. Der neue Generator kann alle drei Formen von Anfang an; in der Würfelwelt sind sie wählbar. |
| R3 | Plattform | **Rust-Kern.** Weltdaten, Generator, Licht, Meshing und Simulation entstehen in Rust und laufen im Browser als WebAssembly. Später ersetzt wgpu den Renderer, dann laufen Browser- und Desktop-Version aus demselben Code. Siehe „Plattform“ unten. **Ergänzt 25.12.:** Die Weltdaten liegen in einer WASM-Instanz auf dem Hauptthread, die Worker bekommen Kopien (E9). |
| R4 | Alte Welten | **Neu anfangen.** Spielstände aus dem Prototyp (Säulen-Chunks, unbegrenzte Koordinaten) werden nicht umgewandelt. Der heutige Stand bleibt als Git-Tag „Prototyp 01“ erhalten. |
| R5 | Chunk-Größe | **32³** (25.12.), gemessen gegen 16³ samt Licht je Würfel (IMPLEMENTATION.md). |
| R6 | Größe der Welt | **Je Welt verschieden** (geändert 22.12.): Umfang in X und Z sind zwei getrennte Werte der Weltkonfiguration, das Seitenverhältnis reicht etwa von 1:1 bis 1:10. 2²² = 4 194 304 Blöcke je Richtung ist nur noch die Obergrenze der Adressierung. Typische Größen sind offen (siehe „Offene Fragen“). **Ergänzt 26.12.:** Erweist sich 2²² als zu viel, kann die Standardwelt auch nur ein paar hunderttausend Blöcke groß sein. Das entscheidet sich beim Ausprobieren. **Ergänzt 25.12.:** Ziel bleiben ein paar Millionen Blöcke. Die Makrokarte wird dafür in zwei Stufen gerechnet (E5). |
| R7 | Maßstab | **Ein Block ist 1 m.** |
| R8 | Höhe der Welt | **Höchstens 2²² Blöcke** (Y hängt nicht vom Umfang ab, geändert 22.12.), Y von −2²¹ bis 2²¹ − 1. Das ist nur die Grenze der Adressierung. Die spielbare Höhe mit ihren Schichten und einer möglichen Hülle liegt weit darunter und ist offen. |
| R9 | Beständigkeit | **Vor Überraschung.** Was der Spieler baut, gräbt oder markiert, wird dauerhaft gespeichert und nie beiläufig durch Simulation oder Anomalien überschrieben. |
| R10 | Drei Arten von Veränderung | **Getrennt geführt:** natürliche Dynamik (langsam, nachvollziehbar), Spieleränderungen (geschützt) und Anomalien (selten, eigenes Protokoll). So bleibt eine Anomalie von einem Fehler unterscheidbar. |
| R11 | Vertikale Welt | **Ein Raum, keine Dimensionen.** Tiefe, Oberfläche, schwebende Inseln und hohe Atmosphäre gehören zusammen. Die Schwerkraft kann vom Ort abhängen. **Ergänzt 25.12.:** Ortsabhängige Schwerkraft gilt für Spieler, Kreaturen und Items. Statik und Wasser behalten ein festes „unten“ (E10). |
| R12 | Das Unheimliche | **Atmosphäre, kein Spielmodus.** Keine Meldung, keine Quest, keine Belohnung für das Erkennen. |
| R13 | Reihenfolge | **Würfel-Chunks vor dem Generator**, anders als im Konzept (dort Phase 2 vor 3). Höhlen, Überhänge und schwebende Inseln brauchen 3D-Chunks. |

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

## Form der Welt

### Topologieschicht

Heute brechen viele Stellen im Code X und Z einzeln um (`wrap`, `shortestDelta` in `src/world/Torus.ts`), mit einem festen Umfang für beide Richtungen. Eine Spiegelung lässt sich so nicht ausdrücken: Bei der Kleinschen Flasche ändert der Übertritt in einer Richtung auch die andere Koordinate. Deshalb kommt eine Schicht dazu, über die alle Abfragen laufen:

- Sie kennt Form und Umfang der Welt. Beides steht in der Weltkonfiguration, nicht in einer Konstanten.
- Zu einer Position oder einem Chunk liefert sie das Ziel **und die Transformation** (Spiegelung, Drehung) für Richtungen, Blickwinkel, Geschwindigkeit und Blockausrichtung.
- Abstände und kürzeste Wege kommen ebenfalls von dort.
- Generator, Licht, Meshing, Statik, KI, Wasser und Karten rechnen nie selbst mit dem Weltrand.

| Form | Verbindung | Folge |
| --- | --- | --- |
| Torus | X und Z periodisch | Orientierung bleibt erhalten. Transformation ist immer die Identität. |
| Kleinsche Flasche | eine Richtung periodisch, die andere gespiegelt | Nach einer Umrundung ist die Umgebung spiegelverkehrt. |
| Projektive Ebene | beide Kantenpaare gespiegelt | Lässt sich nicht überall flach bauen. Auf einem Rechteck bleiben zwei Sonderpunkte, an denen die Geometrie nicht aufgeht. Seit 26.12. wieder dabei: In der Blockwelt sind die zwei Sonderpunkte senkrechte Achsen, um die sich die Welt um 180° dreht. |

Stabile lokale Verbindungen, etwa ein Höhlengang zu einem weit entfernten Ort, sollen später dieselbe Schnittstelle nutzen.

### Rechnen auf der geschlossenen Welt

Die folgenden Punkte beschreiben den Torus. Für die anderen Formen kommt die Transformation dazu.

- **Umfang:** höchstens 2²² Blöcke je Richtung (R6). Jeder Umfang muss ein Vielfaches der Chunk-Größe und der größten Rauschzelle sein. Der Rust-Kern verlangt nur, dass die Zelle den Umfang teilt; Zweierpotenzen sind einfach, aber nicht nötig. Er kennt bisher nur einen Umfang für beide Richtungen.
- **Koordinaten:** X und Z werden immer auf `0 … Umfang − 1` gebracht, jede Richtung mit ihrem eigenen Umfang. Bei der Obergrenze von 2²² Blöcken gilt: Mit Chunks von 32 Blöcken sind es 2¹⁷ Chunks je Richtung, mit 16 Blöcken 2¹⁸. Im Rust-Kern ist der Schlüssel aus cx, cz und cy ein `u64`. In TypeScript reichen ganze Zahlen bis 2⁵³: Bei 32³ sind es 3 × 17 = 51 Bit, das passt. Bei 16³ wären es 3 × 18 = 54 Bit, dann braucht die TS-Seite einen Schlüssel aus zwei Zahlen oder eine Zeichenkette. Das gehört in die Messung von R5.
- **Rendern relativ zur Kamera:** Bei Millionen Blöcken ist die Genauigkeit von 32-Bit-Gleitkommazahlen zu grob (Abstand 0,25 bis 0,5 Blöcke). Meshes werden relativ zu einem Ursprung nahe der Kamera gezeichnet.
- **Kürzester Weg:** Abstände (LOD, Spawns, Geräusche, KI, Wasser) rechnen immer über die kürzere Richtung um den Torus. An der Naht wird ein Chunk an der Position gezeichnet, die der Kamera am nächsten ist.
- **Periodisches Rauschen:** Jedes Rauschfeld wiederholt sich genau nach dem Umfang. Bei Perlin-Rauschen heißt das: das Gitter der Gradienten wird modulo Periode gelesen.
- **Klima:** Eine geschlossene Welt hat hier keine Pole. Temperaturbänder müssen in Z periodisch sein, z. B. eine Dreieckswelle (ohne `cos`, siehe Determinismus) mit je einem warmen und einem kalten Gürtel.
- **Große Objekte** (Gebirge, Flüsse, Höhlen, Bauwerke) dürfen über die Naht reichen. Die Naht ist keine Grenze, nur eine Stelle in der Zahlendarstellung.

**Entschieden (20.12.2026):** In Schritt 1 wird das Gelände noch nicht periodisch. Die Naht des Torus zeigt sich deshalb an der Stelle, an der der Generator auf die Welt-Grenze trifft. Den Naht-Test (Spieler läuft ohne Sprung um eine Test-Welt) verschieben wir auf Schritt 3, wo der Generator v7 ohnehin periodisch wird. So ändern sich Generatorversion und Format nur einmal pro Schritt (Regel 2 der ROADMAP).

**Nachtrag (23.12.2026):** Die Naht lag bei x=0 und z=0, also direkt am Start, mit Kanten von über 100 Blöcken. Der Generator rechnet jetzt um den Ursprung (−Umfang/2 bis +Umfang/2), die Naht liegt damit gegenüber. Sie verschwindet erst mit dem periodischen Rauschen in Schritt 3.

## Schritte im Labor

**Ergänzt 26.12.2026:** Die Reihenfolge und der heutige Stand stehen in der [ROADMAP](ROADMAP.md); die Stände in der Tabelle unten stammen vom 20. bis 23.12. und werden nicht fortgeschrieben.

**Ergänzt 25.12.2026:** Neu sind ein 2D-Kartenprototyp vor Schritt 2 (E6) und der Meilenstein „Kleine Welt“ nach Schritt 4 (E13). Himmelslicht in Würfel-Chunks: Schatten wirken nur über eine begrenzte Entfernung und verblassen, eine Maximalhöhe gibt es dafür nicht (E11).

Reihenfolge nach dem Grundsatz: Was später teuer zu ändern ist, kommt zuerst.

| Schritt | Inhalt | Abnahme |
| --- | --- | --- |
| 0 Werkzeugkette | Rust-Crate für den Kern, Build nach WebAssembly im Vite-Build, erstes Modul: Hash und periodisches Rauschen | Dieselben Werte nativ (cargo test) und im Browser. Build und Deploy laufen. **Stand:** umgesetzt in `kern/` (Hash, Wertrauschen auf dem Torus, Ganzzahl-Arithmetik). Referenzwerte in `kern/golden.txt`, geprüft nativ und per WebAssembly in Node (`npm test`). Die fertige `.wasm` liegt committet in `public/kern/`, damit Build und Deploy kein Rust brauchen; neu bauen mit `npm run kern:build`. Im Browser noch nicht geprüft (Kern ist noch nicht im Spiel verdrahtet). |
| 1 Koordinaten und Torus | Normierte Weltkoordinaten, neue Chunk-Schlüssel, Rendern relativ zur Kamera, kürzester Abstand | Spieler läuft (fliegend) einmal um eine Test-Welt mit kleinem Umfang, ohne Naht und ohne Zittern. **Stand:** umgesetzt in `src/world/Torus.ts` (Umbruch, kürzester Weg, Chunk-Schlüssel), `src/core/RenderOrigin.ts` (Bezugspunkt, Kamera im Ursprung), in Welt, Chunks, Spieler, Fernsicht und Entitäten verdrahtet. Geprüft: 331 Tests, Browser über die Naht (Chunks beidseitig geladen, Positionen korrekt, Umbruch der Position). **Offen nach Entscheidung:** Der Naht-Test (ohne sichtbare Kante) entfällt bis Schritt 3, weil das Gelände dort noch nicht periodisch ist; die Kante ist deshalb sichtbar. |
| 1b Topologieschicht und Weltkonfiguration | Schicht aus „Form der Welt“, zuerst nur mit dem Torus. Form, Umfang in X und Umfang in Z je Welt gespeichert statt als Konstante. Alle Stellen, die heute `wrap` und `shortestDelta` nutzen, umgestellt. Vor Schritt 2, weil der Umbau danach teurer wird. | **Stand (22.12.):** `Torus` in `src/world/Torus.ts` mit Umfang X und Z getrennt; alle Aufrufer umgestellt; `configureWorld` setzt die aktive Welt. Geprüft: 342 Tests, Build. Umfang steht im Spielstand (`topology` in den Metadaten, Welten ohne Eintrag bekommen 2²²). Der Umfang wird beim Laden vor den Chunks gesetzt. **Offen:** Die Form-Transformation folgt in Schritt 8, und neue Welten bekommen noch keinen eigenen Umfang (es gibt keine Eingabe dafür). | Zwei Welten mit verschiedenem Umfang und Seitenverhältnis laufen nebeneinander, auch nach Speichern und Laden. Ein Test mit einer kleinen Kleinschen Flasche überträgt Position und Richtung korrekt. |
| 2 Würfel-Chunks | Chunks 16³ und 32³ messen (R5), dann eine Größe festlegen; Datenmodell, Licht und Meshing im Rust-Kern; Speicher, Statik und Spielerphysik angepasst | Höhlen, Überhänge und Bauten über und unter beliebiger Höhe. Leere und volle Chunks kosten fast nichts. Bildrate wie heute. |
| 3 Generator v7 | Hierarchisch: Makrokarte (Kontinente, Gebirgszüge), Hydrologie auf der Makrokarte (Abflussrichtung und -menge ergibt Flüsse und Seen), Erosion bei der Erzeugung, Klima aus Breite, Höhe und Regenschatten, Biome nur als Ergebnis. 3D-Dichte für Überhänge, Höhlensysteme, schwebende Inseln und die Unterwelt. Kennt Form und Umfang der Welt von Anfang an, Ränder werden nicht nachträglich verklebt. | Flüsse fließen bergab ins Meer oder in Seen. Ein Gebirge erzeugt eine trockene Leeseite. Golden-Test für v7. |
| 4 Voxel-LOD | Fernsicht aus zusammengefassten Voxeln (2×, 4×, 8× …) statt Höhenfläche, im Worker, mit eigenem Material je Stufe und Hysterese beim Wechsel | **Geändert 26.12.:** Ob die Ferne aus Klötzen, Polygonen oder beidem besteht, ist wieder offen und wird durch einen Vergleich im Spiel entschieden (E17 in der ROADMAP). Für jede Form gilt: etwa gleich viel Detail je Grad des Blickfelds. *Frühere Fassung:* Ein Berg in 10 km Entfernung sieht aus wie Voxel, nicht wie ein Polygonnetz. *Weiter gültig:* Schwebende Inseln sind aus der Ferne sichtbar. Große Spielerbauwerke bleiben am Horizont sichtbar. Keine Risse oder sichtbaren Sprünge beim Annähern. |
| 5 Zellzustand und Füllstand | Zustandsbyte je Zelle (D5), erweitert um einen Füllstand: Schnee- und Sandschichten, halbe Blöcke. Das Format bleibt erweiterbar für Schichten und Materialmischungen. | Schnee liegt in Schichten. Treppe und Tür nutzen Zustandsbits statt eigener IDs. |
| 6 Lokale Flüssigkeit | Zellautomat, der Wassermenge erhält, auf festen Ticks mit Budget | Wasser verschwindet und entsteht nicht. Eine Flut bleibt im Tick-Budget. |
| 7 Vertikale Welt | Tiefe Schichten, schwebende Inseln mit begehbarer Unterseite, Schwerkraft je nach Ort | Der Spieler gelangt ohne Ladebildschirm aus der Tiefe bis auf eine Insel. Der Wechsel der Schwerkraft ist spürbar, aber steuerbar. |
| 8 Weitere Formen | Kleinsche Flasche; Karte und Kompass für Welten ohne einheitliches Links und Rechts | Bewegung, Bauten, Licht und Wasser bleiben über eine gespiegelte Verbindung hinweg richtig. |

Echte Sub-Voxel (4×4×4 je Block) sind kein Schritt im Labor. Das Konzept will Teilfüllungen, Schichten und Mischungen; begonnen wird mit dem Füllstand. Der Füllstand aus Schritt 5 bringt den größten Teil des sichtbaren Nutzens. Mesher, Licht, Kollision und Statik würden mit echten Sub-Voxeln um ein Vielfaches aufwendiger.

## Später (mit dem Rust-Renderer und der nativen Version)

Diese Themen sind eigene Forschungsprojekte. Sie bauen auf den Schritten oben auf:

- Simulation in mehreren Auflösungen: nah voll, mittel vereinfacht, fern periodisch geschätzt, mit Abgleich gegen den gespeicherten Zustand. Jede Region merkt sich ihren letzten Simulationszeitpunkt, damit nichts doppelt angewandt wird.
- Erosion und Flussbett-Veränderung zur Laufzeit.
- Ökologie mit Rückkopplung (Wald verändert Boden und Wasser).
- Flüssigkeiten in mehreren Auflösungen (Ozean, Fluss, Bach, Grundwasser, Lava), Übergänge erhalten die Menge.
- LOD für Spielerbauten und Siedlungen (Grundriss, Silhouette, Materialien, Licht).
- Lastberechnung für Bauwerke über die Reichweite hinaus, falls das Spiel es braucht.
- Verrottung von Bauwerken: langsam, lesbar und nur so weit, dass langfristiges Bauen sinnvoll bleibt.
- Stabile lokale Verbindungen zwischen weit entfernten Orten.
- Anomalien: seltene Veränderungen und ungewöhnliches Verhalten von Kreaturen (R9, R10, R12). Erst wenn die Welt verlässlich ist, fällt eine Abweichung auf.
- Koop über einen Server aus demselben Kern.

## Was ruht

Aus der [alten Roadmap](archiv/ROADMAP-bis-2026-12-26.md): Phase 4 (Bauen), 5 (Lebendige Welt), 6 (Abenteuer) und 7 (Koop) ruhen. Aus Phase 3 bleiben A1, A3 und D5 gültig, sie werden in den Schritten oben umgesetzt. Phase 0 und 1 werden abgeschlossen. Phase 2 wird zu: den heutigen Stand als „Prototyp 01“ markieren (Git-Tag) und ausliefern.

## Offene Fragen

| Nr. | Frage | Stand |
| --- | --- | --- |
| R5 | Chunk-Größe 16³ oder 32³ | Messung in Schritt 2. Das Konzept nennt auch 64³ als Möglichkeit. |
| R6 | Typische Größe einer Welt | Muss für Schritt 1b nicht feststehen: Die Schicht verträgt jede Größe bis 2²² Blöcke. Wunsch des Projektleiters: ein paar Millionen Blöcke. Eine Spanne wird erst beim Abstimmen von Generator v7 (Schritt 3) gebraucht und bleibt danach für neue Welten änderbar. |
| – | Fortbewegung und Portale | Idee: Fortbewegung wird mit dem Fortschritt schneller, später vielleicht Fliegen; stabile Portale in manchen Höhlen verkürzen Wege. Offen, ob und wie das zur Seele des Spiels passt. |
| R2 | Häufigkeit der beiden Formen | Vor Schritt 8 |
| R8 | Spielbare Höhe, Schichten, Hülle | Vor Schritt 3. Welche Schichten sind Kern, welche nur Idee? |
| – | Karte und Kompass in nicht orientierbaren Welten | Schritt 8 |
| – | Welche natürlichen Prozesse laufen je Voxel, welche nur regional? | Vor der Simulation |
| – | Wie weit darf Verrottung gehen? | Vor der Verrottung |
| – | Häufigkeit lokaler Verbindungen, und sind sie immer stabil? | Vorschlag: selten und immer stabil |
