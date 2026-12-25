# elmocraft

Ein eigenständiges 3D-Sandbox-Spiel für den Browser: prozedural generierte Voxel-Welt, First-Person, abbauen und bauen. Gebaut mit TypeScript, Three.js und einer eigenen Voxel-Engine.

**Status:** Prototype 01 – Voxel Engine (spielbarer technischer Prototyp, noch kein Survival-Gameplay).

## Schnellstart

```bash
npm install
npm run dev      # Entwicklungsserver auf http://localhost:5173
npm test         # Unit-Tests (Vitest)
npm run build    # Typecheck + Produktions-Build
```

Voraussetzung: Node 20.19+ oder 22.12+ und ein Desktop-Browser mit WebGL 2.

URL-Parameter:

| Parameter | Bedeutung | Beispiel |
| --- | --- | --- |
| `seed` | Welt-Seed (beliebiger Text) | `?seed=hallo` |
| `rd` | Sichtweite in Chunks (2–12, Standard 6) | `?rd=4` |

## Steuerung

| Taste | Aktion |
| --- | --- |
| Klick ins Fenster | Maus einfangen (Pointer Lock) |
| W A S D | Bewegen |
| Space | Springen (im Wasser: schwimmen) |
| Shift | Rennen |
| C | Schleichen (Strg ist bewusst nicht belegt: Strg+W schließt den Browser-Tab, Strg+Klick ist auf dem Mac ein Rechtsklick) |
| Linke Maustaste (halten) | Block abbauen (Dauer hängt von Härte und Werkzeug ab); auf ein Tier geklickt: schlagen |
| Rechte Maustaste mit Essen in der Hand | essen (stillt den Hunger, Gesundheit heilt bei vollem Magen) |
| Rechte Maustaste | Block platzieren; auf Werkbank, Ofen oder Truhe öffnet den Bildschirm |
| Mittlere Maustaste | Block aus dem Inventar in die Hotbar holen |
| E | Inventar öffnen oder schließen |
| 1–9 / Mausrad | Hotbar-Slot wählen |
| G | Flugmodus (Space hoch, C runter) |
| M | Hintergrundmusik an oder aus (die Wahl bleibt im Browser gespeichert; auch im Startmenü als Schalter) |
| ESC | Pause / Maus freigeben (Browser-Vorgabe; danach zum Weiterspielen ins Fenster klicken) |

## Spielstände sichern

Welten liegen im Browser (IndexedDB). Im Menü unter „Welten“ lässt sich jede Welt als Datei exportieren und wieder importieren. Eine Welt kann nur in einem Tab gleichzeitig offen sein.

## Dokumentation

- [Vision und Spielidee](docs/VISION.md) – was das Spiel sein soll und warum
- [Projektplan](docs/PLAN.md) – MVP-Umfang, Sprints, Risiken, nächste Schritte
- [Roadmap](docs/ROADMAP.md) – Reihenfolge für Fehlerbehebung und Weiterentwicklung
- [Umsetzung](docs/IMPLEMENTATION.md) – Architektur und technische Entscheidungen des Prototyps
- [Richtung](docs/RICHTUNG.md) – wohin das Projekt geht: Weltsimulation, Labor, Torus, Plattform
- [Entscheidungsvorlage](docs/DECISIONS.md) – offene Entscheidungen vor Sprint 5 (Licht, Item-Modell, Gegner)

## Projektstruktur

```
src/
  core/       Game, Config
  engine/     InputManager
  world/      World, Chunk, ChunkManager, TerrainGenerator, Noise, Materialien
  meshing/    GreedyMesher, WorkerPool
  blocks/     BlockTypes, BlockRegistry, TextureAtlas (prozedurale Kacheln)
  player/     Player (Physik, Kollision)
  gameplay/   Raycast (DDA), InteractionSystem
  workers/    WorldWorker (Terrain + Meshing)
  ui/         HUD, Hotbar, Bildschirme (Inventar, Werkbank, Ofen, Truhe)
  items/      Item-Registry mit String-Schlüsseln, Werkzeuge, Brennstoff
  inventory/  ItemContainer (Stapel, Klick-Logik)
  crafting/   Rezepte als Daten, Schmelzen
tests/        Vitest: Terrain-Determinismus, Mesher, Raycast, Inventar, Rezepte, Abbau, Ofen
```

## Aktueller Stand

Enthalten: Chunk-Streaming, seed-basierte Welt mit 5 Biomen, Höhlen, Erzen und Bäumen, Greedy Meshing in Web Workers, Voxel-Licht (Himmel und Blöcke, Fackeln als Lichtquelle), Tag und Nacht, Gesundheit und Hunger mit Fallschaden, Schwein und Schaf als Nahrungsquelle, Spielerphysik, Abbauen mit Fortschritt und Drops, Platzieren, Inventar mit 36 Plätzen, Rezepte an Inventar und Werkbank, Werkzeuge mit Haltbarkeit, Ofen zum Schmelzen, Truhe, Soundeffekte, ruhige Hintergrundmusik (abschaltbar), HUD mit Performance-Anzeige.

Noch nicht enthalten: Speichern (IndexedDB, damit auch Inventar und Truhen erhalten bleiben), Gegner, Menüs, Smooth Lighting und Ambient Occlusion.
