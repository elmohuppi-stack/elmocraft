# Projektplan

Annahme: ein Entwickler mit intensiver KI-Unterstützung. Die Zeitangaben sind ein ambitionierter Plan, keine Zusage. Wenn Meshing, Chunk-Streaming oder Physik Schwierigkeiten machen, wird dort Zeit investiert statt neue Features aufzunehmen.

## Leitsatz

Die meiste technische Sorgfalt gehört in die Voxel-Engine, nicht in die ersten Spielinhalte: gute Chunk-Architektur, zuverlässiger Mesher, saubere Weltgenerierung. Inventar, Crafting, Tiere und neue Biome sind darauf aufbauend überschaubare Erweiterungen.

## MVP-Umfang

| Bereich | Funktion |
| --- | --- |
| Rendering | Three.js 3D-Welt |
| Welt | Seed-basierte Generierung, 5 Biome, natürliche Höhlen |
| Chunks | Streaming und Greedy Meshing |
| Spieler | First Person, Bewegung, Springen, Schwerkraft, Blockkollision |
| Interaktion | Blöcke abbauen und platzieren |
| Ressourcen | ca. 30 Block-/Itemtypen |
| Inventar | 36 Plätze und 9 Hotbar |
| Crafting | Grundlegende, datengetriebene Rezepte |
| Atmosphäre | Tag-Nacht-Zyklus |
| Speicherung | IndexedDB (nur veränderte Chunks) |
| UI | Hauptmenü, HUD, Inventar |

## Abnahmekriterien des MVP

- Neue Welt mit Seed erzeugbar; derselbe Seed liefert reproduzierbare Terrain-Daten.
- Spieler fällt nicht durch den Boden.
- Chunks laden und entladen beim Laufen automatisch.
- Blöcke abbauen/platzieren; Chunk-Grenzen werden korrekt aktualisiert.
- Inventar inklusive Stapelung und Crafting funktionieren.
- Geänderte Welten lassen sich speichern und laden.
- Längerer Spieltest ohne ständig wachsenden Speicherverbrauch.
- Auf dem Referenzsystem (Linux-Rechner mit Intel Iris Xe) möglichst 60 FPS bei normaler Sichtweite, mindestens 30 FPS auf schwächerer Hardware.

## Sprints

| Sprint | Inhalt | Ergebnis | Status |
| --- | --- | --- | --- |
| 1 Grundgerüst (Woche 1) | Vite, TS, Three.js, Game Loop, Eingabe | Begehbare 3D-Welt | erledigt (Prototyp) |
| 2 Voxel-Engine (Woche 2–3) | Block-Registry, Chunks, Greedy Meshing, DDA-Raycast, Abbauen/Platzieren | Welt veränderbar | erledigt (Prototyp); Änderungen überleben das Entladen (nur im Arbeitsspeicher, nicht persistent) |
| 3 Weltgenerierung (Woche 4–5) | Seed, Noise, Biome, Bäume, Höhlen, Streaming | Große prozedurale Landschaft | erledigt (Prototyp) |
| 4 Spieler und Physik (Woche 6) | Bewegung, Kollision, Springen, Schwerkraft | Grundlegendes Spielgefühl | erledigt (Prototyp), Feinschliff offen |
| 5 Inventar und Crafting | Item-Registry mit String-Schlüsseln, Inventar 36 Plätze (27 + 9 Hotbar), Abbauzeit und Drops, Rezepte als Daten, Werkbank, Ofen mit Brennstoff, Truhe | Erstes Gameplay-System | umgesetzt (L4); Inventar wird noch nicht gespeichert, Sprint 7 |
| 6a Voxel-Licht | Licht Stufe 1 (Flood-Fill, Himmel und Block), Nicht-Würfel-Geometrie für Fackeln | Lichtabhängige Welt | umgesetzt (L1, Stufe 1); Feinschliff offen |
| 6b Survival und Atmosphäre | Gesundheit, Hunger, Nahrung, Tag/Nacht, Entity-Grundgerüst mit Tieren, Sound | Erstes Survival-Spiel | umgesetzt (L5); Feinschliff offen |
| 7 Speicherung und Polish | IndexedDB mit Weltpalette, Block-Entities, Menüs, Einstellungen, Performance | Dauerhaft spielbarer MVP | erledigt (L7): Persistenz, Hauptmenü mit Welt-Verwaltung, Einstellungen, Performance gemessen |
| 8 Test und Release | Browser-/Performance-Tests, Balance, Deployment, Doku | Erste Veröffentlichung | offen (nächster Sprint) |
| 9 Gefahr | Nachtgegner, Schwert, Bett (F1–F3 aus [FEATURE-IDEEN.md](FEATURE-IDEEN.md)) | Die Nacht ist spannend | umgesetzt (Prototyp); Balancing und Friedlich-Schalter offen |
| 10 Fortschritt | Erze und Kristall-Werkzeuge, Rüstung, Items in der Welt und Partikel (F4, F5, F14) | Klare Progression | umgesetzt (Prototyp); Gold ohne Verwendung, Welt-Items nicht gespeichert |

Die Wochenangaben des ursprünglichen Plans sind durch die neue Reihenfolge ersetzt. Realistisch liegt der MVP bei etwa 16–20 Wochen (siehe [DECISIONS.md](DECISIONS.md)).

## Nächste Schritte

1. **Prototyp absichern:** FPS und Speicherverbrauch im normalen Browser messen, Steuerung mit echter Maus testen, Fehler beheben.
2. ~~**Sprint 5:**~~ umgesetzt (Item-Registry, Inventar, Abbau, Rezepte, Werkbank, Ofen, Truhe, Inventar-UI). Offen daraus: Weltpalette und Persistenz von Inventar und Block-Entities (Sprint 7).
3. ~~**Sprint 6a:**~~ umgesetzt: Voxel-Licht Stufe 1 (Himmel und Block, Flood-Fill pro Chunk mit Grenzübergabe), Fackeln mit gekreuzten Flächen und Lichtquelle 14. Offen: Messung der Framerate beim Laden und bei Änderungen mit vielen Lichtquellen, Abweichungen an Chunk-Grenzen prüfen. Außerdem als Zwischenschritt: ruhige Hintergrundmusik, abschaltbar mit M.
4. ~~**Sprint 6b:**~~ umgesetzt: Gesundheit und Hunger, Fallschaden, Tag/Nacht, Apfel, rohes und gebratenes Fleisch, Entity-Grundgerüst (`VoxelBody`) mit Schwein und Schaf, Soundeffekte. Offen: Balancing (Hungerrate, Tierspawn), Tiere sehen noch aus wie Quader, Tiere sind nicht mit Blocklicht beleuchtet.
5. **Sprint 7:** erledigt. Persistenz (IndexedDB, Weltpalette, Generatorversion, Block-Entities, Inventar, Spielerstand, Autosave alle 30 s), Hauptmenü mit gespeicherten Welten, neuer Welt und Löschen, Einstellungen (Sichtweite, Mausempfindlichkeit, Soundeffekte) und Performance-Messung. Ergebnisse siehe [IMPLEMENTATION.md](IMPLEMENTATION.md).
6. **Sprint 8:** Browser-Tests mit echter Maus, Balancing, Deployment, Doku.
7. **Nach dem MVP:** Ideen und Reihenfolge für Sprint 9 ff. (Gegner, Erze, Bauen, lebendige Welt) siehe [FEATURE-IDEEN.md](FEATURE-IDEEN.md).

## Risiken

| Risiko | Einschätzung | Gegenmaßnahme |
| --- | --- | --- |
| Performance (Meshing, Streaming, GPU-Speicher) | mittel bis hoch | Greedy Meshing, Worker, begrenzter Cache, Geometrien explizit freigeben, FPS/Heap-Anzeige |
| Speicherlecks durch Three.js-Ressourcen | mittel | Dispose beim Entladen; Langzeittest als Abnahmekriterium |
| Terrain-Generator ändert alte Spielstände | mittel | Generatorversion speichern, nur Änderungen ablegen |
| Feature-Wildwuchs | mittel | Strikte MVP-Grenze, keine neuen Features ohne Integration |
| Multiplayer-Wunsch | hoch (Aufwand) | Bewusst nach 2.0 verschoben, eigenes Architekturprojekt |

## Qualitätsregeln

**Architektur:** TypeScript Strict Mode, keine unnötigen Abhängigkeiten, keine God-Class, klare Trennung Engine/Welt/Gameplay, datengetriebene Block- und Rezeptdefinitionen, keine Abhängigkeit der Spiellogik von UI-Komponenten.

**Performance:** kein Three.js-Mesh pro Block, keine großen synchronen Terrain-Berechnungen im Main Thread, begrenzte Worker-Zahl und Chunk-Cache, GPU-Ressourcen explizit freigeben, keine unnötigen Chunk-Rebuilds.

**Generator:** Änderungen am Terrain erhöhen `GENERATOR_VERSION` und aktualisieren den Golden-Test; keine engine-abhängigen `Math`-Funktionen im Generator.

**Qualität:** Unit-Tests für Terrain, Blockdaten, Inventar, Crafting und Speichern; regelmäßige Browser-Tests (Playwright ist vorgesehen, noch nicht eingerichtet).

**Arbeitsweise mit KI:** jede Aufgabe bekommt eine klare Spezifikation, definierte Schnittstellen, Abnahmekriterien, automatisierte Tests und einen überprüfbaren Integrationsschritt.
