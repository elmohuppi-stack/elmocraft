# Roadmap: Fehlerbehebung und Weiterentwicklung

Stand: 24.12.2026, Code auf `main` (3ea1460, PR #35). Ersetzt die Fassung vom 20.12.2026. Grundlage ist eine Durchsicht von Code, Workflows und Doku sowie das Weltkonzept (22.12.). Die Tests wurden in dieser Durchsicht nicht neu ausgeführt; die Aussagen zum Stand stammen aus Code und Git-Verlauf.

> **Hinweis:** Die Richtung steht in [RICHTUNG.md](RICHTUNG.md) (Labor, Rust-Kern, Torus, Schritte 0 bis 8). Diese Roadmap legt die **Reihenfolge** fest und führt die **Befunde** auf, die vor dem Umbau zu klären sind. Die Phasen 3 bis 7 der alten Fassung sind durch RICHTUNG ersetzt, siehe Abschnitt „Phase 3“.

Die Roadmap ersetzt nicht [PLAN.md](PLAN.md) und [FEATURE-IDEEN.md](FEATURE-IDEEN.md). Die Aufwände sind grobe Schätzungen für einen Entwickler mit KI-Unterstützung, keine Zusage.

## Leitlinien für die Reihenfolge

1. **Fehler vor Features.** Was die Welt sichtbar falsch erzeugt oder Fortschritt blockiert, kommt zuerst.
2. **Formatänderungen bündeln.** Generatorversion und Chunk-Format ändern sich möglichst selten. *Stand 24.12.:* Die RICHTUNG-Schritte ändern das Format in Schritt 2, 3 und 5. Dank R4 („neu anfangen“) gibt es keine Migration, aber jeder Wechsel verwirft den Stand. Siehe K11.
3. **Fundament vor Systemen.** Wasser, Landwirtschaft und Koop brauchen feste Ticks, eine zentrale Zufallsquelle und eine vollständige Command-Schicht. Diese stehen heute in keinem Schritt von RICHTUNG. Siehe K2 und Schritt 1c.
4. **Doku folgt dem Code im selben PR.**
5. **Abnahme vor Status (neu).** Ein Schritt gilt erst als umgesetzt, wenn seine Abnahme erfüllt ist. Wird eine Abnahme verschoben, bleibt der Schritt „teilweise“, und die Abnahme steht weiter da. Siehe K1.

## Übersicht

| Bereich | Inhalt | Stand 24.12.2026 |
| --- | --- | --- |
| 0 | Fehlerbehebung | Fast vollständig. Offen: Spielerstand beim Verlassen (B5). |
| 1 | Entscheidungen und Doku | D1 bis D8 zum größten Teil entschieden. Doku teilweise veraltet, siehe „Ist-Stand“. |
| 2 | Release `Prototyp-01` | Tests laufen in der Pipeline. Git-Tag `Prototyp-01` gesetzt (auf `main`, Commit `b84be4e`). Offen: Browsertest mit Maus, Messung, Balancing. |
| 3 | Engine-Fundament | Durch RICHTUNG ersetzt. Fehlende Punkte kommen als Schritt 1c. |
| 4 bis 7 | Bauen, lebendige Welt, Abenteuer, Koop | Ruhen, bis das Weltmodell steht (R1). |
| Labor | RICHTUNG Schritte 0 bis 8 | Schritt 1c umgesetzt, Abnahme erfüllt bis auf die Bildzeit (Abnahme 25.12., siehe Schritt 6). Schritt 0 im Browser geprüft (Kern läuft im Worker, Probe gegen `kern/golden.txt`), Kern noch ohne Anbindung an Generator oder Meshing. Schritt 1 und 1b umgesetzt, Abnahme der Naht offen. 2 bis 8 offen. |

---

## Befunde vom 24.12.2026

### Ist-Stand, der in der alten Roadmap falsch oder veraltet stand

- **Tests vor dem Deploy:** umgesetzt (8ba83e5, 85c8fa2). `deploy.yml` und `tests.yml` führen `npm test` und die Persistenz-Browsertests aus. Phase 2 nennt das noch als offen.
- **B2 (Math-Funktionen):** erledigt. Die Abnahme von Phase 0 nennt es noch offen.
- **Sichtweite:** Code und Roadmap: 4 bis 12. Die README sagt 2 bis 12.
- **README:** „Noch nicht enthalten: Speichern, Gegner, Menüs“ stimmt nicht mehr. Persistenz (Sprint 7), Hauptmenü und Gegner (Sprint 9) sind da.
- **DECISIONS.md:** Die Kopfzeile „Umgesetzt ist noch nichts“ ist falsch.
- **Testzahlen:** Roadmap nennt 221, RICHTUNG 342. Per grep stehen 64 Testdateien mit etwa 315 `it(`-Blöcken im Repo (nicht ausgeführt).
- **Autosave:** Code 2 s (`AUTOSAVE_SECONDS`), PLAN nennt 30 s.
- **Git-Tag `Prototyp-01`:** gesetzt auf `main`, Commit `b84be4e` (RICHTUNG R4 und Phase 2). Git erlaubt keine Leerzeichen im Tag-Namen.
- **`window.game` nur im Dev-Server (B7):** umgesetzt, aber die Browsertests laufen selbst gegen den Dev-Server, siehe K9.

### Kritik

Schweregrad: **hoch** = blockiert den nächsten großen Schritt oder täuscht den Fortschritt vor. **mittel** = wird später teuer oder ist ein Risiko. **niedrig** = Hygiene.

**K1 Abnahmen wurden verschoben statt erfüllt (hoch).**
- *Schritt 0:* Die Abnahme „dieselben Werte im Browser“ ist nicht erfüllt. `kern/` wird aus `src/` nicht importiert, nur aus den Tests. Die `.wasm` in `public/kern/` wird vom Spiel nicht geladen. RICHTUNG sagt aber „läuft im Browser als WebAssembly in den bestehenden Workern“.
- *Schritt 1:* Die Abnahme „ohne Naht und ohne Zittern“ wurde gestrichen, weil die Naht sichtbar ist. Der Test wandert in Schritt 3.
- *Folge:* „umgesetzt“ überschätzt den Stand. Die Abnahme ist der Maßstab, deshalb gilt Leitlinie 5.
- *Vorschlag:* Schritt 0 auf „teilweise“, Schritt 1 auf „teilweise, Naht offen“. Die Abnahmen bleiben stehen.

**K2 Das Fundament fehlt in der Schrittliste (hoch).**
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

**K7 Das Mathematik-Verbot greift zu eng (mittel).**
- `tests/world/golden.test.ts` prüft nur fünf feste Dateien. Abhängigkeiten wie `Torus.ts` werden nicht geprüft. Die Liste sollte aus dem Importgraphen des Generators kommen.
- Ab Schritt 2 wird der Kern in Rust geschrieben. Das Verbot für `sin`, `cos`, `powf` und Ähnliches gilt dort ebenfalls, und es gibt dafür keinen Test.
- *Vorschlag:* Prüfung aus dem Importgraphen; ab Schritt 2 eine Prüfung im Kern (`kern/src`).

**K8 Die Fernsicht läuft auf dem Hauptthread (mittel).**
- `FarTerrain.ts` (Zeile 190) ruft `columnInfo` direkt auf. Die Roadmap nennt über 1000 Aufrufe je Stück. Die Verlagerung in den Worker steht erst in RICHTUNG Schritt 4.
- Ob das die Bildrate heute kostet, ist nicht gemessen. Das Abnahmekriterium „keine Frames über 33 ms bei Sichtweite 10“ ist nicht geprüft.
- *Vorschlag:* erst messen (E7). Zeigt die Messung über 33 ms, wird die Verlagerung vorgezogen.

**K9 Die Tests prüfen nicht das, was ausgeliefert wird (mittel).**
- `playwright.config.ts` startet `npx vite`, also den Dev-Server. Der Produktions-Build wird nicht getestet, und B7 (kein `window.game` im Build) ebenso wenig.
- Der Testjob führt kein `tsc --noEmit` aus. `npm test` ist Vitest. Ob der externe Deploy-Workflow (`elmohuppi-stack/deploy-workflow`, auf einen SHA gepinnt) den Build startet, steht nicht in diesem Repo.
- Ein Push auf `main` geht nach den Tests direkt live. Der Test mit echter Maus (Phase 2) fehlt.
- *Vorschlag:* Browsertests gegen `vite build` und `vite preview`; `tsc --noEmit` in den Testjob; Maus-Test als manueller Schritt dokumentieren.

**K10 Die eingecheckte `.wasm` wird nicht geprüft (niedrig bis mittel).**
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

## Vorgeschlagene Reihenfolge

Die Reihenfolge verbindet die Befunde mit den Schritten von RICHTUNG. Sie ist ein Vorschlag, noch nicht beschlossen.

**Vor dem Code (Doku und Entscheidungen):**

1. Diese Roadmap, RICHTUNG, PLAN, DECISIONS, FEATURE-IDEEN und README angleichen. Veraltete Dokumente bekommen einen Kopfhinweis mit Verweis auf die Quelle.
2. Entscheidungen E1 bis E8 treffen. E1 bis E4 blockieren alles Weitere.

**Dann im Code:**

3. **Schritt 0 abschließen:** erledigt (E1, Branch `feat/kern-im-worker`): Kern im Worker geladen, Browser-Probe gegen Golden-Werte (`e2e/kern.e2e.ts`). Offen: CI-Prüfung der `.wasm` (K10).
4. **Schritt 1 Abnahme:** Naht-Test, soweit ohne periodisches Gelände möglich, und Messung der Fernsicht (K8).
5. **Testinfrastruktur (K7, K9):** Browsertests gegen den Build, `tsc` im Testjob, Math-Prüfung aus dem Importgraphen.
6. **Schritt 1c (neu) Fundament:** feste Ticks mit Budget, zentrale Zufallsquelle, Command-Schicht vollständig, stabile Entity-IDs, Speicher begrenzen (Chunks nur bei Bedarf aus IndexedDB laden) (K2).
   **Abnahme 1c (25.12.):** `tests/world/abnahme-1c.test.ts` prüft vier Zusagen: gleiche Commands und Seed ergeben denselben Zustand; ein Bild holt höchstens 5 Ticks nach; Öfen werden nur aus der Command-Schicht getickt; der Speicher hält keine Chunks, die schon auf dem Datenträger liegen. `e2e/abnahme-1c.e2e.ts` läuft 60 Sekunden mit Blockänderungen und Speichern: nach jedem Speichern 0 Chunks im Speicher, keine Seitenfehler. **Offen:** Bildzeit. Gemessen in der Headless-Umgebung (Software-GL): p95 133 ms, max 283 ms. Die 33-ms-Grenze gilt nur auf Referenzhardware und ist hier nicht geprüft.
   *Stand 24.12. (Branch `feat/fundament-1c`):* umgesetzt: feste Ticks (20/s) für Tageszeit, Überleben, fallende Blöcke und Öfen; zentrale Zufallsquelle `worldRng` mit gespeichertem Zustand (Spielstand `rngState`), alle Simulations-Zufälle darauf umgestellt; stabile Entity-IDs für Tiere, Gegner, Items in der Welt und fallende Blöcke. Körper (Tiere, Gegner, Items) laufen im Tick, ihre Darstellung wird pro Bild zwischen den Ticks interpoliert (`VoxelBody.renderPos`, Naht des Torus eingeschlossen). Command-Schicht für Block-Entities: `ensureEntity`, `setSlot` und `tickFurnace` sind Commands. Klicks in Truhe und Ofen rechnen auf einer Kopie, die Unterschiede gehen als `setSlot`-Commands an die Welt. Speicher begrenzt: Beim Laden wird nur die Liste der veränderten Chunks gelesen. Ein Chunk wird beim Betreten aus IndexedDB geholt und beim Entladen verworfen, wenn sein Stand dort liegt. Nach dem Schreiben verlassen veränderte Chunks den Arbeitsspeicher. Chunks, die während des Schreibens entladen werden, bleiben bis zum Erfolg im Speicher. *Messung (25.12., drei Minuten, ein verändert Block pro Sekunde, Flug im Kreis):* auf `main` steigen die im Speicher gehaltenen Chunks auf 98 und wachsen weiter, auf dem Branch bleiben sie bei 0. Der JS-Heap liegt in beiden Fällen bei 7 bis 8 MB. Nicht gemessen: Stunden-Läufe. Die Spielerphysik läuft im Tick, die Kamera folgt der interpolierten Position (`renderPos`). Mausblick und Eingaben bleiben pro Bild. Kosmetik (Partikel, Geräusche, Musik) bleibt bei `Math.random`.
7. **Tag `Prototyp-01`** auf dem dann aktuellen `main` setzen, bevor das Format wechselt (R4, Phase 2). *Erledigt (25.12.):* gesetzt auf `b84be4e`.
8. **Schritt 2a bis 2d** Würfel-Chunks in Teilschritten, R5 vorher gemessen (K3).
9. **Design-Note Generator v7** vor Schritt 3 (K4, K5, E6).
10. **Schritt 3 bis 8** nach RICHTUNG, jeweils mit Abnahme.

---

## Offene Entscheidungen

| Nr. | Frage | Empfehlung |
| --- | --- | --- |
| E1 | Kern in den Worker verdrahten und Schritt 0 abschließen, oder den Text von RICHTUNG an den Stand anpassen? | **Entschieden (24.12.): verdrahten**, wie empfohlen. |
| E2 | Schritt 1c (Ticks, Zufall, Commands, Entity-IDs, Speicher) vor Schritt 2 einfügen? | **Entschieden (24.12.): ja**, wie empfohlen (K2). |
| E3 | Schritt 2 in Teilschritte 2a bis 2d zerlegen? | **Entschieden (24.12.): ja**, wie empfohlen (K3). |
| E4 | Persistenzmodell: Chunk-Ebene als Delta beibehalten, Zeitstempel je Region und Anomalie-Ablage reservieren? | **Entschieden (24.12.): ja**, wie empfohlen, mit Abgleich gegen Konzept 8.3 (K12). |
| E5 | Richtwert für die Größe typischer Welten und Fortbewegung? | 20 000 bis 200 000 Blöcke je Richtung als Startwert (K6). |
| E6 | Design-Note für Generator v7 mit Fenstern und Form-Kompatibilität vor Schritt 3? | Ja, vor Schritt 3 schreiben (K4, K5). |
| E7 | Fernsicht vorziehen? | Erst messen, dann entscheiden (K8). |
| E8 | Kommt `docs/minecraft-kritik-und-ideen.md` ins Repo? | Entscheidung des Projektleiters. |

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
| B5 | Speichern beim Verlassen geht verloren | **teilweise:** Blöcke werden beim Verlassen synchron in `localStorage` gesichert (`PendingStore.ts`). **Offen:** Spielerstand (Position, Inventar) wird nur im 2-s-Autosave gesichert. |
| B6 | Hängender Worker | erledigt: Fehler gehen an alle offenen Aufträge, zweiter Versuch, danach Hauptthread |
| B7 | Debug-Zugriff im Produktiv-Build | erledigt, siehe K9 zur Testabdeckung |
| B8 | Zu schwaches Werkzeug ohne Rückmeldung | erledigt, Test in `tests/gameplay/tool-hint.test.ts` |

Abnahme Phase 0: Die Math-Prüfung gilt für alle Generator-Dateien (K7, offen). Der Persistenz-Browsertest läuft ohne `test.fail`. Die Browsertests laufen in der Pipeline, aber gegen den Dev-Server (K9).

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

**Doku-Punkte aus der alten Phase 1**, Stand: README (Status, Sichtweite, Steuerung), IMPLEMENTATION, PLAN (Sprint-Status), DECISIONS (Kopfzeile, D1 bis D8), FEATURE-IDEEN (Statusspalte). **Alle offen.** Siehe Befunde.

### Phase 2: Release `Prototyp-01`

| Aufgabe | Stand |
| --- | --- |
| Tests in der Pipeline | erledigt (8ba83e5, 85c8fa2). Offen: gegen Build statt Dev-Server (K9). |
| Offener Branch `feat/tueren-icons` | erledigt: in `main` gemergt (PR #11). Der Branch auf `origin` kann nach Sichtung gelöscht werden. |
| Browsertest mit echter Maus | offen |
| Performance auf Referenzhardware | offen (MacBook Air M2). Zusätzlich K8. |
| Balancing | offen (Hunger, Gegnerwerte, Tierspawn). Tag-Länge ist entschieden (D3). |
| Friedlich-Schalter | erledigt (7db816a, PR #24) |
| Gestaltung der Gegner (D1) | prüfen, Stand der Gegner siehe `src/entities/Hostiles.ts` |
| Git-Tag `Prototyp-01` | gesetzt auf `b84be4e` (siehe Reihenfolge, Punkt 7) |

Abnahme: Die Abnahmekriterien des MVP aus [PLAN.md](PLAN.md) sind auf Referenzhardware geprüft, und die Pipeline testet vor dem Deploy.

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

Bauen (Phase 4), lebendige Welt (Phase 5), Abenteuer (Phase 6) und Koop (Phase 7) ruhen, bis das Weltmodell steht (R1). Die Inhalte bleiben in [FEATURE-IDEEN.md](FEATURE-IDEEN.md). Phase 5 (Wasser) hängt an Schritt 1c und Schritt 6 von RICHTUNG. Koop hängt an Schritt 1c und an der deterministischen Statik (K2, D6).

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

- E1 (Kern verdrahtet) vor Schritt 2. Ohne Browser-Lauf fehlt die Vergleichsbasis.
- Schritt 1c (Ticks, Zufall, Commands) vor Schritt 2 und vor Wasser (Schritt 6) und Koop.
- Design-Note Generator v7 (E6) vor Schritt 3, mit Form-Kompatibilität (K5).
- Persistenzmodell (E4) vor Schritt 2, weil das Format dort wechselt.
- Richtwert für Welt-Größe (E5) vor der Abnahme von Schritt 1b.
- Fernsicht im Worker (K8) spätestens vor Schritt 4, oder früher, wenn die Messung es zeigt.
