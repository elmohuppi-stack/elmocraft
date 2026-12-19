# Vision und Spielidee

## Kurzfassung

**elmocraft** – Explore. Build. Survive. Discover.

Ein 3D-Sandbox-Spiel im Browser. Der Spieler startet ohne Ausrüstung in einer unbekannten, prozedural erzeugten Welt aus veränderbaren Blöcken. Er sammelt Ressourcen, stellt Werkzeuge her, erkundet Höhlen, baut eine Unterkunft und errichtet immer größere Bauwerke. Es gibt kein vorgeschriebenes Spielende.

Das Spiel erinnert erkennbar an Minecraft, soll aber nicht wie Minecraft aussehen: eigene Farbpaletten, stilisierte Beleuchtung, eigene Biome und Atmosphäre.

## Leitentscheidung

Wir bauen **keine Minecraft-Kopie mit möglichst vielen Funktionen**. Zuerst entsteht eine technisch solide Voxel-Engine. Darauf wächst ein schönes, abwechslungsreiches Survival- und Exploration-Spiel. Die Engine muss Erweiterungen erlauben, ohne dass die Grundlagen neu geschrieben werden. Dazu gehört: Die Welt wird nur über eine zentrale Command-Schicht verändert. So sind Physik, Wasser und gemeinsames Spielen später ohne Umbau des Kerns möglich.

## Eckdaten

| Eigenschaft | Festlegung |
| --- | --- |
| Genre | 3D Sandbox / Survival / Exploration |
| Perspektive | First Person |
| Grafik | Stilisiertes Voxel / Low Poly |
| Technik | TypeScript, Three.js, WebGL 2, Vite |
| Plattform | Desktop-Browser |
| Welt | Prozedural, seed-basiert, theoretisch unbegrenzt |
| Modus | Singleplayer zuerst, Koop im Browser als späterer Ausbau (siehe [FEATURE-IDEEN.md](FEATURE-IDEEN.md), F20) |
| Speicherung | Lokal im Browser (IndexedDB) |
| Monetarisierung | Keine |

## Designprinzipien

1. **Freiheit** – die Welt darf weitgehend verändert werden.
2. **Entdeckung** – hinter jeder Landschaft können interessante Orte liegen.
3. **Kreativität** – der Spieler erschafft eigene Bauwerke.
4. **Progression** – neue Ressourcen ermöglichen bessere Werkzeuge und Möglichkeiten.
5. **Atmosphäre** – die Welt ist auch ohne ständige Aufgaben interessant.
6. **Einfachheit** – Bedienung und Mechaniken sind intuitiv.
7. **Führung** – Das Spiel erklärt sich selbst. Ein neuer Spieler erfährt ohne Wiki, was als Nächstes sinnvoll ist (siehe F16).
8. **Konsequenz** – Was der Spieler baut oder abbaut, hat Folgen. Progression lässt sich nicht überspringen, und Bauwerke müssen halten (siehe F17, F18).
9. **Gemeinsam** – Die Welt ist so gebaut, dass eine Gruppe sie später zusammen im Browser erleben kann, ohne Installation (siehe F20).

## Spielschleife

Ressourcen sammeln → Werkzeuge herstellen → Gebiete erkunden → Höhlen und Minen erschließen → Unterkunft bauen → Nahrung beschaffen → seltene Materialien finden → größer bauen.

## Visuelle Identität

- Klare Formen, leicht vereinfachte Landschaften, kräftige harmonische Farben.
- Abwechslung durch Höhenunterschiede, Vegetation, Farbpaletten und Licht.
- Dynamischer Sonnenstand, Distanznebel, Nacht mit Mond und Lichtquellen.
- Keine aufwendige Echtzeitbeleuchtung pro Block: vorberechnete Lichtinformation, einfache Modelle, wenige dynamische Lichter.
- Die Welt bleibt ein Block-Gitter. Gelände und Gebäude werden mit Würfeln und Greedy Merge dargestellt (Entscheidung, siehe [DECISIONS.md](DECISIONS.md)). Nicht-Würfel-Formen wie Treppen, Türen und Lagerfeuer kommen als eigene Formen dazu (F21).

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
- **Koop im Browser (nach 1.2):** Eine Gruppe öffnet denselben Link und spielt gemeinsam. Ein Browser ist Host und hält die Welt, Gäste verbinden sich per WebRTC oder über einen Relay-Server (siehe F20). Die Vorbereitung im Kern (Command-Schicht, stabile IDs, Zufall und Ticks, siehe A1 bis A3) gehört schon vorher zur Architektur. Der Netcode selbst ist ein Addon.
- **2.0 Neue Dimensionen:** weitere Dimensionen und Planeten, Portale, Fahrzeuge.
