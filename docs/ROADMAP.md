# Roadmap: Fehlerbehebung und Weiterentwicklung

Stand: 20.12.2026, Code auf `main` (146afea). Grundlage ist eine Durchsicht von Code und Doku. Alle 221 Unit-Tests und der Typecheck laufen grün. Trotzdem gibt es Fehler, die die Tests nicht abdecken, und Stellen, an denen Doku und Code auseinanderlaufen.

> **Hinweis (20.12.2026):** Die Richtung hat sich geändert, siehe [RICHTUNG.md](RICHTUNG.md). Phase 0 und 1 werden abgeschlossen, Phase 2 wird zum Markieren und Ausliefern von „Prototyp 01“. Phase 3 geht in den Schritten von RICHTUNG.md auf, Phase 4 bis 7 ruhen.

Die Roadmap ersetzt nicht [PLAN.md](PLAN.md) und [FEATURE-IDEEN.md](FEATURE-IDEEN.md), sondern legt die Reihenfolge fest: erst Fehler, dann Entscheidungen und Doku, dann das Release, dann das Fundament für die großen Features, dann die Inhalte. Die Aufwände sind grobe Schätzungen für einen Entwickler mit KI-Unterstützung, keine Zusage.

## Leitlinien für die Reihenfolge

1. **Fehler vor Features.** Was die Welt sichtbar falsch erzeugt oder Fortschritt blockiert, kommt zuerst.
2. **Formatänderungen bündeln.** Generatorversion und Chunk-Format ändern sich jeweils höchstens einmal pro Phase, damit Spielstände nicht mehrfach migriert werden.
3. **Fundament vor Systemen.** Wasser, Landwirtschaft und Koop brauchen Ticks, zentrale Zufallsquelle und eine vollständige Command-Schicht. Diese kommen vorher, sonst hängen neue Systeme wieder direkt an der Welt.
4. **Doku folgt dem Code im selben PR.** Jede Phase endet mit aktueller Doku.

## Übersicht

| Phase | Inhalt | Ergebnis | Aufwand (grob) |
| --- | --- | --- | --- |
| 0 | Fehlerbehebung | Welt und Fortschritt sind korrekt | 1 Woche |
| 1 | Entscheidungen und Doku | Doku beschreibt den Ist-Stand, offene Widersprüche sind entschieden | 2–3 Tage |
| 2 | Release (Sprint 8) | Erste Veröffentlichung, Tests in der Pipeline | 1 Woche |
| 3 | Engine-Fundament (Sprint 11a) | Ticks, Zufall, Commands, Blockzustand, Performance | 3–4 Wochen |
| 4 | Bauen (Sprint 11) | Bauwerke wirken wohnlich und lesbar | 2–3 Wochen |
| 5 | Lebendige Welt (Sprint 12) | Wasser, Landwirtschaft, Wetter, geführter Einstieg | 3–4 Wochen |
| 6 | Abenteuer (Sprint 13) | Strukturen und Vorkommen machen Erkunden lohnend | 3–4 Wochen |
| 7 | Koop (F20) | Gemeinsam im Browser spielen | 4–8 Wochen |
| später | Ideen aus der Vision | Forschungsthemen, nicht eingeplant | – |

---

## Phase 0: Fehlerbehebung

Ziel: Nichts Neues, nur Korrektheit. B1 und B2 ändern die erzeugte Welt und brauchen deshalb eine neue Generatorversion. Die ist erst zusammen mit der Regel für alte Welten (D4) sicher, siehe unten.

**Stand:** B3 bis B8 committet auf `fix/phase-0` (6c69169). B1 und B2 umgesetzt auf `feat/generator-index`, zusammen mit der D4-Regel (siehe unten). Generatorversion 6.

| Nr. | Problem | Behebung | Aufwand |
| --- | --- | --- | --- |
| B1 | **Gipfel stehen in einem festen Raster.** `hash2` liefert schon 0 bis 1, `Relief.ts` rechnet aber `(hash2(...) >>> 0) / 4294967296`. Jeder Zufallswert wird 0: In jeder 340er-Zelle steht ein Gipfel, alle gleich groß an derselben Stelle. | `hash2` direkt verwenden. Test, der prüft, dass Gipfel nur in einem Teil der Zellen und an verschiedenen Stellen liegen. | 0,5 Tage |
| B2 | **Verbotene Math-Funktionen im Generator.** `Relief.ts` nutzt `Math.pow` und `Math.hypot`. Der Test prüft nur drei Dateien. | Test auf alle Dateien ausdehnen, die der Generator importiert (mindestens `Relief.ts`). `hypot` durch `Math.sqrt(dx*dx + dz*dz)` ersetzen (`sqrt` ist exakt gerundet). Gebrochene Potenzen durch ganzzahlige oder ein Polynom ersetzen. | 0,5–1 Tag |
| B3 | **Nur Eichenholz ergibt Bretter.** Birke, Fichte und Palme haben kein Rezept. Wer in Wüste oder Nadelwald startet, kommt nicht weiter. | Rezepte für alle Stämme aus `TREE_WOOD`; Brennwert ebenso. Test: jede Holzart ergibt Bretter. | 0,5 Tage |
| B4 | **Fallende Blöcke gehen verloren.** `FallingBlocks.hasChunk` prüft `blocks !== undefined`, ein Chunk im Aufbau hat aber `null`. Der Block fällt durch und wird nie gesetzt. Beim Landen werden Fackeln und Wasser ohne Drop überschrieben. | Prüfung auf `state === 'ready'`. Nicht massive Blöcke in der Landezelle fallen als Item heraus. | 0,5 Tage |
| B5 | **Speichern beim Verlassen geht verloren** (bekannt, `test.fail`). | Zusätzlich speichern, kurz nachdem sich etwas geändert hat (z. B. 2 s nach der letzten Änderung). Spielerstand zusätzlich synchron in `localStorage` sichern und beim Laden den neueren Stand nehmen. `test.fail` entfernen. | 1–2 Tage |
| B6 | **Hängender Worker.** `WorkerPool` hat kein `onerror`. Ein Fehler im Worker belegt den Platz für immer, der Chunk bleibt in „generating“. | Fehler fangen, Platz freigeben, Auftrag einmal wiederholen, sonst melden. | 0,5 Tage |
| B7 | **Debug-Zugriff im Produktiv-Build.** `window.__game` wird immer gesetzt, laut Kommentar nur im Dev-Server. | Nur bei `import.meta.env.DEV` setzen (die Browsertests laufen gegen den Dev-Server). | 0,1 Tage |
| B8 | **Zu schwaches Werkzeug ohne Rückmeldung** (Abnahme von F17). | Meldung beim Abbau ohne Drop, die das nötige Werkzeug nennt. | 0,5 Tage |

Abnahme Phase 0: Math-Verbot gilt für alle Generator-Dateien (B2, offen), Persistenz-Browsertest ohne `test.fail` (B5, erledigt, siehe unten), alle Holzarten nutzbar (B3, erledigt).

**Umsetzungsstand im Einzelnen:**

- **Offen bei D4:** Die Fernsicht (`FarTerrain`) nutzt immer die aktuelle Version. Sobald eine künftige Version Gelände ändert, passen Fernsicht und alte Chunks nicht mehr zusammen. Heute gibt es im Index nur Version 6 und die Fernsicht nutzt ebenfalls 6, also ist alles konsistent. Erst eine künftige Version 7, die Gelände ändert, bringt Nähte zwischen Fernsicht und alten Chunks. Lösung dann: Fernsicht ebenfalls nach Version pro Stück.
- **Frozen Code und Browser:** Die eingefrorene Version 5 nutzt noch `Math.pow` und `Math.hypot`. Das ist bewusst so, damit Welten, die mit ihr entstanden sind, genau gleich bleiben. Auf Browsern, die anders runden, kann es für Version 5 an Stellen abweichen. Das war der Grund für B2 (Phase 0).
- **B3 erledigt:** Rezepte für Birke, Fichte und Palme, Brennzeit im Ofen. Tests in `tests/crafting/wood-types.test.ts`.
- **B4 erledigt:** Ein Chunk im Aufbau zählt nicht mehr als geladen; eine verdrängte Fackel fällt als Item heraus. Tests in `tests/entities/falling-blocks.test.ts`.
- **B1 und B2 erledigt (feat/generator-index):** Gipfel streuen über `hash2`; Potenzen und Wurzel ohne `Math.pow`/`Math.hypot`. Die alte Fassung bleibt als eingefrorene Version 5 (`src/world/legacy/ReliefV5.ts`).
- **B5 erledigt (fix/persistenz-verlassen):** Beim Verlassen der Seite (pagehide, visibilitychange) werden die veränderten Chunks synchron in `localStorage` gesichert (`src/persistence/PendingStore.ts`). Beim Laden sind sie neuer als die Datenbank und werden eingespielt, nach dem nächsten erfolgreichen Speichern wird der Zwischenspeicher gelöscht. Der Autosave bleibt bei 2 s. **Offen:** Der Spielerstand (Position, Inventar) wird beim Verlassen nicht synchron gesichert, dort gilt weiter der Autosave mit höchstens 2 s Verlust. Der Browsertest „Verlassen der Seite“ ist ohne `test.fail` grün. Tests: `tests/persistence/pending-store.test.ts`.
- **B6 erledigt:** Der Worker-Pool meldet Fehler an alle offenen Aufträge. Chunks werden zweimal neu eingereiht, danach im Hauptthread erzeugt. Meshing hat drei Versuche. Tests in `tests/meshing/worker-pool.test.ts`.
- **B7 erledigt:** `window.game` nur im Dev-Server; die Browsertests nutzen jetzt `window.game`.
- **B8 erledigt:** Beim Anfang eines Abbaus mit zu schwachem Werkzeug steht die benötigte Stufe im Hinweis, z. B. „Eisenerz braucht eine Stein-Spitzhacke“. Tests in `tests/gameplay/tool-hint.test.ts`.
- **Nicht ausgeführt:** Die Browsertests (Playwright). Auf diesem Rechner fehlt Chromium, nur Firefox ist installiert. Der Produktions-Build läuft durch, und im Dev-Server spawnt die Welt ohne Konsolenfehler.

---

## Phase 1: Entscheidungen und Doku

Mehrere Widersprüche lassen sich nicht im Code lösen, sondern brauchen eine Entscheidung. Sie gehören als Abschnitt in [DECISIONS.md](DECISIONS.md).

| Nr. | Frage | Widerspruch | Empfehlung |
| --- | --- | --- | --- |
| D1 | Gegner im eigenen Stil? | **Entschieden (20.12.):** Ja, umbenennen und neu gestalten. Keine Nachbauten von Form, Angriffsstil oder Figuren aus Minecraft. Die Monsterideen sind eigene Entwürfe des Projektleiters und kommen vor Phase 2 in die Doku. Die Technik (Spawn, Verfolgung, Schaden) bleibt. Gegner werden nicht gespeichert, also gibt es keine Migration. |
| D2 | Unbegrenzte oder geschlossene Welt? | **Entschieden (20.12., präzisiert 22.12.):** Geschlossen. Die erste Form ist der Torus, mit eigenem Umfang je Welt in X und Z. Y bleibt offen. Siehe [RICHTUNG.md](RICHTUNG.md), R2 und R6. | – |
| D3 | Länge eines Tages | **Entschieden (22.12.):** 20 Minuten, wie in der Vision. Code: `DAY_LENGTH_S` in `src/world/DayCycle.ts`, eine Stelle. Gespeichert wird nur der Bruchteil des Tages, eine Änderung ist also ohne Migration möglich. |
| D4 | Was passiert mit alten Welten bei Generator-Updates? | **Entschieden (20.12.):** Wie bei Minecraft. Gelände, das ab einem Update geladen wurde, bleibt für immer so, auch wenn es unverändert ist. Erst danach ändert sich der Generator für noch nie geladene Bereiche. **Umsetzung:** Der Welt-Index speichert je Chunk die Generatorversion, sobald er zum ersten Mal erzeugt wird (eine kleine Zahl, kein Blockdatensatz). Beim Wiederladen wird der Chunk mit genau dieser Version erzeugt. Dafür bleiben alle veröffentlichten Generatoren als eingefrorene Kopien im Code, und der Golden-Test prüft jede Version. Alte Welten haben keinen Index: Was vor dem Update geladen war, lässt sich nicht mehr feststellen. Dort ändert sich das Gelände also ab dem Update. **Umgesetzt (feat/generator-index):** `World.markGenerated` und `generatedVersion`, Speicherung in einer eigenen IndexedDB-Ablage `generated` (Datenbank Version 2, alte Spielstände bleiben), eingefrorene Versionen in `src/world/GeneratorVersions.ts`, Golden-Test je Version. Der Index braucht keine Blöcke, nur eine Zahl je Chunk. Der Browser-Test „Verlassen der Seite“ und die Fernsicht bleiben offen, siehe unten. |
| D5 | Blockzustand: Zustandsbits oder eigene IDs? | **Empfehlung: Zustandsbyte je Zelle, ja.** Begründung: Tür (Ausrichtung, offen/zu, Hälfte), Zaun (Verbindung zu vier Nachbarn, 16 Varianten), Pflanzen (Wachstumsstufe) und Treppen ergäben als eigene IDs 16 bis 64 Blöcke je Material. Ein Byte mit Ausrichtung (2 Bit), offen/zu (1), Hälfte (1), Verbindungen (4) und Wachstum (3, wenn nötig) deckt das ab. Die Block-ID bleibt klein, neue Varianten brauchen keine ID mehr. Kosten: Mesher, Kollision und Auswahl lesen ein weiteres Feld, und ein Chunk braucht 64 KB mehr im Speicher (unkomprimiert, mit Kompression klein). Umsetzung mit Chunk-Format 2 in Phase 3, nicht vorher, weil heute nur Treppe und Tür betroffen sind und die bestehenden IDs funktionieren. |
| D6 | Statik: offene Punkte | Reichweiten sind „zur Bestätigung“. Stufe, Treppe und Tür tragen wie volle Blöcke, laut F21 sollen sie nicht. Ungeladene Nachbarn gelten als Anker. | Reichweiten bestätigen. Flag „trägt“ je Form. Grenz-Chunks beim Laden nachprüfen. Sand und Kies im Gelände erst in Phase 5 einstürzen lassen. |
| D7 | Welt = Seed? | Eine Welt je Seed. Derselbe Seed lässt sich nicht als zweite Welt (z. B. kreativ) anlegen. | **Umgesetzt (22.12.):** Welt-ID getrennt vom Seed. Neue Welt: ID aus Name und Zufallsteil (`makeWorldId`), Seed ist eine eigene Eingabe, der Name ist nur Anzeige. Ältere Welten haben keinen Seed im Spielstand; dann ist die Welt-ID der Seed, und das Gelände bleibt gleich. Die Seed-Funktion (FNV-1a) bleibt unverändert. |
| D8 | Umfang des ersten Releases | PLAN: strikte MVP-Grenze. Tatsächlich sind Sprint 9, 10 und Teile von 11 fertig, Sprint 8 ist offen. | Mit dem jetzigen Umfang veröffentlichen. Neue Features erst nach dem Release, außer der Friedlich-Schalter. |

**Doku aktualisieren:**

- README: Status, Inhalt, Sichtweite (4–12, nicht 2–12), Steuerung (Q, H, F3).
- IMPLEMENTATION: Höhe 256, Generatorversion, Blocktypen, Speicherbedarf je Chunk, Fernsicht, Geländeformen, Tiere und Gegner, Statik, Formen.
- PLAN: Sprint-Status, Playwright ist eingerichtet.
- DECISIONS: Kopfzeile „Umgesetzt ist noch nichts“ entfernen, D1 bis D8 ergänzen.
- FEATURE-IDEEN: Statusspalte in der Übersicht; F18 ohne den alten Stand (512 Blöcke, Lastrechnung in Sprint 11).

---

## Phase 2: Release (Sprint 8)

| Aufgabe | Inhalt |
| --- | --- |
| Tests in der Pipeline | Der Deploy-Workflow baut nur, die Tests laufen nicht. Vor dem Deploy `npm test` und die Browsertests ausführen; bei Fehlern nicht ausliefern. |
| Offener Branch | `feat/tueren-icons` (Tür über zwei Blöcke, Icons für alle Items) prüfen. Die Icons übernehmen. Die Tür nur übernehmen, wenn sie mit D5 vereinbar ist, sonst in Phase 3 neu auf Zustandsbits. |
| Browsertest mit echter Maus | Pointer Lock, Steuerung, volles Inventar im Spiel (laut IMPLEMENTATION ungeprüft). |
| Performance auf Referenzhardware | MacBook Air M2, Sichtweite 6 und 10, Bildrate beim Laufen (Fernsicht, Licht), Speicher im Langzeittest. Ergebnisse in IMPLEMENTATION. |
| Balancing | Hunger, Tag-Länge (D3), Gegnerwerte, Tierspawn. |
| Friedlich-Schalter | Offen aus F1: Einstellung ohne Gegner, auch im Überlebensmodus. |
| Gestaltung der Gegner | Umsetzung von D1. |

Abnahme: Die Abnahmekriterien des MVP aus [PLAN.md](PLAN.md) sind auf Referenzhardware geprüft, die Pipeline testet vor dem Deploy.

---

## Phase 3: Engine-Fundament (Sprint 11a)

Diese Phase bringt keine sichtbaren Inhalte, ist aber Voraussetzung für Wasser (F6), Landwirtschaft (F7), große Bauwerke und Koop (F20). Generatorversion und Chunk-Format ändern sich hier je einmal.

### 3.1 Architektur (A1, A3)

- **Command-Schicht vollständig (A1).** Heute läuft nur `setBlock` über Commands. Dazu kommen: Inhalt von Truhe und Ofen ändern, Tür umschalten (als Zustand, siehe 3.2), Ofen-Tick, fallende Blöcke. `ensureEntity` und `markEntityChanged` werden intern.
- **Feste Ticks (A3).** Spiellogik (Überleben, Tiere, Gegner, Ofen, fallende Blöcke) läuft mit 20 Ticks pro Sekunde, das Rendern interpoliert. Block-Ticks mit Budget pro Tick als Grundlage für F6 und F7.
- **Zentrale Zufallsquelle (A3).** Ein Zufallsgenerator je Welt mit gespeichertem Zustand, statt 32 Aufrufen von `Math.random`. Drops, Schaden und Spawns nutzen ihn.
- **Stabile Entity-IDs (A3).** Tiere, Gegner, Items in der Welt und fallende Blöcke bekommen beim Erzeugen eine ID.

### 3.2 Daten und Speicher (D5, D7)

- **Zustandsbyte je Zelle** (D5), im Mesher, in der Kollision, in der Auswahl und in der Statik berücksichtigt. Treppen und Türen werden zu je einer ID plus Zustand, alte IDs werden beim Laden umgesetzt. **Stand:** Grundlage umgesetzt: ein Feld `cellStates` je Chunk mit `getCellState`/`setCellState` in `World`, gespeichert als dünne Liste `stateCells` (nur Zellen ungleich 0; alte Spielstände ohne Feld gelten als 0). Ein neuer Block an der Stelle löscht den Zustand. Stufe A ist durch (Mesher und Kollision bekommen den Zustand). Stufe B ist umgesetzt: Türen sind eine Block-ID (`DOOR_BLOCK`) mit Zustandsbits (entlang z, offen, obere Hälfte), alte Tür-IDs werden beim Laden umgerechnet. Stufe C ist umgesetzt: Treppen sind eine Block-ID (`STAIR_BLOCK`) mit Richtung im Zustandsbyte, alte Treppen-IDs werden beim Laden umgerechnet. Auswahl nach Form ist umgesetzt: Strahl und Zielblock folgen den Teilboxen (Tür, Treppe). Noch offen: Statik (wartet auf die Entscheidung in D6) und das Chunk-Format 2.
- **Chunk-Format 2:** Palette wie bisher, dazu Zustand und Lauflängen-Kompression. Ein veränderter Chunk braucht heute 128 KB; der Großteil ist Luft oder Stein.
- **Speicher begrenzen:** `World.saved` hält heute alle veränderten Chunks im Arbeitsspeicher, beim Start wird alles geladen. Stattdessen nur die Liste der Chunks laden und die Daten beim Betreten aus IndexedDB holen; entladene Chunks nach dem Speichern verwerfen.
- **Welt-ID getrennt vom Seed** (D7), mit Migration der Weltliste.
- Palette-Schlüssel nicht mehr aus den Enum-Namen ableiten, sondern fest in der Definition hinterlegen. Sonst macht eine Umbenennung im Code Spielstände ungültig. **Erledigt:** `BLOCK_KEYS` in `src/blocks/BlockRegistry.ts`, Werte unverändert (`voxel:<name>`), Test in `tests/blocks/block-keys.test.ts`.

### 3.3 Performance

- **Höhenabschnitte:** Chunks in Abschnitte von 16 Blöcken Höhe teilen. Leere Abschnitte überspringen Licht, Meshing und Speicherung. Das senkt die Kosten der Höhe 256 und ist ein Schritt Richtung würfelförmiger Chunks (siehe „Später“).
- **Licht im Worker** statt auf dem Hauptthread, oder inkrementell (Hinzufügen und Entfernen per Breitensuche). Behebt auch das Nachglühen über Chunk-Grenzen, wenn eine Fackel entfernt wird.
- **Fernsicht im Worker:** Die Höhenproben laufen heute auf dem Hauptthread (pro Stück über 1000 Aufrufe von `columnInfo`).
- **Keine Vollscans pro Frame:** Kandidaten für Licht und Meshing in eigenen Listen führen, statt jeden Frame alle Chunks zu durchsuchen und zu sortieren.
- **Statik:** Zahlenschlüssel statt Zeichenketten. Große Gruppen über mehrere Frames verteilen statt sie über 16 384 Blöcken als stabil zu werten.

Abnahme Phase 3: Gleiche Commands ergeben auf zwei Instanzen denselben Weltzustand (Determinismus-Test). Alte Spielstände (Format 1, Höhe 128) laden fehlerfrei. Keine Frames über 33 ms beim Laufen mit Sichtweite 10 auf Referenzhardware. Speicher wächst nicht mit der Zahl veränderter Chunks.

---

## Phase 4: Bauen (Sprint 11)

| Feature | Stand | Inhalt dieser Phase |
| --- | --- | --- |
| F21 Nicht-Würfel-Blöcke | Basis: Stufe, Treppe, Tür (ein Block hoch), Lagerfeuer | Tür zwei Blöcke hoch, Zaun (verbindend), Leiter, Fackel an der Wand, Innen- und Außenecken der Treppe. Alles auf Zustandsbits. |
| F18 Bau-Stabilität | Stufe 1 (Modell „Reichweite“) umgesetzt | Flag „trägt“ je Form (D6). Regel „hängt an“: Fackeln, Türen und Leitern fallen als Item, wenn ihr Halt fällt. Statik-Ansicht beim Bauen (Einfärben nach Restwert). Balken mit hoher Reichweite. |
| F11 Mehr Baublöcke | Holzstufe, Treppe, Tür | Bretter je Holzart, Ziegel, farbige Wolle, Stufen und Treppen aus Stein. Das wird erst mit Zustandsbits günstig. |
| F12 Dekorpflanzen | offen | Blumen, hohes Gras, Pilze als gekreuzte Flächen, biomabhängig. Ändert den Generator, deshalb mit der Regel aus D4. |
| F10 Tiermodelle | Körper und Kopf vorhanden | Beine und Laufanimation, Beleuchtung durch Blocklicht. |

Abnahme: wie F21 (Treppe begehbar, Tür öffnet und schließt, Kollision folgt der Form) und F18 (Turm fällt ohne Sockel, Brücke hält zwischen Pfeilern). Dazu: Eine Fackel an einem einstürzenden Block schwebt nicht.

---

## Phase 5: Lebendige Welt (Sprint 12)

| Feature | Inhalt | Voraussetzung |
| --- | --- | --- |
| F6 Wasser und Lava (A4) | Zellautomat mit Quelle und Fließstufen, Eimer, Lava als Lichtquelle mit Schaden, Wasser auf Lava ergibt Stein | Block-Ticks mit Budget (3.1), Licht-Update (3.3) |
| F7 Landwirtschaft | Hacke, Ackerboden, Samen aus Gras, Weizen mit Wachstumsstufen, Brot, Tiere füttern und vermehren | Block-Ticks, Zustandsbits für Wachstum |
| F9 Wetter | Regen, im Gebirge Schnee, Himmelsfarbe, Geräusch | feste Ticks, zentrale Zufallsquelle |
| F16 Onboarding (Rest) | Hinweise sind schon Daten. Es fehlen: Anzeige „Nächstes Ziel“ (abschaltbar), H zeigt auch die wichtigsten Rezepte, Hinweis am ersten Höhleneingang | – |
| Einsturz von lockerem Gelände (D6) | Sand und Kies im Gelände fallen, nur lokal um den Abbau | Statik aus Phase 4 |

Abnahme F16: Ein neuer Spieler kommt ohne Wiki von Holz bis zur ersten Fackel. Abnahme F6: Eine Flut bleibt im Tick-Budget, die Bildrate fällt nicht unter 30.

---

## Phase 6: Abenteuer (Sprint 13)

| Feature | Inhalt |
| --- | --- |
| F8 Strukturen | Wüstenruinen, verlassene Minen, kleine Dungeons, Loot-Tabellen als Daten, seed-basiert. Nach D4 nur in neu erzeugten Chunks. |
| F19 Seltene Vorkommen | Kristall-Adern im tiefen Gebirge, Lehm in der Wüste, Heilpflanzen im Sumpf |
| F13 Erfahrung, Karte, Kompass | Kompass zum Bett oder Spawn (endlich eine Verwendung für Gold), Karte der erkundeten Chunks |
| F15 Geräusche | Schritte je Untergrund, Höhlenhall, Vögel bei Tag |
| Verwendung für Drops ohne Zweck | Leder, Federn, Faden, Knochen, Schleimkugeln und Gold haben heute keine Verwendung. Vorschlag: Lederrüstung als erste Stufe, Faden und Federn für Bogen und Pfeile, Knochen als Dünger (F7), Schleim für Leine oder klebrige Blöcke. |

Abnahme F19: Wer nur die Oberfläche erkundet, findet je Biom mindestens einen seltenen Rohstoff in lohnender Entfernung.

---

## Phase 7: Koop (F20)

Voraussetzungen aus Phase 3: vollständige Command-Schicht, feste Ticks, zentrale Zufallsquelle, stabile IDs. Außerdem muss die Statik an Chunk-Grenzen deterministisch sein (D6), sonst sehen Host und Gäste verschiedene Einstürze.

- Host hält die Welt und rechnet allein. Gäste senden Commands und bekommen Ergebnisse.
- Verbindung per WebRTC, Relay über WebSockets als Rückfall. Der Relay-Server wäre der erste eigene Server-Dienst und braucht einen Platz im Deployment.
- Erster Umfang: bis zu 4 Spieler, Blöcke, Tiere und Gegner synchron, Chat optional.

Abnahme: wie F20 (zwei Browser in verschiedenen Netzen, Verzögerung unter 150 ms).

---

## Später: Ideen aus der Vision

Nicht eingeplant, aber die Roadmap hält die Türen offen:

| Idee | Was heute schon darauf hinarbeitet |
| --- | --- |
| Würfelförmige Chunks, schwebende Inseln, tiefe Ökosysteme | Höhenabschnitte (3.3) sind der erste Schritt. |
| 3D-Rauschen statt Höhenkarte, Biome aus Parametern | Eingefrorene Generatoren je Version (D4) erlauben einen neuen Generator, ohne alte Welten zu brechen. |
| Surface Nets als weiche Darstellung (A2, Option B) | Das Gitter bleibt die Wahrheit. Die Darstellung ist eine eigene Schicht. |
| Sub-Voxel, Crafting aus Handlungen | Zustandsbits und Commands sind die Stellen, an denen das andocken würde. |

## Kritische Abhängigkeiten

- B1 und B2 vor allem anderen, was den Generator ändert (sonst zwei Versionssprünge).
- D4 vor F8, F12 und F19: Ohne Regel für alte Welten erzeugt jeder Generator-Inhalt Nähte.
- D5 und Chunk-Format 2 vor F11 und dem Rest von F21: Sonst wächst die ID-Liste weiter und muss später migriert werden.
- Feste Ticks und Block-Ticks vor F6 und F7.
- A1 vollständig, A3 und deterministische Statik vor F20.
