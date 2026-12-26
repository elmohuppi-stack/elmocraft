# elmocraft

Ein eigenständiges 3D-Sandbox-Spiel für den Browser: prozedural erzeugte Voxel-Welt, First-Person, abbauen, bauen, überleben. Gebaut mit TypeScript, Three.js und einer eigenen Voxel-Engine.

**Spielen:** https://games.elmarhepp.de/games/voxel/

**Status:** spielbarer Prototyp mit Survival-Inhalten. Er dient als Labor für das Weltmodell ([Richtung](docs/RICHTUNG.md)); neue Spielinhalte ruhen, bis dieses steht.

## Schnellstart

```bash
npm install
npm run dev        # Entwicklungsserver auf http://localhost:5173
npm test           # Unit-Tests (Vitest)
npm run typecheck
npm run test:e2e   # Browsertests (Playwright)
npm run build      # Typecheck + Produktions-Build
```

Voraussetzung: Node 20.19+ oder 22.12+ und ein Desktop-Browser mit WebGL 2. Messungen: `npm run messung` (Bildzeiten über mehrere Stände) und `npm run r5` (Chunk-Größe).

URL-Parameter:

| Parameter | Bedeutung | Beispiel |
| --- | --- | --- |
| `seed` | Welt-Seed (beliebiger Text) | `?seed=hallo` |
| `rd` | Sichtweite in Chunks (4–12, Standard 6) | `?rd=8` |
| `mode` | Modus einer neuen Welt: `survival` (Standard) oder `creative` | `?mode=creative` |

## Steuerung

| Taste | Aktion |
| --- | --- |
| Klick ins Fenster | Maus einfangen (Pointer Lock) |
| W A S D | Bewegen |
| Space | Springen (im Wasser: schwimmen) |
| Shift | Rennen |
| C | Schleichen (Strg ist bewusst nicht belegt: Strg+W schließt den Browser-Tab, Strg+Klick ist auf dem Mac ein Rechtsklick) |
| Linke Maustaste (halten) | Block abbauen (Dauer hängt von Härte und Werkzeug ab); Tiere und Gegner schlagen |
| Rechte Maustaste | Block platzieren; Werkbank, Ofen, Truhe und Tür öffnen; Bett benutzen; mit Essen in der Hand: essen |
| Mittlere Maustaste | Block aus dem Inventar in die Hotbar holen |
| E | Inventar öffnen oder schließen |
| Q | Gegenstand fallen lassen |
| 1–9 / Mausrad | Hotbar-Slot wählen (im Flugmodus regelt das Rad die Fluggeschwindigkeit) |
| G | Flugmodus (Space hoch, C runter) |
| M | Hintergrundmusik an oder aus |
| H | Tastenübersicht |
| V | Ferne umschalten: Klötze, 45° ab der Mitte, 45° überall (Versuch) |
| B | Feinheit der Ferne: wie bisher, 2°, 1°, ½° je Zelle (Versuch) |
| F3 | Debug-Anzeige |
| ESC | Pause / Maus freigeben |

## Die Welt

Die Welt besteht aus Würfeln von 32³ Blöcken: ohne Höhengrenze, mit Höhlen, Überhängen und schwebenden Inseln, wahlweise als Torus, Kleinsche Flasche oder projektive Ebene (Menü „Neue Welt“). L schaltet eine Lampe ein. Die Fernsicht ist in 3D: Auch ferne Inseln, Berge, Wälder und größere Bauten sind zu sehen, in gröberen Blöcken.

Die frühere flache Welt mit ihren Spielständen ist über „Welten → Alte flache Welten“ (`?alt=1`) weiter erreichbar.

## Spielstände

Welten liegen im Browser (IndexedDB). Unter „Welten“ lassen sie sich als Datei exportieren und wieder importieren. Eine Welt kann nur in einem Tab gleichzeitig offen sein. Neue Welten haben 65 536 Blöcke Umfang, größere sind wählbar.

## Stand

Enthalten: seed-basierte Welt mit Gebirgen, Höhlen, Erzen und Bäumen, Fernsicht, Voxel-Licht, Tag und Nacht, Gesundheit und Hunger, Tiere und Nachtgegner, Inventar, Rezepte, Werkbank, Ofen, Truhe, Werkzeuge, Schwerter, Rüstung, Bett, Türen, Treppen und Stufen, Bau-Statik, Speichern, Hauptmenü mit Einstellungen (auch „Friedlich“).

Noch nicht enthalten: fließendes Wasser, Landwirtschaft, Strukturen, Wetter, Koop, Smooth Lighting und Ambient Occlusion.

## Dokumentation

- [Roadmap](docs/ROADMAP.md) – **maßgeblich** für Reihenfolge und offene Punkte
- [Richtung](docs/RICHTUNG.md) – wohin das Projekt geht: Weltsimulation, Labor, Torus, Plattform
- [Vision](docs/VISION.md) – was das Spiel sein soll und warum
- [Umsetzung](docs/IMPLEMENTATION.md) – Architektur, Technik, Messungen
- [Entscheidungen](docs/DECISIONS.md) – getroffene Entscheidungen mit Begründung
- [Feature-Ideen](docs/FEATURE-IDEEN.md) – Sammlung mit Stand je Idee
- [Projektplan](docs/PLAN.md) – der ursprüngliche Plan bis zum MVP (historisch)

## Projektstruktur

```
src/
  core/         Game, Config, Einstellungen, Ticks, Zufall
  engine/       Eingabe, Kollisionskörper
  world/        World, Chunks, Generator, Licht, Statik, Torus, Fernsicht
  meshing/      GreedyMesher, WorkerPool
  workers/      WorldWorker (Gelände und Meshing)
  blocks/       Blocktypen und Texturen
  player/       Spielerphysik
  gameplay/     Raycast, Interaktion, Abbau, Überleben
  entities/     Tiere, Gegner, Items, fallende Blöcke, Partikel
  items/ inventory/ crafting/   Gegenstände, Stapel, Rezepte
  persistence/  Speichern, Export und Import
  audio/        Geräusche und Musik
  ui/           HUD und Bildschirme
kern/           Rust-Kern (WebAssembly)
tests/, e2e/    Unit- und Browsertests
scripts/        Messungen
```
