# Vision und Spielidee

## Kurzfassung

**Voxel Worlds** – Explore. Build. Survive. Discover.

Ein 3D-Sandbox-Spiel im Browser. Der Spieler startet ohne Ausrüstung in einer unbekannten, prozedural erzeugten Welt aus veränderbaren Blöcken. Er sammelt Ressourcen, stellt Werkzeuge her, erkundet Höhlen, baut eine Unterkunft und errichtet immer größere Bauwerke. Es gibt kein vorgeschriebenes Spielende.

Das Spiel erinnert erkennbar an Minecraft, soll aber nicht wie Minecraft aussehen: eigene Farbpaletten, stilisierte Beleuchtung, eigene Biome und Atmosphäre.

## Leitentscheidung

Wir bauen **keine Minecraft-Kopie mit möglichst vielen Funktionen**. Zuerst entsteht eine technisch solide Voxel-Engine. Darauf wächst ein schönes, abwechslungsreiches Survival- und Exploration-Spiel. Die Engine muss Erweiterungen erlauben, ohne dass die Grundlagen neu geschrieben werden.

## Eckdaten

| Eigenschaft | Festlegung |
| --- | --- |
| Genre | 3D Sandbox / Survival / Exploration |
| Perspektive | First Person |
| Grafik | Stilisiertes Voxel / Low Poly |
| Technik | TypeScript, Three.js, WebGL 2, Vite |
| Plattform | Desktop-Browser |
| Welt | Prozedural, seed-basiert, theoretisch unbegrenzt |
| Modus | Singleplayer |
| Speicherung | Lokal im Browser (IndexedDB) |
| Monetarisierung | Keine |

## Designprinzipien

1. **Freiheit** – die Welt darf weitgehend verändert werden.
2. **Entdeckung** – hinter jeder Landschaft können interessante Orte liegen.
3. **Kreativität** – der Spieler erschafft eigene Bauwerke.
4. **Progression** – neue Ressourcen ermöglichen bessere Werkzeuge und Möglichkeiten.
5. **Atmosphäre** – die Welt ist auch ohne ständige Aufgaben interessant.
6. **Einfachheit** – Bedienung und Mechaniken sind intuitiv.

## Spielschleife

Ressourcen sammeln → Werkzeuge herstellen → Gebiete erkunden → Höhlen und Minen erschließen → Unterkunft bauen → Nahrung beschaffen → seltene Materialien finden → größer bauen.

## Visuelle Identität

- Klare Formen, leicht vereinfachte Landschaften, kräftige harmonische Farben.
- Abwechslung durch Höhenunterschiede, Vegetation, Farbpaletten und Licht.
- Dynamischer Sonnenstand, Distanznebel, Nacht mit Mond und Lichtquellen.
- Keine aufwendige Echtzeitbeleuchtung pro Block: vorberechnete Lichtinformation, einfache Modelle, wenige dynamische Lichter.

## Welt

Fünf Biome im ersten Umfang, mit weichen Übergängen:

| Biome | Charakter |
| --- | --- |
| Grasland | Offen, Blumen, kleine Hügel, Startgebiet |
| Wald | Dichte Vegetation, große Bäume, Holz |
| Gebirge | Steile Höhen, Fels, Schnee, seltene Mineralien |
| Wüste | Sand, Kakteen, trockene Landschaft, spätere Ruinen |
| Sumpf | Flaches Wasser, besondere Pflanzen, Nebel |

Unter der Oberfläche: Höhlen, Kammern, Seen, Erze, Kristalle und Lava. Verlassene Minen sind eine spätere Erweiterung.

## Survival (später im MVP)

Gesundheit, Hunger und Ausdauer. Nahrung, Heilung, Schlafen, Tag/Nacht-Zyklus (20 Minuten), einfache Gegner und friedliche Tiere. Kälte, Durst und komplexe Temperaturmechaniken gibt es zunächst nicht.

## Ausdrücklich nicht Teil der ersten Version

Multiplayer, komplexe Gegner-KI, NPCs und Dörfer, Landwirtschaft, Wetter, Jahreszeiten, Redstone, komplexe Wasserphysik, Quests, Smartphone-Steuerung.

## Spätere Richtungen

- **1.1 Lebendige Welt:** Tiere, Landwirtschaft, Gegner, Ruinen, Wetter, mehr Ressourcen und Rezepte.
- **1.2 Abenteuer:** Dungeons, Schatzkammern, verlassene Städte, Händler, Quests, größere Höhlensysteme.
- **2.0 Neue Dimensionen:** weitere Dimensionen und Planeten, Portale, Fahrzeuge, optional Multiplayer. Multiplayer ist ein eigenes Architekturprojekt mit serverautoritativem Zustand und darf nicht nachträglich auf die Singleplayer-Architektur gesetzt werden.
