# Archiv: Roadmap bis zum 26.12.2026

> **Archiviert am 26.12.2026, wird nicht mehr gepflegt.** Es gilt die [aktuelle Roadmap](../ROADMAP.md). Hier stehen die Begründungen zu B1 bis B12, K1 bis K25, D1 bis D8 und E1 bis E13, auf die andere Dokumente und Kommentare im Code verweisen.

Stand: 25.12.2026, Code auf `main` (f15eece, PR #44). Ersetzt die Fassung vom 24.12.2026. Grundlage ist eine zweite Durchsicht von Code, Doku und Weltkonzept, diesmal mit ausgeführten Tests und Messungen: 411 Unit-Tests, Typecheck, Build und 9 Browsertests (Persistenz, Kern) laufen durch. Bildzeiten auf Referenzhardware sind weiterhin nicht gemessen.

> **Hinweis:** Die Richtung steht in [RICHTUNG.md](../RICHTUNG.md) (Labor, Rust-Kern, Torus, Schritte 0 bis 8). Diese Roadmap legt die **Reihenfolge** fest und führt die **Befunde** auf, die vor dem Umbau zu klären sind. Die Phasen 3 bis 7 der alten Fassung sind durch RICHTUNG ersetzt, siehe Abschnitt „Phase 3“.

Die Roadmap ersetzt nicht [PLAN.md](../PLAN.md) und [FEATURE-IDEEN.md](../FEATURE-IDEEN.md). Die Aufwände sind grobe Schätzungen für einen Entwickler mit KI-Unterstützung, keine Zusage.

## Leitlinien für die Reihenfolge

1. **Fehler vor Features.** Was die Welt sichtbar falsch erzeugt oder Fortschritt blockiert, kommt zuerst.
2. **Formatänderungen bündeln.** Generatorversion und Chunk-Format ändern sich möglichst selten. *Stand 24.12.:* Die RICHTUNG-Schritte ändern das Format in Schritt 2, 3 und 5. Dank R4 („neu anfangen“) gibt es keine Migration, aber jeder Wechsel verwirft den Stand. Siehe K11.
3. **Fundament vor Systemen.** Wasser, Landwirtschaft und Koop brauchen feste Ticks, eine zentrale Zufallsquelle und eine vollständige Command-Schicht. Umgesetzt mit Schritt 1c, mit Lücken beim Determinismus (K19).
4. **Doku folgt dem Code im selben PR.**
5. **Abnahme vor Status (neu).** Ein Schritt gilt erst als umgesetzt, wenn seine Abnahme erfüllt ist. Wird eine Abnahme verschoben, bleibt der Schritt „teilweise“, und die Abnahme steht weiter da. Siehe K1.
6. **Risiko vor Reihenfolge (neu 25.12.).** Was das Projekt kippen kann (Leistung, Generator, Ort der Weltdaten), wird mit einem kleinen Versuch geprüft, bevor darauf gebaut wird. Siehe K15, K16, K22.

## Übersicht

| Bereich | Inhalt | Stand 25.12.2026 |
| --- | --- | --- |
| 0 | Fehlerbehebung | B1 bis B12 erledigt (B9 bis B12 am 25.12., K14). |
| 1 | Entscheidungen und Doku | D1 bis D8 zum größten Teil entschieden. Doku am 25.12. berichtigt. |
| 2 | Release `Prototyp-01` | Tests laufen in der Pipeline. Git-Tag `Prototyp-01` gesetzt (auf `main`, Commit `b84be4e`). Offen: Browsertest mit Maus, Messung, Balancing. Der Tag markiert den Stand, nicht die Abnahme der Phase. |
| 3 | Engine-Fundament | Durch RICHTUNG ersetzt. Fehlende Punkte kommen als Schritt 1c. |
| 4 bis 7 | Bauen, lebendige Welt, Abenteuer, Koop | Ruhen, bis das Weltmodell steht (R1). |
| Labor | RICHTUNG Schritte 0 bis 8 | Schritt 1c **teilweise**: Abnahme erfüllt bis auf die Bildzeit, Determinismus lückenhaft (K19). Schritt 0 im Browser geprüft (Kern läuft im Worker, Probe gegen `kern/golden.txt`), Kern noch ohne Anbindung an Generator oder Meshing. Schritt 1 und 1b umgesetzt, Abnahme der Naht offen. 2 bis 8 offen. |

---

## Befunde vom 24.12.2026

### Ist-Stand, der in der alten Roadmap falsch oder veraltet stand

*Befund vom 24.12.; die genannten Doku-Stellen sind seit dem 25.12. berichtigt.*

- **Tests vor dem Deploy:** umgesetzt (8ba83e5, 85c8fa2). `deploy.yml` und `tests.yml` führen `npm test` und die Persistenz-Browsertests aus. Phase 2 nennt das noch als offen.
- **B2 (Math-Funktionen):** erledigt. Die Abnahme von Phase 0 nennt es noch offen.
- **Sichtweite:** Code und Roadmap: 4 bis 12. Die README sagt 2 bis 12.
- **README:** „Noch nicht enthalten: Speichern, Gegner, Menüs“ stimmt nicht mehr. Persistenz (Sprint 7), Hauptmenü und Gegner (Sprint 9) sind da.
- **DECISIONS.md:** Die Kopfzeile „Umgesetzt ist noch nichts“ ist falsch.
- **Testzahlen:** RICHTUNG nennt 331 und 342. Ausgeführt am 25.12.: 411 Tests in 71 Dateien, alle grün.
- **Autosave:** Code 2 s (`AUTOSAVE_SECONDS`), PLAN nennt 30 s.
- **Git-Tag `Prototyp-01`:** gesetzt auf `main`, Commit `b84be4e` (RICHTUNG R4 und Phase 2). Git erlaubt keine Leerzeichen im Tag-Namen.
- **`window.game` nur im Dev-Server (B7):** umgesetzt, aber die Browsertests laufen selbst gegen den Dev-Server, siehe K9.

### Kritik

Schweregrad: **hoch** = blockiert den nächsten großen Schritt oder täuscht den Fortschritt vor. **mittel** = wird später teuer oder ist ein Risiko. **niedrig** = Hygiene.

**K1 Abnahmen wurden verschoben statt erfüllt (hoch).** *Stand 25.12.: Schritt 0 ist im Browser geprüft. Die Naht aus Schritt 1 bleibt offen. Am 26.12.: In den Weltgrößen „Klein“, „Mittel“ und „Lang“ ist sie als Geländekante sichtbar (IMPLEMENTATION.md).*
- *Schritt 0:* Die Abnahme „dieselben Werte im Browser“ ist nicht erfüllt. `kern/` wird aus `src/` nicht importiert, nur aus den Tests. Die `.wasm` in `public/kern/` wird vom Spiel nicht geladen. RICHTUNG sagt aber „läuft im Browser als WebAssembly in den bestehenden Workern“.
- *Schritt 1:* Die Abnahme „ohne Naht und ohne Zittern“ wurde gestrichen, weil die Naht sichtbar ist. Der Test wandert in Schritt 3.
- *Folge:* „umgesetzt“ überschätzt den Stand. Die Abnahme ist der Maßstab, deshalb gilt Leitlinie 5.
- *Vorschlag:* Schritt 0 auf „teilweise“, Schritt 1 auf „teilweise, Naht offen“. Die Abnahmen bleiben stehen.

**K2 Das Fundament fehlt in der Schrittliste (hoch).** *Stand 25.12.: als Schritt 1c umgesetzt, Rest siehe K19.*
- Schritt 6 (Wasser) verlangt „feste Ticks mit Budget“. Koop braucht eine zentrale Zufallsquelle, eine vollständige Command-Schicht und stabile Entity-IDs. Diese Punkte stehen nur im alten Phase 3, die RICHTUNG ersetzt, und in keinem RICHTUNG-Schritt.
- Heute: 31 Aufrufe von `Math.random` in 9 Dateien (u. a. `Game.ts`, `Hostiles.ts`, `Animals.ts`, `Mining.ts`). `World.saved` hält alle geänderten Chunks im Arbeitsspeicher, beim Start wird alles geladen.
- *Folge:* Wasser und Koop haben kein Fundament. Der Umbau in Rust (Schritt 2) würde die Commands nachträglich bauen müssen.
- *Vorschlag:* neuer **Schritt 1c** vor Schritt 2, siehe unten.

**K3 Schritt 2 ist ein Big Bang (hoch).**
- Würfel-Chunks, Datenmodell, Licht, Meshing, Speicher, Statik und Spielerphysik ändern sich gleichzeitig und zugleich in Rust. Über Wochen gibt es keinen Stand, der spielbar ist und Fortschritt zeigt.
- Die Messung für R5 (16³ gegen 32³) ist als Teil von Schritt 2 gedacht, also erst nach der Umstellung. Dann fehlt die Vergleichsbasis.
- *Vorschlag:* Schritt 2 in Teilschritte mit eigener Abnahme zerlegen (2a Datenmodell und Speicher, 2b Meshing, 2c Licht, 2d Statik und Physik). R5 vorher in der TypeScript-Version messen.

**K4 Generator v7 ist in der beschriebenen Form nicht baubar (hoch).**
- Die Makrokarte mit Hydrologie und Erosion braucht Ergebnisse, die über die ganze Welt konsistent sind. Bei „ein paar Millionen Blöcken“ je Richtung und 16er-Makrozellen sind das rund 6·10¹⁰ Zellen. Eine Vollberechnung scheidet damit aus.
- Lokale Berechnung in Fenstern ergibt Nähte am Fensterrand, sobald Erosion oder Flussläufe über das Fenster hinausreichen. RICHTUNG beantwortet das nicht.
- *Vorschlag:* vor Schritt 3 eine **Design-Note** schreiben: Fenstergröße, Überlappung, welche Felder global und welche lokal sind, und Golden-Tests für Fensterränder. Die Note ist eine Entscheidung (E6), kein Code.

**K5 Die Form pro Seed passt nicht zum Zeitplan der Formen (mittel bis hoch).**
- R2 sagt: Der Seed bestimmt Torus, Kleinsche Flasche oder projektive Ebene. Schritt 8 bringt die beiden anderen Formen aber erst nach Schritt 7.
- Generator v7 (Schritt 3) muss Spiegelungen aber schon kennen. Das Konzept verlangt in 6.4, dass Felder unter den Transformationen kompatibel sind, und RICHTUNG verlangt „Ränder nicht nachträglich verkleben“.
- *Folge:* Generator v7 wird für Kleinsche Flasche zweimal gebaut, oder Schritt 3 verletzt seine eigene Regel.
- *Vorschlag:* In die Design-Note (K4) aufnehmen. Generator v7 nutzt die Transformation der Topologieschicht schon jetzt, auch wenn nur der Torus implementiert ist (Identität als Test).

**K6 Weltgröße und Spielbarkeit passen nicht zusammen (mittel).**
- 1 Million Blöcke sind 1000 km (R7: 1 Block = 1 m). Zu Fuß mit etwa 5 m/s sind das rund 55 Stunden für eine Kante. „Ein paar Millionen“ sind damit Tage.
- Das Konzept (2.1, 3.3) verlangt aber eine erkundbare Welt mit Ortskenntnis. Fortbewegung steht in RICHTUNG nur als offene Frage.
- *Vorschlag:* Einen Richtwert für typische Welten festlegen, bevor Schritt 1b als Abnahme gilt (E5). Als Empfehlung: 20 000 bis 200 000 Blöcke je Richtung, also etwa 1 bis 11 Stunden zu Fuß. Die Obergrenze 2²² bleibt. Dazu gehört die Frage nach Fortbewegung.

**K7 Das Mathematik-Verbot greift zu eng (mittel).** *Stand 25.12.: die Prüfung folgt dem Importgraphen des Generators; für `kern/src` gibt es noch keine.*
- `tests/world/golden.test.ts` prüft nur fünf feste Dateien. Abhängigkeiten wie `Torus.ts` werden nicht geprüft. Die Liste sollte aus dem Importgraphen des Generators kommen.
- Ab Schritt 2 wird der Kern in Rust geschrieben. Das Verbot für `sin`, `cos`, `powf` und Ähnliches gilt dort ebenfalls, und es gibt dafür keinen Test.
- *Vorschlag:* Prüfung aus dem Importgraphen; ab Schritt 2 eine Prüfung im Kern (`kern/src`).

**K8 Die Fernsicht läuft auf dem Hauptthread (mittel).** *Stand 25.12.: CPU-Zeit gemessen, das Licht ist genauso teuer, siehe K15.*
- `FarTerrain.ts` (Zeile 190) ruft `columnInfo` direkt auf. Die Roadmap nennt über 1000 Aufrufe je Stück. Die Verlagerung in den Worker steht erst in RICHTUNG Schritt 4.
- Ob das die Bildrate heute kostet, ist nicht gemessen. Das Abnahmekriterium „keine Frames über 33 ms bei Sichtweite 10“ ist nicht geprüft.
- *Vorschlag:* erst messen (E7). Zeigt die Messung über 33 ms, wird die Verlagerung vorgezogen.

**K9 Die Tests prüfen nicht das, was ausgeliefert wird (mittel).** *Stand 25.12.: Browsertests laufen gegen den Build, `tsc` läuft in der CI. Der Maus-Test fehlt.*
- `playwright.config.ts` startet `npx vite`, also den Dev-Server. Der Produktions-Build wird nicht getestet, und B7 (kein `window.game` im Build) ebenso wenig.
- Der Testjob führt kein `tsc --noEmit` aus. `npm test` ist Vitest. Ob der externe Deploy-Workflow (`elmohuppi-stack/deploy-workflow`, auf einen SHA gepinnt) den Build startet, steht nicht in diesem Repo.
- Ein Push auf `main` geht nach den Tests direkt live. Der Test mit echter Maus (Phase 2) fehlt.
- *Vorschlag:* Browsertests gegen `vite build` und `vite preview`; `tsc --noEmit` in den Testjob; Maus-Test als manueller Schritt dokumentieren.

**K10 Die eingecheckte `.wasm` wird nicht geprüft (niedrig bis mittel).** *Stand 25.12.: `cargo test` prüft den Quelltext und Vitest die eingecheckte `.wasm` gegen dieselbe `golden.txt`.*
- `public/kern/elmo_kern.wasm` liegt im Repo, wird aber vom Spiel nicht geladen. Kein Schritt prüft, dass die Binärdatei zum Quelltext in `kern/` passt.
- *Folge:* Beim nächsten Kern-Commit kann die Datei auseinanderlaufen, ohne dass es auffällt.
- *Vorschlag:* CI baut neu und vergleicht, oder die Datei wird im CI erzeugt. Sobald der Kern im Spiel hängt (E1), ist das Pflicht.

**K11 Zwei Pläne und eine gebrochene Leitlinie (mittel).**
- ROADMAP, RICHTUNG, PLAN, FEATURE-IDEEN und DECISIONS nennen unterschiedliche Sprints, Phasen und Stände. Es braucht eine Quelle je Frage: RICHTUNG für die Richtung, ROADMAP für die Reihenfolge, die anderen als Historie mit Kopfhinweis.
- Leitlinie 2 wird nicht eingehalten (siehe oben). R4 entschärft das, aber der Verlust des Prototyp-Stands ist eine bewusste Entscheidung, die in der Doku mit Datum stehen sollte.

**K12 Das Persistenzmodell ist nicht entschieden (hoch).**
- Das Konzept (8.3) verlangt persistente Deltas gegenüber einem prozeduralen Grundzustand, einen Simulationszeitstempel je Region und ein getrenntes Protokoll für Anomalien (R10).
- Heute werden veränderte Chunks als Ganzes gespeichert (laut Roadmap 128 KB je Chunk). Das Format wird in Schritt 2 festgelegt, ohne dass es entschieden wurde.
- *Folge:* Die teuerste Änderung am Format passiert unbemerkt.
- *Vorschlag:* E4 vor Schritt 2 entscheiden. Zeitstempel je Region und Anomalie-Ablage im Format reservieren, auch wenn sie noch leer sind.

**K13 Eingang aus `docs/minecraft-kritik-und-ideen.md` (niedrig, Eingang).**
- Die Datei ist nicht im Repo (untracked) und auf Englisch. Mehrere Punkte bestätigen die Richtung: Statik (F18, Stufe 1 umgesetzt), deterministischer Sync für Koop (Phase 7), Stufen für Progression.
- Zwei Vorschläge widersprechen der Richtung. Eine Eulerian-Flüssigkeit ersetzt nicht den Zellautomaten mit Massenerhaltung aus Schritt 6, der sich besser budgetieren lässt; Eulerian bleibt Option für Ozeane (RICHTUNG „Später“). Marching Cubes widerspricht dem Grundsatz „Gitter ist die Wahrheit“ (A2); die Darstellung bleibt Voxel-LOD (Schritt 4).
- *Vorschlag:* Entscheiden, ob die Datei ins Repo kommt (E8).

---

## Befunde vom 25.12.2026

Die Punkte mit „nachgestellt“ oder „gemessen“ wurden mit Skripten außerhalb des Repos geprüft, die übrigen durch Lesen des Codes. Die Skripte sind keine Regressionstests; die entstehen mit der Behebung.

**K14 Gespeichertes kann verloren gehen (hoch, nachgestellt).** Widerspricht R9. *Stand 25.12.: behoben, siehe B9 bis B11.*
- *Lesefehler:* Lässt sich ein gespeicherter Chunk nicht lesen, erzeugt `ChunkManager.submitGenJobs` ihn neu. Die nächste Änderung überschreibt den alten Stand (0 von 10 Blöcken übrig). Ein unbekanntes Chunk-Format nimmt denselben Weg; beim Formatwechsel in Schritt 2 träfe das jeden alten Chunk.
- *Einsturz:* Fallende Blöcke sind aus dem Gitter entfernt und werden nicht gespeichert (29 von 29 nach dem Neuladen weg). Items in der Welt werden laut Code ebenfalls nicht gespeichert.
- *Fehlender Schutz:* keine Sperre gegen zwei Tabs mit derselben Welt, kein `navigator.storage.persist()`, kein Export.
- *Vorschlag:* B9 bis B11, vor allem anderen.

**K15 Der Hauptthread ist schon ausgelastet, und „wie heute“ ist nicht definiert (hoch, gemessen).**
- CPU-Zeit in Node auf dem Entwicklungsrechner (Median): Licht 9 ms je Chunk, bis zu 3 je Bild; Fernsicht 6 ms je Stück, bis zu 4 je Bild; Statik 11 ms bei 1000, 26 ms bei 4000 und 109 ms bei 16 000 verbundenen Blöcken, je gesetztem Block.
- Schritt 2 verlangt „Bildrate wie heute“, aber einen Wert für heute gibt es nicht.
- *Vorschlag:* Messung auf dem MacBook Air M2 mit festem Ablauf (Sichtweite 6 und 10, Laufen, Fliegen, Bauen), Ergebnis in IMPLEMENTATION.md. Erst dann Schritt 2. *Stand 25.12.: auf dem Linux-Rechner gemessen (der M2 war nur vorübergehend da), siehe IMPLEMENTATION.md.*

**K16 Offen ist, wem die Weltdaten nach dem Rust-Umbau gehören (hoch).**
- Der Kern soll in den Workern laufen (R3). Kollision, Zielstrahl, Statik und Kreaturen brauchen Blöcke aber synchron auf dem Hauptthread. Geteilter Speicher bräuchte COOP und COEP; `deploy/nginx-container.conf` setzt sie nicht.
- *Vorschlag:* E9.

**K17 Alte Generatorversionen sind nur teilweise eingefroren (mittel, vor v7 hoch).**
- `RELIEF_BY_VERSION` versioniert nur das Relief. Höhlen, Erze, Bäume, Biome und `Noise.ts` gelten für alle Versionen. Der Golden-Test bemerkt eine Änderung, verhindert aber nicht, dass sie alte Welten trifft.
- *Vorschlag:* ab v7 den ganzen Generator je Version führen.

**K18 Das Rauschen im Rust-Kern reicht für Schritt 3 nicht (mittel, gemessen).**
- `noise` kennt nur 256 Stufen je Zelle. Bei Zellen von 4096 Blöcken entstehen bis zu 160 Blöcke breite Ebenen ohne Gefälle, auf denen die Hydrologie keine Fließrichtung findet. 3D-Rauschen fehlt, und der Umfang gilt für beide Richtungen gemeinsam.
- *Vorschlag:* feinere Festkommazahl, 3D, Umfang X und Z getrennt; neue Golden-Werte. Vor Schritt 3.

**K19 Schritt 1c ist nur teilweise deterministisch (mittel).** *Stand 25.12.: getrennte Zufallsfolgen und Abbau im Tick umgesetzt. Offen bis Koop: Commands für Tiere, Gegner, Inventar, Tageszeit; Schlagen und Platzieren laufen je Bild.*
- Alle Systeme ziehen aus einer Zufallsfolge. Der Abbau läuft pro Bild, und Tier-Spawns hängen davon ab, welche Chunks schon geladen sind. Die Folge hängt damit an Bildrate und Ladezeit.
- Tiere, Gegner, Inventar und Tageszeit laufen nicht über Commands. Die Abnahme prüft nur Blöcke und Öfen.
- *Vorschlag:* getrennte Zufallsfolgen je System, Abbau in den Tick. Die vollständige Command-Schicht für Kreaturen und Inventar erst mit Koop.

**K20 Die Statik hat eine Lücke und lässt sich kaum beschleunigen (mittel, nachgestellt).**
- Über `STABILITY_LIMIT` (16 384) hält alles: 17 000 frei schwebende Blöcke fallen nicht, 16 000 schon. Ungeladene Nachbarn gelten als Anker und werden beim Laden nicht nachgeprüft.
- *Vorschlag:* in 2d inkrementell rechnen (nur betroffene Werte), dann entfällt die Grenze.

**K21 Würfel-Chunks brauchen Festlegungen, die im Format landen (mittel).**
- *Himmelslicht:* Ein Würfel weiß nicht, ob über ihm etwas liegt, besonders wenn der Chunk darüber nicht geladen ist (E11).
- *Spielerhöhe:* `PlayerSave` speichert nur X und Z. Wer in einer Höhle speichert, startet an der Oberfläche.
- *Füllstand:* Er kommt laut RICHTUNG erst in Schritt 5 und würde das Format erneut ändern. Die Bits gehören schon in 2a reserviert (Leitlinie 2).

**K22 Das größte Risiko wird zuletzt geprüft (hoch).**
- Ob Kontinente, Flüsse und Klima überzeugen, zeigt sich erst in Schritt 3, nach dem ganzen Umbau. Eine Makrokarte ist 2D und braucht keine Würfel-Chunks.
- Die Weltgröße entscheidet dabei über die Bauart (K4, K6). Rund 4,2 Millionen Makrozellen (2048²) lassen sich in einem Stück rechnen, ohne Fenster und ohne Naht. Bei 65 536 Blöcken Umfang sind das Zellen von 32 Blöcken, fein genug für Flüsse. Bei 2²² Blöcken sind es Zellen von 2048 Blöcken: genug für Kontinente, Gebirgszüge und Hauptströme, aber Täler und Nebenflüsse brauchen eine zweite, feinere Stufe je Region, die sich an die grobe hält.
- *Vorschlag:* 2D-Kartenprototyp vor Schritt 2, zuerst einstufig und klein, dann zweistufig mit 2²² Blöcken (E5).

**K23 Schwerkraft nach Ort kommt nach Statik und Wasser (mittel).**
- Statik (2d) und Wasser (Schritt 6) setzen ein festes „unten“ voraus, Schritt 7 hebt es auf (R11).
- *Vorschlag:* E10.

**K24 Es fehlt ein spielbares Zwischenziel (mittel).**
- Das Konzept (11.1) verlangt früh eine kleine geschlossene Welt mit Gebirge, Fluss, Höhlen, Basis und Fernsicht. RICHTUNG baut Schicht für Schicht.
- *Vorschlag:* Meilenstein „Kleine Welt“ nach Schritt 4, siehe Reihenfolge.

**K25 Die Tests laufen teils gegen das Falsche oder gar nicht (mittel, nachgestellt).** Ergänzt K9 und K10. *Stand 25.12.: behoben, siehe B12.*
- `reuseExistingServer: true`: Belegt ein anderes Projekt Port 5173, prüft Playwright dessen App.
- `cargo test` und `e2e/abnahme-1c.e2e.ts` laufen nicht in der CI.
- *Vorschlag:* B12.

---

## Vorgeschlagene Reihenfolge

Stand 25.12., vom Projektleiter bestätigt. E7 ist am 25.12. mit „noch nicht“ entschieden. Punkt 1 ist erledigt. Bereits erledigt: Schritt 0 (Kern im Worker, `e2e/kern.e2e.ts`), Schritt 1c bis auf die Reste in Punkt 2, Tag `Prototyp-01`.

| Nr. | Inhalt | Abnahme |
| --- | --- | --- |
| 1 | **Datenverlust beheben und Tests absichern:** B9 bis B12, dazu K7, K9, K10 | Ein Lesefehler oder unbekanntes Format überschreibt nie einen gespeicherten Chunk. Ein Einsturz übersteht das Neuladen. Browsertests laufen gegen den Build auf eigenem Port, `tsc` und `cargo test` in der CI. |
| 2 | **Messen und Schritt 1c abschließen:** Messung auf dem Messrechner (K15, erledigt am 25.12.), getrennte Zufallsfolgen und Abbau im Tick (K19, erledigt am 25.12.). E7 entschieden (nein). R5 (16³ gegen 32³) in TypeScript gemessen (25.12., vorläufig 32³; Licht je Würfel am 25.12. gemessen, es bleibt bei 32³). | Bildzeit (Median, p95, Maximum) steht in IMPLEMENTATION.md. Liegt sie über 33 ms, kommen Licht und Fernsicht vor Schritt 2 in den Worker. |
| 3 | **Entscheidungen E5, E6 und E9 bis E13:** getroffen (25.12.), RICHTUNG angeglichen. Doku-Hygiene (K11) am 25.12. erledigt. | Veraltete Dokumente sind berichtigt oder verweisen auf die Quelle. |
| 4 | **2D-Kartenprototyp** (K22): Kontinente, Gebirge, Flüsse, Klima als Bild, auf dem Torus. Ergebnis ist zugleich die Design-Note E6. *Am 25.12. vom Projektleiter abgenommen, E6 steht in KARTE.md. Die Mängel dort (vor allem das eintönige Aussehen aus der Nähe) sind Arbeit für Schritt 3.* | Flüsse enden im Meer oder in Seen, Leeseiten sind trocken, keine Naht am Weltrand und an Regionsgrenzen, auch bei 2²² Blöcken. Mehrere Seeds, vom Projektleiter angesehen. |
| 5 | **Schritt 2a bis 2d** Würfel-Chunks: 2a Datenmodell und Speicher (mit Füllstand-Bits, Spielerhöhe, Zeitstempel je Region und Anomalie-Ablage nach E4), 2b Meshing, 2c Licht (E11), 2d Statik (K20) und Physik | Jeder Teilschritt ist spielbar. Bildzeit nicht schlechter als in Punkt 2 gemessen. |
| 6 | **Schritt 3** Generator v7 aus dem Kartenprototyp, Rauschen nach K18, Generator ganz versioniert (K17) | Wie RICHTUNG, dazu der Naht-Test aus Schritt 1. |
| 7 | **Schritt 4** Voxel-LOD | Wie RICHTUNG. Die Fernsicht scheint nie durch abgebaute Stellen (im heutigen Spiel tut das grobe Höhenbild das). |
| 8 | **Meilenstein „Kleine Welt“** (K24): kleine geschlossene Welt mit Gebirge, Fluss, Höhlen, dauerhafter Basis und Fernsicht | Eine Stunde am Stück gespielt, mit echter Maus, auf dem Messrechner. Danach wird über die Fortsetzung entschieden. |
| 9 | **Schritt 5 bis 8** nach RICHTUNG: Füllstand, Wasser, vertikale Welt, weitere Formen (E10, E12) | Jeweils nach RICHTUNG. |

**Schritt 2a in Portionen** (jede spielbar):

1. Spielerhöhe im Spielstand (K21). Erledigt am 25.12.
2. Würfel-Daten (32³, Palette, Füllstand-Bits) in Rust, nativ und als WebAssembly geprüft, noch nicht im Spiel (`kern/src/cube.rs`, `src/kern/cube.ts`). Erledigt am 25.12.
3. Speicherformat 2 in Würfeln, mit Zeitstempel je Region und Anomalie-Ablage (E4). Alte Spielstände werden nicht umgewandelt (R4). Erledigt am 25.12.
4. Würfelwelt als zweiter, zuschaltbarer Weg (`?cubes=1`), das Spiel bleibt bis zum Umschalten unverändert. Der ursprüngliche Zuschnitt (nur die Welt im Speicher umstellen) hätte viel Wegwerf-Code ohne sichtbaren Nutzen erzeugt. Stufe 1, ansehen und fliegen ohne Höhengrenze, erledigt am 25.12.

Stufe 2, Licht (2c) samt Meshing (2b) in Rust, erledigt am 26.12. Stufe 3, Bauen und Abbauen, erledigt am 26.12. Stufe 4, vorgezogen am 26.12. auf Wunsch des Projektleiters: erster Teil von Schritt 3 in Rust, mit 3D-Gelände und Höhlen, nahtlos für Torus, Kleinsche Flasche und projektive Ebene (erledigt am 26.12.). Offen aus Schritt 3: Flüsse, Seen und Klima aus dem Kartenprototyp.

Danach in der Würfelwelt, in dieser Reihenfolge: Speichern (Format 2, erledigt am 26.12.), Statik und Laufen (2d, erledigt am 26.12. mit der bisherigen Statik; die schrittweise Berechnung aus K20 steht aus). Seit dem 26.12. läuft das ganze Spiel auf der Würfelwelt (`core/Backend.ts`); **Seit dem 26.12. ist sie der normale Weg** (auf Wunsch des Projektleiters). Die Fernsicht in 3D aus groben Würfeln ist am 26.12. dazugekommen. Offen: Flüsse und Seen, Export. Der Säulen-Code bleibt, bis die alten Welten nicht mehr gebraucht werden; neue Funktionen kommen nur in die Würfelwelt.

**Nachweise zu Schritt 1c:** `tests/world/abnahme-1c.test.ts` und `e2e/abnahme-1c.e2e.ts`. Messung vom 25.12. (drei Minuten, ein veränderter Block pro Sekunde): gehaltene Chunks steigen vor der Änderung auf 98, danach bleiben sie bei 0. Bildzeit in der Headless-Umgebung mit Software-GL: p95 133 ms, maximal 283 ms, nicht aussagekräftig für echte Hardware. Nicht begrenzt ist der Welt-Index: Er hält einen Eintrag je jemals erzeugtem Chunk im Speicher und wird beim Start ganz geladen (mit 2a lösen, Version je Region).

---

## Offene Entscheidungen

| Nr. | Frage | Empfehlung |
| --- | --- | --- |
| E1 | Kern in den Worker verdrahten und Schritt 0 abschließen, oder den Text von RICHTUNG an den Stand anpassen? | **Entschieden (24.12.): verdrahten**, wie empfohlen. |
| E2 | Schritt 1c (Ticks, Zufall, Commands, Entity-IDs, Speicher) vor Schritt 2 einfügen? | **Entschieden (24.12.): ja**, wie empfohlen (K2). |
| E3 | Schritt 2 in Teilschritte 2a bis 2d zerlegen? | **Entschieden (24.12.): ja**, wie empfohlen (K3). |
| E4 | Persistenzmodell: Chunk-Ebene als Delta beibehalten, Zeitstempel je Region und Anomalie-Ablage reservieren? | **Entschieden (24.12.): ja**, wie empfohlen, mit Abgleich gegen Konzept 8.3 (K12). |
| E5 | Größe typischer Welten? | **Entschieden (25.12.), wie empfohlen.** Wunsch des Projektleiters: ein paar Millionen Blöcke (R6). Empfehlung: dabei bleiben und die Makrokarte in zwei Stufen rechnen (K22): grob für die ganze Welt, fein je Region. Der Kartenprototyp beginnt mit 65 536 Blöcken und muss danach 2²² bestehen. Dazu gehört die Frage nach schneller Fortbewegung (K6). |
| E6 | Design-Note für Generator v7 mit Fenstern und Form-Kompatibilität vor Schritt 3? | **Entschieden (25.12.), wie empfohlen.** Ja, als Ergebnis des 2D-Kartenprototyps vor Schritt 2 (K4, K5, K22). Sie klärt auch, wie die feine Stufe an Regionsgrenzen zur groben passt. |
| E7 | Fernsicht und Licht vorziehen? | **Entschieden (25.12.): nein, noch nicht**, vom Projektleiter bestätigt. Das Kriterium war „Bildzeit über 33 ms“; in der letzten Messung lag p95 bei 16,7 ms und das Maximum bei höchstens 33 ms. Licht wird mit den Würfel-Chunks (2c) ohnehin neu gebaut (IMPLEMENTATION.md, K8, K15). |
| E8 | Kommt `docs/minecraft-kritik-und-ideen.md` ins Repo? | **Entschieden (25.12.): ja.** Liegt im Repo, als Eingang ohne Verbindlichkeit (K13). |
| E9 | Wo liegen die Weltdaten nach dem Rust-Umbau? | **Entschieden (25.12.), wie empfohlen.** Empfehlung: in einer WASM-Instanz auf dem Hauptthread, die Worker bekommen wie heute Kopien. Kein geteilter Speicher, keine COOP/COEP-Header (K16). Blockiert 2a. |
| E10 | Gilt ortsabhängige Schwerkraft auch für Statik und Wasser? | **Entschieden (25.12.), wie empfohlen.** Empfehlung: nein, nur für Spieler, Kreaturen und Items. Statik und Wasser behalten ein festes „unten“ (K23). |
| E11 | Woher kommt das Himmelslicht in Würfel-Chunks? | **Entschieden (25.12.), wie empfohlen.** Betrifft nur das Licht, nicht die Form der Welt: Die Chunks bleiben Würfel, ohne Maximalhöhe und mit beliebig vielen Ebenen übereinander. Empfehlung: Schatten von oben wirken nur über eine begrenzte Entfernung und verblassen. Dann hängt das Licht nur von nahen Würfeln ab, und unter hohen Inseln wird es nicht stockdunkel (K21). Blockiert 2a und 2c. |
| E12 | Projektive Ebene streichen? | **Zurückgenommen (26.12.): nein.** Am 25.12. auf Empfehlung gestrichen; der Projektleiter will beide Sonderformen. Torus, Kleinsche Flasche und projektive Ebene bleiben (R2). |
| E13 | Meilenstein „Kleine Welt“ vor Schritt 5 bis 8? | **Entschieden (25.12.), wie empfohlen.** Empfehlung: ja (K24). |

---

## Ist-Stand der Phasen

### Phase 0: Fehlerbehebung

Ziel: Nichts Neues, nur Korrektheit. B1 und B2 ändern die erzeugte Welt und brauchen eine neue Generatorversion.

| Nr. | Problem | Stand |
| --- | --- | --- |
| B1 | Gipfel stehen in einem festen Raster | erledigt: Gipfel streuen über `hash2`, Test in `golden.test.ts` |
| B2 | Verbotene Math-Funktionen im Generator | erledigt: Potenzen und Wurzel ohne `Math.pow`/`Math.hypot`. Die eingefrorene Version 5 (`src/world/legacy/ReliefV5.ts`) bleibt absichtlich unverändert. Prüfumfang siehe K7. |
| B3 | Nur Eichenholz ergibt Bretter | erledigt, Test in `tests/crafting/wood-types.test.ts` |
| B4 | Fallende Blöcke gehen verloren | erledigt, Test in `tests/entities/falling-blocks.test.ts` |
| B5 | Speichern beim Verlassen geht verloren | erledigt: Blöcke und Spielerstand werden beim Verlassen synchron in `localStorage` gesichert (`PendingStore.ts`), Browsertest in `e2e/persistence.e2e.ts` |
| B6 | Hängender Worker | erledigt: Fehler gehen an alle offenen Aufträge, zweiter Versuch, danach Hauptthread |
| B7 | Debug-Zugriff im Produktiv-Build | erledigt, siehe K9 zur Testabdeckung |
| B8 | Zu schwaches Werkzeug ohne Rückmeldung | erledigt, Test in `tests/gameplay/tool-hint.test.ts` |
| B9 | Lesefehler oder unbekanntes Format überschreibt gespeicherte Chunks (K14) | erledigt: dreimal lesen, sonst Chunk sperren (angezeigt, nie verändert oder gespeichert). `tests/persistence/unreadable.test.ts` |
| B10 | Fallende Blöcke und Items in der Welt werden nicht gespeichert (K14) | erledigt: stehen im Spielstand (`loose`), auch Craftingraster und Mauszeiger. `tests/persistence/loose.test.ts` |
| B11 | Kein Schutz vor zwei Tabs und vor Löschen durch den Browser, kein Export (K14) | erledigt: Web-Lock je Welt, `navigator.storage.persist()`, Export und Import im Menü „Welten“. `e2e/datenschutz.e2e.ts` |
| B12 | Browsertests können eine fremde App prüfen; `cargo test` und Abnahme 1c fehlen in der CI (K25) | erledigt: Tests gegen den Build (Modus `e2e`) auf eigenem Port; CI mit Typecheck, `cargo test`, Abnahme 1c |

Abnahme Phase 0: Die Math-Prüfung gilt für alle Generator-Dateien (K7, erledigt). Der Persistenz-Browsertest läuft ohne `test.fail`. Die Browsertests laufen in der Pipeline, aber gegen den Dev-Server (K9).

**Offen bei D4:** Die Fernsicht (`FarTerrain`) nutzt immer die aktuelle Version. Sobald eine künftige Version Gelände ändert, passen Fernsicht und alte Chunks nicht mehr zusammen. Lösung dann: Fernsicht ebenfalls nach Version pro Stück.

### Phase 1: Entscheidungen und Doku

| Nr. | Frage | Stand |
| --- | --- | --- |
| D1 | Gegner im eigenen Stil? | Entschieden (20.12.): eigene Gestaltung. Umsetzung der Gegner offen (Phase 2). |
| D2 | Unbegrenzte oder geschlossene Welt? | Ersetzt durch R2 (geschlossen, je Welt Form). |
| D3 | Länge eines Tages | umgesetzt: 20 Minuten (`DAY_LENGTH_S`). |
| D4 | Alte Welten bei Generator-Updates | umgesetzt: Welt-Index mit Generatorversion je Chunk, eingefrorene Versionen in `GeneratorVersions.ts`, Golden-Test je Version. Offen: Browsertest und Fernsicht (siehe oben). |
| D5 | Blockzustand: Zustandsbits oder IDs | Stufen A bis C umgesetzt (Zustandsbyte, Tür, Treppe). Offen: Statik und Chunk-Format 2 (in RICHTUNG Schritt 5 und 2). |
| D6 | Statik: offene Punkte | offen. Reichweiten sind noch nicht bestätigt. Sand und Kies erst in RICHTUNG Schritt 6 oder später. |
| D7 | Welt-ID getrennt vom Seed | umgesetzt (22.12.), Migration über `topology` im Spielstand. |
| D8 | Umfang des ersten Releases | offen. Mit `Prototyp-01` als Labor-Stand ausliefern (R1). |

**Doku-Punkte aus der alten Phase 1** (README, IMPLEMENTATION, PLAN, DECISIONS, FEATURE-IDEEN): am 25.12. erledigt.

### Phase 2: Release `Prototyp-01`

| Aufgabe | Stand |
| --- | --- |
| Tests in der Pipeline | erledigt (8ba83e5, 85c8fa2). Offen: gegen Build statt Dev-Server (K9). |
| Offener Branch `feat/tueren-icons` | erledigt: in `main` gemergt (PR #11). Der Branch auf `origin` kann nach Sichtung gelöscht werden. |
| Browsertest mit echter Maus | offen |
| Performance auf Referenzhardware | gemessen am 25.12. auf dem Linux-Rechner: p95 hält 60 Hz, einzelne Bilder über 33 ms. Größter Posten ist das Licht. |
| Balancing | offen (Hunger, Gegnerwerte, Tierspawn). Tag-Länge ist entschieden (D3). |
| Friedlich-Schalter | erledigt (7db816a, PR #24) |
| Gestaltung der Gegner (D1) | prüfen, Stand der Gegner siehe `src/entities/Hostiles.ts` |
| Git-Tag `Prototyp-01` | gesetzt auf `b84be4e` (25.12.) |

Abnahme: Die Abnahmekriterien des MVP aus [PLAN.md](../PLAN.md) sind auf Referenzhardware geprüft, und die Pipeline testet vor dem Deploy.

### Phase 3: Engine-Fundament (durch RICHTUNG ersetzt)

Die Punkte der alten Phase 3 sind in RICHTUNG so verteilt:

| Alte Phase 3 | Neuer Ort |
| --- | --- |
| Command-Schicht vollständig (A1) | Schritt 1c (neu) |
| Feste Ticks (A3) | Schritt 1c (neu), Voraussetzung für Schritt 6 |
| Zentrale Zufallsquelle (A3) | Schritt 1c (neu) |
| Stabile Entity-IDs (A3) | Schritt 1c (neu) |
| Zustandsbyte je Zelle (D5) | Schritt 5 (Stufe A bis C bereits umgesetzt) |
| Chunk-Format 2 mit Lauflängen | Schritt 2 (Teilschritt 2a) |
| Speicher begrenzen | Schritt 1c (neu) |
| Welt-ID getrennt vom Seed (D7) | umgesetzt |
| Höhenabschnitte | durch Würfel-Chunks (Schritt 2) ersetzt |
| Licht im Worker, inkrementell | Schritt 2c |
| Fernsicht im Worker | Schritt 4 oder früher nach E7 |
| Keine Vollscans pro Frame | Schritt 1c oder 2 |
| Statik: Zahlenschlüssel, verteilte Gruppen | Schritt 2d |

**Abnahme Phase 3 bleibt gültig als Ziel:** gleiche Commands ergeben auf zwei Instanzen denselben Weltzustand; alte Spielstände werden nicht mehr geladen (R4). Keine Frames über 33 ms bei Sichtweite 10 auf Referenzhardware.

### Phase 4 bis 7: ruhen

Bauen (Phase 4), lebendige Welt (Phase 5), Abenteuer (Phase 6) und Koop (Phase 7) ruhen, bis das Weltmodell steht (R1). Die Inhalte bleiben in [FEATURE-IDEEN.md](../FEATURE-IDEEN.md). Phase 5 (Wasser) hängt an Schritt 1c und Schritt 6 von RICHTUNG. Koop hängt an Schritt 1c und an der deterministischen Statik (K2, D6).

---

## Später: Ideen aus der Vision

Nicht eingeplant, aber die Roadmap hält die Türen offen:

| Idee | Was heute schon darauf hinarbeitet |
| --- | --- |
| Würfelförmige Chunks, schwebende Inseln, tiefe Ökosysteme | Schritt 2 und 7 (RICHTUNG) |
| 3D-Rauschen statt Höhenkarte, Biome aus Parametern | Eingefrorene Generatoren je Version (D4) erlauben einen neuen Generator, ohne alte Welten zu brechen. |
| Surface Nets als weiche Darstellung (A2, Option B) | Das Gitter bleibt die Wahrheit. Die Darstellung ist eine eigene Schicht (Schritt 4). |
| Sub-Voxel, Crafting aus Handlungen | Zustandsbyte und Commands. Füllstand in Schritt 5. |

## Kritische Abhängigkeiten

- B9 (Lesefehler): erledigt, gilt auch für den Formatwechsel in 2a.
- Messung (K15) vor Schritt 2: liegt vom 25.12. vor, nach jedem Teilschritt mit `npm run messung` wiederholen.
- E9 und E11 vor 2a, weil sie Datenmodell und Format bestimmen. E4 ist entschieden und fließt in 2a ein.
- E5 (Weltgröße) vor dem Kartenprototyp, der Prototyp (E6) vor Schritt 2 und 3, mit Form-Kompatibilität (K5).
- K17 und K18 vor Schritt 3.
- E10 (Schwerkraft) vor 2d und Schritt 6.
- Schritt 1c vor Wasser (Schritt 6) und Koop; der Rest aus K19 spätestens vor Koop.
- Fernsicht im Worker (K8) spätestens vor Schritt 4, oder früher, wenn die Messung es zeigt.
