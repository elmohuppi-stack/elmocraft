# Feature-Ideen nach dem MVP

Sammlung von Erweiterungen, die das Spielen nach dem MVP (Sprint 1–8) besser machen. Ausgangspunkt ist ein Vergleich mit Minecraft: Was macht dort den Reiz aus, und was davon passt zu unserer [Vision](VISION.md)? Ziel ist **keine Minecraft-Kopie**, sondern ein Grund, weiterzuspielen: Spannung, Fortschritt und Entdeckung.

Stand: 18.12.2026. Sprint 9 (F1 Nachtgegner, F2 Schwert, F3 Bett) und Sprint 10 (F4 Erze und Werkzeuge, F5 Rüstung, F14 Items und Partikel) sind umgesetzt, Details in [IMPLEMENTATION.md](IMPLEMENTATION.md). Alle anderen Features sind noch offen.

## Ausgangslage

Vorhanden sind: Welt mit 5 Biomen und Höhlen, Werkzeuge (Holz, Stein, Eisen), Werkbank, Ofen, Truhe, Fackeln mit Voxel-Licht, Gesundheit und Hunger, Schwein und Schaf, Tag/Nacht, Persistenz, Kreativmodus.

Die größte Lücke: Die Nacht ist nur dunkel, Erze gibt es nur zwei, und es fehlt ein langfristiges Ziel. Das Spiel ist eine schöne Sandbox, aber noch kein spannendes Survival-Spiel.

## Übersicht

| Nr. | Feature | Bereich | Wirkung | Aufwand (grob) | Abhängigkeit |
| --- | --- | --- | --- | --- | --- |
| F1 | Nachtgegner | Survival | sehr hoch | 1–2 Wochen | Entity-Grundgerüst, Licht (vorhanden) |
| F2 | Schwert und Kampf | Survival | hoch | 2–3 Tage | F1 |
| F3 | Bett und Schlafen | Survival | hoch | 2–3 Tage | Nicht-Würfel-Geometrie (vorhanden) |
| F4 | Mehr Erze und Werkzeugstufen | Progression | sehr hoch | 3–5 Tage | Generatorversion erhöhen |
| F5 | Rüstung | Progression | mittel | 3–4 Tage | F1, F4 |
| F6 | Fließendes Wasser und Lava | Welt | hoch | 1–2 Wochen | Licht-Update bei Lava |
| F7 | Landwirtschaft | Welt | mittel | 1 Woche | Block-Ticks |
| F8 | Strukturen (Ruinen, Minen, Dungeons) | Entdeckung | hoch | 1–2 Wochen | Truhen-Loot, Generatorversion |
| F9 | Wetter | Atmosphäre | mittel | 3–5 Tage | – |
| F10 | Schönere Tiermodelle | Atmosphäre | mittel | 2–3 Tage | – |
| F11 | Mehr Baublöcke | Bauen | hoch | 1 Woche | Nicht-Würfel-Geometrie, Blockrotation |
| F12 | Dekorpflanzen | Bauen/Welt | mittel | 2 Tage | gekreuzte Flächen (vorhanden) |
| F13 | Erfahrung, Karte, Kompass | Komfort | mittel | 3–5 Tage | – |
| F14 | Items in der Welt, Partikel | Spielgefühl | mittel | 3–4 Tage | Entity-Grundgerüst |
| F15 | Schritt- und Umgebungsgeräusche | Atmosphäre | niedrig–mittel | 2 Tage | – |

Die Aufwände sind Schätzungen für einen Entwickler mit KI-Unterstützung, keine Zusage.

---

## Spannung und Survival

### F1: Nachtgegner

Ein bis zwei Gegnerarten im eigenen Stil (kein Zombie- oder Creeper-Nachbau). Sie spawnen bei niedrigem Licht (Blocklicht und Himmelslicht unter einer Schwelle), also nachts an der Oberfläche und jederzeit in Höhlen. Einfache KI: wandern, Spieler in Reichweite verfolgen, Nahkampfangriff. Bei Tag an der Oberfläche verschwinden oder fliehen.

- Macht Fackeln, Unterkunft und Werkzeuge erst wichtig.
- Baut auf `VoxelBody` und der Spawn-Logik der Tiere auf.
- Im Kreativmodus und auf einer Stufe „Friedlich“ abschaltbar (Einstellung).
- Offen: Gegner speichern oder wie Tiere beim Entladen verwerfen? Empfehlung: verwerfen.

Abnahme: Gegner spawnen nur im Dunkeln, nie in beleuchteten Bereichen; Obergrenze gleichzeitiger Gegner; Spieler kann sterben und respawnt.

### F2: Schwert und Kampf

Schwert in den Stufen Holz, Stein, Eisen (später F4). Schaden je Stufe, kurzer Rückstoß, Treffer-Feedback (rotes Aufblinken, Sound). Abklingzeit zwischen Schlägen.

### F3: Bett und Schlafen

Bett aus Holz und Wolle (Schafe geben Wolle). Nachts schlafen überspringt bis zum Morgen, wenn kein Gegner in der Nähe ist. Das Bett setzt den Respawnpunkt.

---

## Fortschritt

### F4: Mehr Erze und Werkzeugstufen

Neue Erze in der Tiefe, z. B. Gold und ein eigenes seltenes Material (Kristall) ganz unten, eventuell nur in bestimmten Biomen (Gebirge). Werkzeugkette Holz → Stein → Eisen → Kristall; jede Stufe kann bestimmte Erze abbauen.

- Generatoränderung: `GENERATOR_VERSION` erhöhen, Golden-Test aktualisieren.
- Rezepte als Daten ergänzen.

### F5: Rüstung

Helm, Brust, Hose, Schuhe aus Eisen und Kristall. Reduziert Schaden. Braucht eigene Rüstungsplätze im Inventar.

### F13: Erfahrung, Karte und Kompass

Erfahrungspunkte für Abbau seltener Erze, besiegte Gegner und Schmelzen. Kompass zeigt zum Spawn bzw. Bett. Optionale Karte (Draufsicht der erkundeten Chunks).

---

## Lebendige Welt

### F6: Fließendes Wasser und Lava

Flüssigkeiten breiten sich in Stufen aus (Quelle plus z. B. 7 Fließstufen), fließen nach unten und zur Seite. Eimer zum Schöpfen und Ausgießen. Lava leuchtet und verursacht Schaden; Wasser auf Lava ergibt Stein.

- Braucht Block-Ticks mit begrenztem Budget pro Frame.
- Risiko: Performance bei großen Fluten. Updates begrenzen und im Worker oder verteilt rechnen.

### F7: Landwirtschaft

Hacke, Ackerboden, Samen aus Gras, Weizen mit Wachstumsstufen, Brot. Tiere mit Futter vermehren.

### F8: Strukturen zum Entdecken

Wüstenruinen, verlassene Minen in Höhlen, kleine Dungeons mit Schatztruhen (Loot-Tabellen als Daten). Strukturen seed-basiert und reproduzierbar platzieren.

### F9: Wetter

Regen (im Gebirge Schnee), später Gewitter. Partikel, Himmelsfarbe, Geräusch. Regen löscht keine Fackeln (Einfachheit).

### F10: Schönere Tiermodelle

Tiere aus mehreren Teilen (Körper, Kopf, Beine) mit einfacher Laufanimation. Tiere vom Blocklicht beleuchten (offen aus Sprint 6b).

---

## Bauen

### F11: Mehr Baublöcke

Treppen, Stufen, Türen, Zäune, Leitern, Ziegel, farbige Wolle. Braucht Blockzustände (Ausrichtung, offen/geschlossen) und weitere Nicht-Würfel-Geometrie. Türen und Treppen haben großen Einfluss darauf, wie gemütlich Bauwerke wirken.

### F12: Dekorpflanzen

Blumen, hohes Gras, Pilze als gekreuzte Flächen wie bei Fackeln. Biomabhängig generiert.

---

## Spielgefühl

### F14: Items in der Welt und Partikel

Abgebaute Blöcke fallen als kleine, sich drehende Items heraus und werden beim Darüberlaufen aufgesammelt. Bruchpartikel beim Abbauen. Items können per Taste fallengelassen werden.

### F15: Schritt- und Umgebungsgeräusche

Schrittgeräusche je nach Untergrund, Höhlenatmosphäre (Hall, Tropfen), Vögel bei Tag.

---

## Vorschlag für die Reihenfolge

| Sprint | Inhalt | Ergebnis |
| --- | --- | --- |
| 9 Gefahr | F1 Nachtgegner, F2 Schwert, F3 Bett | Die Nacht ist spannend |
| 10 Fortschritt | F4 Erze und Werkzeuge, F5 Rüstung, F14 Items und Partikel | Klare Progression |
| 11 Bauen | F11 Baublöcke, F12 Dekorpflanzen, F10 Tiermodelle | Bauwerke wirken wohnlich |
| 12 Lebendige Welt | F6 Flüssigkeiten, F7 Landwirtschaft, F9 Wetter | Welt verändert sich |
| 13 Abenteuer | F8 Strukturen, F13 Erfahrung, Karte, Kompass, F15 Geräusche | Entdecken lohnt sich |

## Bewusst nicht geplant

Redstone, Verzauberungen, weitere Dimensionen und Multiplayer. Jedes davon ist ein großes eigenes Projekt; laut [VISION.md](VISION.md) gehören Dimensionen und Multiplayer frühestens zu 2.0.
