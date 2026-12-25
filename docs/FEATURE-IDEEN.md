# Feature-Ideen nach dem MVP

Sammlung von Erweiterungen, die das Spielen nach dem MVP (Sprint 1–8) besser machen. Ausgangspunkt ist ein Vergleich mit Minecraft: Was macht dort den Reiz aus, und was davon passt zu unserer [Vision](VISION.md)? Ziel ist **keine Minecraft-Kopie**, sondern ein Grund, weiterzuspielen: Spannung, Fortschritt und Entdeckung.

Stand: 25.12.2026, Spalte „Stand“ in der Übersicht. Die Beschreibungen darunter sind die ursprünglichen Ideen. Neue Spielinhalte ruhen, bis das Weltmodell steht ([RICHTUNG.md](RICHTUNG.md), R1); die Reihenfolge am Ende ist damit überholt.

## Ausgangslage

Stand bei der ersten Sammlung (18.12.2026): Welt mit 5 Biomen und Höhlen, Werkzeuge (Holz, Stein, Eisen), Werkbank, Ofen, Truhe, Fackeln mit Voxel-Licht, Gesundheit und Hunger, Schwein und Schaf, Tag/Nacht, Persistenz, Kreativmodus.

Die größte Lücke: Die Nacht ist nur dunkel, Erze gibt es nur zwei, und es fehlt ein langfristiges Ziel. Das Spiel ist eine schöne Sandbox, aber noch kein spannendes Survival-Spiel.

## Übersicht

| Nr. | Feature | Bereich | Wirkung | Aufwand (grob) | Abhängigkeit | Stand |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Nachtgegner | Survival | sehr hoch | 1–2 Wochen | Entity-Grundgerüst, Licht (vorhanden) | umgesetzt |
| F2 | Schwert und Kampf | Survival | hoch | 2–3 Tage | F1 | umgesetzt |
| F3 | Bett und Schlafen | Survival | hoch | 2–3 Tage | Nicht-Würfel-Geometrie (vorhanden) | umgesetzt |
| F4 | Mehr Erze und Werkzeugstufen | Progression | sehr hoch | 3–5 Tage | Generatorversion erhöhen | umgesetzt |
| F5 | Rüstung | Progression | mittel | 3–4 Tage | F1, F4 | umgesetzt |
| F6 | Fließendes Wasser und Lava | Welt | hoch | 1–2 Wochen | Licht-Update bei Lava | offen |
| F7 | Landwirtschaft | Welt | mittel | 1 Woche | Block-Ticks | offen |
| F8 | Strukturen (Ruinen, Minen, Dungeons) | Entdeckung | hoch | 1–2 Wochen | Truhen-Loot, Generatorversion | offen |
| F9 | Wetter | Atmosphäre | mittel | 3–5 Tage | – | offen |
| F10 | Schönere Tiermodelle | Atmosphäre | mittel | 2–3 Tage | – | offen |
| F11 | Mehr Baublöcke | Bauen | hoch | 1 Woche | Nicht-Würfel-Geometrie, Blockrotation | teilweise (Tür, Treppe, Stufe, Glas) |
| F12 | Dekorpflanzen | Bauen/Welt | mittel | 2 Tage | gekreuzte Flächen (vorhanden) | offen |
| F13 | Erfahrung, Karte, Kompass | Komfort | mittel | 3–5 Tage | – | offen |
| F14 | Items in der Welt, Partikel | Spielgefühl | mittel | 3–4 Tage | Entity-Grundgerüst | umgesetzt |
| F15 | Schritt- und Umgebungsgeräusche | Atmosphäre | niedrig–mittel | 2 Tage | – | offen |
| F16 | Onboarding und Hinweise | Einstieg | hoch | 2–3 Tage | – | umgesetzt |
| F17 | Harte Erze brauchen Werkzeugstufe | Progression | hoch | in F4 enthalten | F4 | umgesetzt |
| F18 | Bau-Stabilität | Bauen | sehr hoch | 1–2 Wochen | A1 (Command-Schicht) | umgesetzt, Werte unbestätigt (D6) |
| F19 | Seltene Vorkommen in Biomen | Entdeckung | hoch | 3–5 Tage | F4, Generatorversion | teilweise (Kristall nur tief unten) |
| F20 | Koop-Multiplayer im Browser | Gemeinsam | sehr hoch | 4–8 Wochen | A1, A3 | offen |
| F21 | Nicht-Würfel-Blöcke (Treppen, Lagerfeuer, Türen u. a.) | Bauen | hoch | 3–5 Tage Basis, dann je 0,5–3 Tage | A2, Zustandsbits | teilweise (Treppe, Stufe, Tür) |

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

---

## Neue Ideen aus der Minecraft-Analyse

Die folgenden Punkte stammen aus einer Analyse, was bei Minecraft strukturell nicht funktioniert und was dagegen in elmocraft besser gemacht werden kann. Unterscheidung: Ein Punkt ist ein **Fehler**, wenn er jeden Spieler stört (z. B. unklare Einführung, Stufen, die man überspringen kann). Er ist ein **Wunsch**, wenn er Geschmackssache ist (z. B. Bossgegner alle zwei Stunden).

### F16: Onboarding und Hinweise

Minecrafts Fortschrittssystem meldet nur nachträglich, was man getan hat, und sagt nicht, was als Nächstes zu tun ist. Ein neuer Spieler ohne Wiki ist ohne Führung.

- Kontextuelle Hinweise, die einmal erscheinen: erstes Holz → Werkbank, erste Nacht → Fackel, erster Höhleneingang → Erze.
- Optionale Anzeige „Nächster Ziel“ (ein Satz), abschaltbar.
- Taste H zeigt die Steuerung und die wichtigsten Rezepte erneut.
- Hinweise sind Daten (Text pro Auslöser), kein fest verdrahteter Code.

Abnahme: Ein neuer Spieler kommt ohne Wiki von Holz bis zur ersten Fackel, ohne zu raten.

### F17: Harte Erze brauchen Werkzeugstufe

Heute kann man Erze mit jedem Werkzeug abbauen, und Stufen sind damit dekorativ. Ergänzung zu F4:

- Eisenerz braucht Steinspitzhacke, Kristall braucht Eisenspitzhacke oder besser.
- Rüstung aus Kristall (F5) verlangt eine Eisenstufe, die man vorher erreicht haben muss.
- Ein Werkzeug, das zu schwach ist, erzeugt einen Hinweis statt stillen Fehlschlags.

Abnahme: Ohne passendes Werkzeug fällt kein Erz heraus, und die Meldung nennt das benötigte Werkzeug.

### F18: Bau-Stabilität

Heute ist ein Bauwerk optisch eine Ansammlung von Würfeln ohne Konsequenzen. Die einfache Form der Physik-Idee:

- Ein Block braucht eine Verbindung zum Boden über benachbarte Blöcke. Wird ein Stützblock entfernt, prüft das Spiel per Flood-Fill (mit Obergrenze, z. B. 512 Blöcke), ob der Rest noch verankert ist.
- Ist er es nicht, fällt der Teil als Items oder fallende Blöcke herunter.
- Anker sind Boden, Pfeiler und Bedrock. Balken und Stützen (F11) können die Reichweite erhöhen.
- Die Prüfung läuft nur bei Änderungen, nicht jeden Frame.
- Komplexe Spannungs- und Druckberechnung ist nicht Teil dieses Features.

**Stufe 2: Strukturelle Last (rudimentär)**

Erweiterung der Verankerung um eine einfache Lastrechnung:

1. **Freie Blöcke fliegen nicht.** Ein Block ohne Verbindung zum Boden oder zu einem Anker fällt sofort herunter.
2. **Last wird nach unten weitergegeben.** Jeder Block trägt sein Eigengewicht plus die Last aller Blöcke darüber. Die Last läuft über die Stützen nach unten, bis zum Boden oder Anker.
3. **Tragfähigkeit pro Material.** Jeder Block hat einen Grenzwert. Holz trägt weniger als Stein, Stein weniger als Eisen (Richtwerte, vor Umsetzung festlegen).
4. **Versagen:** Überschreitet ein Block oder mehrere Blöcke an einer Stelle ihren Grenzwert, fällt alles, was darüber liegt, bis zu dieser Stelle herunter. Der Rest des Bauwerks bleibt stehen.
5. **Seitliche Verteilung** (optional, später): Balken und Platten verteilen die Last auf mehrere Stützen, statt sie senkrecht weiterzugeben.

Offene Fragen vor der Umsetzung:

- Gewicht: Ist jeder Block gleich schwer, oder zählen Materialien unterschiedlich?
- Versagen: Fällt nur der überlastete Teil, oder der gesamte Teil über dem Versagenspunkt? Die Beschreibung spricht für Letzteres.
- Rechenaufwand: Die Last muss bei jeder Änderung neu berechnet werden. Begrenzung pro Bauwerk nötig (Obergrenze an Blöcken, verteilt über Ticks).

Empfehlung: Stufe 1 (Verankerung) zuerst, Stufe 2 (Last) direkt danach in Sprint 11, auf der Command-Schicht aus A1.

Abnahme Stufe 1: Ein Turm fällt, wenn man den Sockel entfernt; ein Dach über Pfeilern hält. Kein Ruckeln bei großen Bauwerken.
Umsetzung (Stand dieser Version): Modell „Reichweite“, Begründung und Ausblick in docs/DECISIONS.md, Abschnitt „Statik“.
- Anker ist natürliches Gelände (vom Generator erzeugt) und unbekannter Boden an ungeladenen Chunks. Gelände fällt nie.
- Nur gebaute Blöcke unterliegen der Statik. Jeder Chunk merkt sich, welche Blöcke gebaut sind, auch im Spielstand.
- Jedes Material hat eine Reichweite: so weit darf es seitlich über eine Stütze hinausragen. Sand, Kies, Glas 1; Erde, Gras, Schnee 2; Holz und alles andere 4; Stein, Kohle 6; Eisen, Gold, Kristall 8.
- Wer auf etwas steht, behält höchstens den Rest-Wert darunter. Ein Turm auf dem Boden trägt sich beliebig hoch. Ein Block auf einem Armende kann nicht weiter ausragen.
- Laub trägt nicht und fällt nicht. Hängen von oben trägt nicht.
- Eingestürzte Blöcke fallen als physische Blöcke, die zellenweise nach unten gleiten und im Gitter landen. Kollision kommt später.

Abnahme: Ein Turm fällt komplett, wenn man den untersten Block abbaut, auch über Höhlen. Ein Sandarm hält einen Block, Stein sechs. Ein Erde-Überhang fällt, wenn man die Verbindung trennt. Eine Holzbrücke hält zwischen Pfeilern mit bis zu 8 Feldern Abstand.

Abhängigkeit: A1 (Änderungen laufen über die Command-Schicht, sonst ist die Prüfung nicht sauber auslösbar).

### F19: Seltene Vorkommen in Biomen

Heute lohnt sich Erkunden nur an festen Strukturen. Die Welt soll auch außerhalb davon Gründe bieten:

- Gebirge: seltene Kristall-Adern, die nur tief und in Gebirgsbiomen vorkommen.
- Wüste: Lehmvorkommen und Kakteen-Varianten für bestimmte Rezepte.
- Sumpf: seltene Pflanzen, die Heilmittel ergeben.
- Vorkommen sind seed-basiert und deterministisch. Jede Konfiguration gehört zur Generatorversion.

Abnahme: Ein Spieler, der nur die Oberfläche erkundet, findet mindestens einen seltenen Rohstoff pro Biom in einer Entfernung, die sich lohnt.

### F20: Koop-Multiplayer im Browser

Ein Wunsch, der sich mit der Browser-Stärke verträgt: Eine Gruppe öffnet denselben Link und spielt gemeinsam in einer Welt. Multiplayer ist hier kein Addon für die Endphase, aber auch kein Projekt für den Anfang. Die Architektur wird so vorbereitet, dass Koop später ohne Umbau des Kerns kommt (siehe A1 bis A3).

- Modell: Ein Browser ist Host und hält die Welt. Andere verbinden sich als Gäste.
- Verbindung: direkt per WebRTC (ohne eigenen Server) oder über einen kleinen Relay-Server mit WebSockets, falls Netzwerke die direkte Verbindung blockieren.
- Welt-Speicherung nur beim Host (IndexedDB). Verlässt der Host das Spiel, endet die Sitzung für alle. Host-Wechsel ist nicht Teil der ersten Version.
- Erster Umfang: bis zu 4 Spieler, gemeinsame Welt, Blöcke und Tiere synchron, Chat optional.

Abnahme: Zwei Browser in verschiedenen Netzwerken sehen dieselben Blöcke, Tiere und Änderungen mit spürbarer Verzögerung unter 150 ms.

---

### F21: Nicht-Würfel-Blöcke

Bauwerke wirken erst wohnlich, wenn es Treppen, Stufen, Türen und Lagerfeuer gibt. Die Idee: Jede Form ist eine Liste von Boxen. Diese Liste dient gleichzeitig der Darstellung, der Kollision und der Auswahl. Das Gitter bleibt die Wahrheit (A2).

**Formklassen:**

- **Würfel:** wie bisher, mit Greedy Merge.
- **Kreuz:** zwei gekreuzte Flächen, transparent. Vorhanden für Fackel und Pflanzen.
- **Boxen:** eine oder mehrere Teilboxen, z. B. Stufe (halber Block), Treppe (zwei Boxen), Tür (dünne Box).
- **Verbindend:** Form hängt von Nachbarn ab, z. B. Zaun, Glasscheibe, Gitter. Nachbarwechsel ändert das Mesh des Blocks.

**Zustand:** Ausrichtung und Hälfte brauchen Zustandsbits, z. B. als eigenes Byte-Array pro Chunk. Varianten wie Stufe oder Kreuz bekommen eigene Block-IDs. Das passt zu L4 (Block-Entities nur minimal). Neue IDs werden nur angehängt, nie umsortiert.

**Beispiele:**

- **Lagerfeuer:** zwei bis drei gekreuzte Holzboxen, Flamme als Kreuz-Fläche mit animierter UV, Lichtquelle, Rauchpartikel (F14). Gameplay: Fleisch grillen, ohne Ofen.
- **Treppe:** zwei Boxen, vier Ausrichtungen. Innen- und Außenecken später.
- **Stufe:** halbe Box, oben oder unten über Zustandsbit.
- **Zaun:** Pfosten plus Verbindungen zu Nachbarn (verbindend).
- **Tür:** zwei Blöcke (unten und oben), offen oder geschlossen über Zustandsbit. Der Zustand wird im Koop über Commands aus A1 synchronisiert.
- **Leiter, Hebel, Fackel an der Wand:** Ausrichtung an einer Wand, dünne Box.

**Auswirkungen:**

- **Kollision und Auswahl:** Die Boxen aus der Form werden genutzt, nicht das Gitter.
- **Stabilität (F18):** Jede Form braucht ein Flag „trägt“. Stufe und Zaun tragen nicht, ein Vollblock trägt.
- **Licht:** Das Flag `opaque` aus der Registry reicht.
- **Mesh:** Nicht-Würfel-Blöcke laufen aus dem Greedy-Durchgang heraus und bekommen einen eigenen Durchgang, wie Kreuz-Blöcke heute.

Abnahme: Ein Spieler kann eine Treppe bauen und darauf laufen, eine Tür öffnen und schließen, und ein Lagerfeuer brennt mit Licht und Flamme. Kollision entspricht der Form, nicht dem Würfel.

Abhängigkeit: A2 (Gitter bleibt Wahrheit), für Türen A1 (Command-Schicht) und für Stabilität F18.

---

## Architekturentscheidungen (Vorschlag vom 18.12.2026)

Stand 25.12.2026: A1 (Command-Schicht) ist für Blöcke und Öfen umgesetzt, A2 (Gitter ist die Wahrheit) beschlossen, A3 (IDs, Zufall, Ticks) umgesetzt mit Lücken (ROADMAP K19). A4 (Wasser) ist offen.

Diese Punkte entscheiden, ob ein Feature später günstig oder nur mit einem Umbau kommt. Sie sind bewusst zusammen gedacht.

### A1: Weltänderungen laufen über eine Command-Schicht

Alle Änderungen an der Welt (Block setzen, Block abbauen, Entity bewegen, später Wasser fließen lassen) laufen über eine einzige Funktion `applyCommand`. Mesher, Licht, Persistenz und später Netzwerk hängen an dieser Schicht, nicht direkt an der Welt.

- Nutzen: F18 Stabilität, F6 Wasser, F20 Koop und Undo nutzen dieselbe Stelle.
- Multiplayer bedeutet dann nur, Commands zu übertragen, statt Weltzustand.
- Aufwand: Umbau der Engine-Schicht, grob 1–2 Wochen. Dieser Umbau ist ein Kernumbau und sollte vor Sprint 11 passieren, bevor weitere Systeme direkt an der Welt hängen.

**Empfehlung: Ja, jetzt.**

### A2: Das Block-Gitter bleibt die Wahrheit

Blöcke bleiben diskrete Würfel-Daten. Das ist die Grundlage für Crafting, Bauen, Licht, Stabilität und Koop, denn auf einem Gitter sind diese Regeln einfach, deterministisch und billig.

- Mesh: Greedy Merge für Würfel (bereits in DECISIONS L1 vorgesehen). Nicht-Würfel-Formen wie Treppen und Zäune als eigene Mesh-Varianten.
- Glatte Oberflächen für Gelände wären möglich, indem man Surface Nets über dem Gitter als reine Darstellungsschicht legt. Die Daten bleiben unverändert.
- Marching Cubes oder Dual Contouring als Ersatz für das Würfel-Gitter würden die Wahrheit in ein Dichtefeld verlegen. Das verdoppelt die Regeln für Bauen und Stabilität und ist teuer, ohne dass Spieler Bauen ohne Gitter wollen.

**Empfehlung: Gitter als Wahrheit, Greedy Merge jetzt, Surface Nets später optional.**

### A3: Multiplayer-Vorbereitung jetzt, Netcode später

Vier Punkte kosten jetzt wenig und sind für Koop entscheidend:

- Commands aus A1 statt direkter Änderungen.
- Stabile Entity-IDs, die bei der Erstellung vergeben werden.
- Zufall: Weltgenerierung bleibt seed-basiert und deterministisch. Spielzufall (Schaden, Drops, Spawns) läuft über eine zentrale Zufallsquelle pro Welt.
- Zeit: Spiellogik läuft in festen Ticks, nicht pro Frame.

Der eigentliche Koop-Netcode (F20) ist ein Addon und kommt nach Sprint 13.

**Empfehlung: Die vier Punkte beim Umbau mitnehmen, Koop als F20 spät einplanen.**

### A4: Wasser auf dem Gitter

Wasser als Zellautomat auf dem Block-Gitter (F6) ist mit A1 sauber integrierbar. Ein Fluid-Solver mit Druck ist später denkbar, dann aber als eigenes Modul über dem Gitter, ohne Änderung an Mesher oder Daten. Komplexe Wasserphysik ist damit kein Hindernis, sondern eine spätere Erweiterung.

**Empfehlung: Zellautomat in F6, Solver nur bei Bedarf.**

---

## Vorschlag für die Reihenfolge

| Sprint | Inhalt | Ergebnis |
| --- | --- | --- |
| 9 Gefahr | F1 Nachtgegner, F2 Schwert, F3 Bett | Die Nacht ist spannend |
| 10 Fortschritt | F4 Erze und Werkzeuge, F17 harte Erze, F5 Rüstung, F14 Items und Partikel | Klare Progression |
| 11a Architektur | A1 Command-Schicht, A3 Vorbereitung (IDs, Zufall, Ticks) | Kernumbau, Grundlage für Stabilität, Wasser und Koop |
| 11 Bauen | F18 Bau-Stabilität, F21 Nicht-Würfel-Blöcke, F11 Baublöcke, F12 Dekorpflanzen, F10 Tiermodelle | Bauwerke wirken wohnlich und haben Konsequenzen |
| 12 Lebendige Welt | F6 Flüssigkeiten, F7 Landwirtschaft, F9 Wetter, F16 Onboarding | Welt verändert sich, Einstieg ist geführt |
| 13 Abenteuer | F8 Strukturen, F19 seltene Vorkommen, F13 Erfahrung, Karte, Kompass, F15 Geräusche | Entdecken lohnt sich |
| nach 13 | F20 Koop-Multiplayer | Gemeinsam im Browser spielen |

## Bewusst nicht geplant

Redstone, Verzauberungen und weitere Dimensionen. Jedes davon ist ein großes eigenes Projekt. Multiplayer ist nicht mehr ausgeschlossen: Er ist als F20 eingeplant, und die Architektur (A1 bis A3) wird so vorbereitet, dass er ohne Umbau des Kerns kommt.
