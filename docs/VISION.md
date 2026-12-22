# Vision und Spielidee

## Kurzfassung

**elmocraft** – Die Welt bleibt. Und ist doch größer, als man denkt.

Ein beständiger, lebendiger und riesiger Voxel-Kosmos. Der Spieler lernt Orte kennen, baut langfristig und entdeckt nach und nach, wie die Welt wirklich zusammenhängt. Gelegentlich enthält sie etwas, das nicht ganz stimmt.

Grundlage ist das [Weltspiel-Konzept](../weltspiel_konzept_und_technische_architektur.docx) vom 22.12.2026. Wie und in welcher Reihenfolge es umgesetzt wird, steht in [RICHTUNG.md](RICHTUNG.md).

## Seele des Spiels

1. **Zuerst die Welt.** Sie ist der wichtigste Inhalt. Täler, Flüsse und Gebirge haben eine eigene Identität, und es darf leere, ruhige Orte geben.
2. **Darauf das Abenteuer.** Ruinen, Minen, Kreaturen und tiefe oder schwebende Regionen ergeben sich aus Geografie, Geschichte und Ökologie der Welt, nicht aus einer Liste von Features.
3. **Ganz selten das Unheimliche.** Eine Atmosphäre, kein Horrormodus. „Moment, war das schon immer so?“ Das Spiel erklärt und belohnt es nicht.

**Zentrale Regel:** Die Welt darf sich verändern und überraschen, aber nie beliebig werden. Orte, Bauwerke und Wege behalten langfristig ihre Bedeutung.

**Fortschritt** hat drei Achsen: Material (Werkzeuge, Werkstoffe), Geografie (Wege, Außenposten, Karten) und Wissen (verstehen, wie die Welt funktioniert).

### Vier Arten des Ungewöhnlichen

| Art | Gefühl | Regel |
| --- | --- | --- |
| Unsicherheit | „Vielleicht erinnere ich mich falsch.“ | Fast immer gibt es eine gewöhnliche Erklärung. |
| Unbemerkte Veränderung | „Während ich weg war, hat sich etwas verändert.“ | Sehr sparsam, nie an Bauten des Spielers. |
| Anomales Verhalten | „Dieses Wesen hält sich nicht an meine Erwartungen.“ | Ausnahme, nie unfair. |
| Ungewöhnlicher Raum | „Meine Vorstellung vom Raum war falsch.“ | Keine Anomalie, sondern stabil und in sich stimmig. |

## Der Prototyp

Ein 3D-Sandbox-Spiel im Browser. Der Spieler startet ohne Ausrüstung in einer unbekannten, prozedural erzeugten Welt aus veränderbaren Blöcken. Er sammelt Ressourcen, stellt Werkzeuge her, erkundet Höhlen, baut eine Unterkunft und errichtet immer größere Bauwerke. Es gibt kein vorgeschriebenes Spielende.

Das Spiel erinnert erkennbar an Minecraft, soll aber nicht wie Minecraft aussehen: eigene Farbpaletten, stilisierte Beleuchtung, eigene Biome und Atmosphäre.

## Leitentscheidung

**Neue Richtung (20.12.2026, erweitert am 22.12.2026):** elmocraft wird eine hierarchisch simulierte, prozedurale Voxel-Welt. Die Browser-Version ist ein Labor für dieses Weltmodell, die Welt ist geschlossen (zuerst als Torus). Details, Plattform und Schritte stehen in [RICHTUNG.md](RICHTUNG.md). Der Rest dieses Dokuments beschreibt die Spielidee des Prototyps.

Wir bauen **keine Minecraft-Kopie mit möglichst vielen Funktionen**. Zuerst entsteht eine technisch solide Voxel-Engine. Darauf wächst ein schönes, abwechslungsreiches Survival- und Exploration-Spiel. Die Engine muss Erweiterungen erlauben, ohne dass die Grundlagen neu geschrieben werden. Dazu gehört: Die Welt wird nur über eine zentrale Command-Schicht verändert. So sind Physik, Wasser und gemeinsames Spielen später ohne Umbau des Kerns möglich.

## Eckdaten

| Eigenschaft | Festlegung |
| --- | --- |
| Genre | 3D Sandbox / Survival / Exploration |
| Perspektive | First Person |
| Grafik | Stilisiertes Voxel / Low Poly |
| Technik | TypeScript, Three.js, WebGL 2, Vite |
| Plattform | Desktop-Browser |
| Welt | Prozedural, seed-basiert, geschlossen. Form (Torus, später Kleinsche Flasche oder projektive Ebene), Größe und Seitenverhältnis stehen je Welt fest. 1 Block = 1 m (siehe [RICHTUNG.md](RICHTUNG.md), R2, R6 bis R8) |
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
- **2.0 Vertikale Welt:** Tiefenregionen, schwebende Inseln und hohe Atmosphäre als Teil derselben Welt, keine getrennten Dimensionen (R11). Fahrzeuge und andere Transportmittel.

## Offene Ideen

Am Anfang sollte es einfach etwas Minecraft-ähnliches werden. Beim Nachdenken hat sich gezeigt, dass wir bei null anfangen und deshalb nicht an Minecraft gebunden sind. Das Voxel-Format erlaubt viel mehr, als Minecraft heute tut. Die folgenden Ideen stammen aus der Zeit vor dem Konzept. Was davon inzwischen beschlossen ist, steht in [RICHTUNG.md](RICHTUNG.md). Sie sammeln, wohin die Engine und das Spiel sich entwickeln könnten, und welche Entscheidungen heute schon Türen offen halten.

**Architektur.** Die Welt könnte in würfelförmigen Chunks statt in hohen Säulen geladen werden (cubic chunks). Dann lassen sich Überhänge, tiefe Höhlen und schwebende Inseln ohne Sonderfälle darstellen. Die Biome müssten nicht fest vorgegeben sein. Stattdessen könnte ein Graph aus Parametern wie Temperatur, Feuchtigkeit und Höhe die Biome erst beim Erzeugen ergeben, so dass Übergänge fließend werden und neue Biome sich ergänzen lassen. Zum Bauen gehören strukturelle Berechnung, die Lasten und Halt verfolgt, und eulerische Flüssigkeiten, die sich über ein festes Raster ausbreiten. Die Voxel selbst könnten später in feinere Unterteilungen zerfallen (sub-voxel), damit Modelle, Erosion und weiche Formen möglich werden. Crafting könnte nicht aus festen Rezepten bestehen, sondern aus dem, was der Spieler mit Materialien und Werkzeugen tatsächlich tut. Die Welterzeugung könnte 3D-Rauschen nutzen statt nur einer Höhenkarte. Der Umfang dieser Ideen ist groß, deshalb sind sie hier nur als Richtung festgehalten.

**Spieldesign.** Der Fortschritt soll gut in die Welt eingebunden sein und sich nicht überspringen lassen. Wer ein Werkzeug haben will, muss das Material finden, das es braucht. Bei Updates sollen neue Inhalte mit bestehenden Welten und Bauwerken zusammenpassen, statt sie zu entwerten. Die Inhalte sollen zum Entdecken einladen. Die riesige, prozedural erzeugte Welt bekommt dadurch einen Sinn, weil es auch abseits der Hauptwege etwas zu finden gibt. Ein gutes Onboarding führt Neulinge, ohne sie an die Hand zu nehmen. Das Spiel soll sich mit der Zeit weiterentwickeln, statt eine feste Liste abzuhaken.

**Welt.** Denkbar sind mehrere Schichten schwebender Inseln in großer Höhe. Sie wären keine eigene Dimension, sondern Teil derselben Welt, die man über Türme, Wind oder Erkundung erreicht. Tiefliegende Höhlen könnten eigene Ökosysteme und Erze tragen. Der Nether wäre kein separater Raum, sondern ein Ort in der Welt, etwa eine vulkanische Region unter der Oberfläche oder an den Rändern. Wichtig ist außerdem, dass die Welt topologisch geschlossen bleibt (entschieden, siehe [RICHTUNG.md](RICHTUNG.md), R2): Was man am einen Ende verändert, hat Folgen am anderen, und es gibt keine künstlichen Grenzen oder Sprünge.
