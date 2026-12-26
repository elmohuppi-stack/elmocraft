# Entscheidungen

Die ersten Abschnitte sind die Vorlage vor Sprint 5 im Wortlaut (Ausgangslage und offene Fragen von damals). Was gilt, steht unter „Beschlossen“ und in den Abschnitten danach. Die Fragen D1 bis D8 und E1 bis E13 stehen mit Stand in der [archivierten Roadmap](archiv/ROADMAP-bis-2026-12-26.md), neuere Entscheidungen (ab E14) in der [ROADMAP.md](ROADMAP.md).

Drei Entscheidungen aus dem Plan-Review (L1, L4, L5) beeinflussen Datenformat, Mesh-Format und Umfang des MVP. Sie sollten fallen, bevor Sprint 5 beginnt, weil spätere Änderungen Chunk-Daten, Mesher und Speicherformat gleichzeitig betreffen. Jede Entscheidung hat Optionen, eine Empfehlung und offene Fragen.

Stand: beschlossen am 18.12.2026 (Empfehlungen übernommen, siehe Abschnitt „Beschlossen" am Ende). Stand 25.12.2026: L1 (Stufe 1), L4 und L5 sind umgesetzt. Gegner kamen später dazu (Sprint 9).

## Übersicht

| Nr. | Thema | Empfehlung | Aufwand |
| --- | --- | --- | --- |
| L1 | Beleuchtung | Voxel-Licht (Himmel + Blöcke) per Flood-Fill, zunächst pro Fläche, ohne Smooth Lighting und AO | ca. 2 Wochen, eigener Sprint 6a |
| L4 | Item-Modell, Rezepte, Block-Zustand | Getrennte Item-Registry mit String-Schlüsseln, Rezepte als Daten, minimale Block-Entities | in Sprint 5 enthalten (+ ca. 3 Tage Vorarbeit) |
| L5 | Gegner im MVP | Keine Gegner, dafür Tiere als Nahrungsquelle und ein Entity-Grundgerüst | ca. 1 Woche in Sprint 6 |

Abhängigkeiten: Nachtgegner brauchen Licht (L1, sie spawnen im Dunkeln). Fackeln und Beeren brauchen Nicht-Würfel-Geometrie (L2). Gekochtes Fleisch braucht den Ofen (L3/L4).

---

## L1: Beleuchtung

### Ausgangslage

Der Prototyp schattiert nur pro Würfelseite fest (oben 1.0, Seiten 0.8/0.68, unten 0.55). Höhlen sind genauso hell wie die Oberfläche. Ein Tag/Nacht-Zyklus über das Licht-Uniform würde alles gleichmäßig abdunkeln, Fackeln hätten keine Wirkung. Die Spezifikation verlangt „vorberechnete Lichtinformationen" und Fackeln als Lichtquellen.

### Optionen

**A: Kein Voxel-Licht.** Globaler Helligkeitsfaktor für Tag/Nacht. Tiefe unter der Oberfläche dunkelt Höhlen ab (Höhenwert der Spalte als Näherung). Fackeln als wenige dynamische Punktlichter im Shader (z. B. die 8 nächsten).
- Vorteil: schnell (wenige Tage), kein Einfluss auf Chunk- und Mesh-Format.
- Nachteil: Lichtkanten stimmen nicht (Höhleneingänge, Überhänge, Gebäude innen), Fackeln wirken nur im Umkreis weniger Lichter, Bauen mit Licht fühlt sich falsch an.

**B: Nur Himmelslicht pro Spalte.** Ein Block ist hell, wenn über ihm nichts Festes liegt, sonst dunkel. Keine Ausbreitung.
- Vorteil: einfach, plausible Höhlen und Dächer.
- Nachteil: harte Kanten, kein Blocklicht, Fackeln bleiben dynamisch.

**C: Voxel-Licht per Flood-Fill.** Pro Block zwei Werte 0–15: Himmelslicht und Blocklicht. Ausbreitung per Breitensuche, über Chunk-Grenzen, aktualisiert bei Änderungen.
- Vorteil: das, was Spieler von einem Voxel-Spiel erwarten; Fackeln, Höhlen und Gebäude funktionieren; Nachtgegner können lichtabhängig spawnen.
- Nachteil: größter Aufwand, verändert Chunk-Daten, Mesher und Shader.

### Empfehlung: C, in zwei Stufen

**Stufe 1 (MVP):**
- Pro Chunk ein `Uint8Array` Licht (hohes Nibble Himmel, niedriges Nibble Block), 32 KiB zusätzlich.
- Licht wird nicht gespeichert, sondern nach dem Laden aus den Blockdaten berechnet.
- Beim Generieren: Himmelslicht von oben, dann Breitensuche. Licht reicht höchstens 15 Blöcke, deshalb genügt ein Nachbarring von einem Chunk. Das bedeutet einen zusätzlichen Ladering (Generierung R+2 statt R+1).
- Mesher bekommt das Licht mit Polsterung wie die Blöcke und schreibt pro Fläche den Lichtwert des angrenzenden Luftblocks in ein Vertex-Attribut. Greedy Merge fasst nur Flächen mit gleichem Lichtwert zusammen. Das erzeugt mehr Quads, bleibt aber deutlich unter dem Würfel-pro-Block-Ansatz. Das ist zu messen.
- Shader: `licht = max(himmel * tagFaktor, block * warmFarbe)` mit gammakorrigierter Kurve statt linear.
- Änderungen: begrenzte Breitensuche (hinzufügen und entfernen) auf dem Hauptthread, danach Remesh der betroffenen Chunks (bis zu vier Nachbarn).

**Stufe 2 (nach MVP):** Smooth Lighting pro Vertex und Ambient Occlusion. Das widerspricht dem Greedy Merge teilweise; üblicher Weg: nur Flächen mit identischen Vertex-Werten zusammenfassen und messen, ob der Gewinn reicht.

### Offene Fragen

- Reicht Stufe 1 (flache Lichtstufen pro Fläche) optisch für den MVP, oder ist weiches Licht Pflicht?
- Sollen dynamische Lichter (Spieler mit Fackel in der Hand) zusätzlich zum Voxel-Licht existieren? Empfehlung: nein im MVP.
- Terminierung: eigener Sprint 6a vor Survival, statt „Beleuchtung" in Sprint 6.

---

## L4: Item-Modell, Rezepte und Block-Zustand

### Ausgangslage

Blöcke haben `Uint16`-IDs (Enum). Die Spezifikation spricht von „30 Block-/Itemtypen", Werkzeuge, Nahrung und Barren sind aber keine Blöcke. `BlockDefinition` hat Härte, aber keine Drops, keinen Werkzeugtyp, und die Härte wird noch nirgends benutzt. Rezeptformat und Werkbank-Pflicht sind offen. Der Ofen braucht Zustand (Inhalt, Brennzeit), den das Datenmodell nicht kennt.

### Entscheidung 1: Item-Registry

| Option | Beschreibung | Bewertung |
| --- | --- | --- |
| A | Blöcke und Items teilen einen numerischen ID-Raum (z. B. Items ab 4096) | einfach, aber numerische IDs sind an die Reihenfolge im Code gebunden |
| B | Getrennte `ItemRegistry`, Items mit String-Schlüsseln (`voxel:iron_pickaxe`), Blöcke verweisen über `placesBlock` | datengetrieben, stabil für Spielstände |

**Empfehlung: B.** Zusätzlich Regel für Spielstände: Gespeichert wird je Welt eine Palette (Schlüssel → numerische ID). So bleiben alte Chunks gültig, wenn neue Blöcke oder Items hinzukommen oder umsortiert werden. Das ist heute noch nicht der Fall: die Enum-Reihenfolge wäre sonst Teil des Speicherformats. Bis zur Persistenz (Sprint 7) gilt mindestens „IDs nur anhängen, nie ändern".

Vorschlag für die Datenform:

```ts
interface ItemDefinition {
  key: string;            // 'voxel:stone'
  name: string;
  maxStack: number;       // Werkzeuge 1
  placesBlock?: BlockType;
  tool?: { type: 'pickaxe' | 'axe' | 'shovel'; tier: number; speed: number; durability: number };
  food?: { hunger: number; heal?: number };
}
interface BlockDefinition {            // Ergänzungen
  toolType?: 'pickaxe' | 'axe' | 'shovel';
  minTier?: number;                    // ab welcher Werkzeugstufe es Drops gibt
  drops: { item: string; count: number; chance?: number }[];
}
interface ItemStack { key: string; count: number; durability?: number }
```

Abbauzeit = `Härte / Werkzeuggeschwindigkeit` (Faust 1), mit Fortschrittsanzeige. Das ersetzt das jetzige Sofort-Abbauen.

### Entscheidung 2: Rezepte

Rezepte als Daten (JSON/TS-Objekte), drei Arten:
- **Geformt** (Muster mit Schlüsselzeichen), **formlos** (Zutatenliste).
- **Station:** `hand` (2×2-Raster im Inventar) oder `workbench` (3×3).
- **Schmelzen** (Ofen): Eingabe, Ergebnis, Zeit, plus Brennstofftabelle. Das ist kein Crafting-Rezept; die Spezifikation vermischt beides („Eisenerz + Ofen → Eisenbarren").

### Entscheidung 3: Block-Zustand

Für den MVP nur **Block-Entities** als `Map<Index, Daten>` pro Chunk (Ofen, ggf. Truhe), zusammen mit dem Chunk gespeichert, nur in geladenen Chunks aktiv. Block-Metadaten pro Zelle (Ausrichtung, Wachstumsstufe) werden zurückgestellt, bis Landwirtschaft oder gerichtete Blöcke gebraucht werden.

### Offene Fragen

- **Inventargröße:** Die Spezifikation nennt „36 Inventarplätze" und „9 Hotbar-Plätze" getrennt, die MVP-Tabelle „36 Plätze und 9 Hotbar". Gemeint sind 36 insgesamt (27 + 9) oder 45 (36 + 9)? Empfehlung: 36 insgesamt, wie üblich.
- Soll der Ofen im MVP Brennstoff brauchen (Holzkohle/Holz), oder sofort schmelzen? Empfehlung: Brennstoff, es ist wenig zusätzlicher Code und gibt der Progression Gewicht.
- Truhen im MVP? Sie sind in der Spezifikation nicht erwähnt, aber für Lagerung fast zwingend. Empfehlung: Truhe als zweites Block-Entity.

---

## L5: Gegner im MVP

### Ausgangslage

Die Spezifikation ist widersprüchlich: Survival nennt „Gefahren durch Gegner" und „Angreifen", die Nicht-Ziele schließen „komplexe Gegner-KI" aus, Tiere und Gegner stehen unter „erste inhaltlich erweiterte Version". Außerdem ist „Brot" als Nahrung genannt, Landwirtschaft aber ausgeschlossen. Es gibt noch kein Entity-System, weder für Rendering noch Physik.

### Optionen

**A: Keine Kreaturen im MVP.** Nahrung nur aus Äpfeln und Beeren.
- Vorteil: kleinster Umfang.
- Nachteil: Hunger ist nur ein Timer; kein Grund für Waffen; Spiel wirkt leer.

**B: Friedliche Tiere, keine Gegner.** Schwein und Schaf als Nahrungsquelle, Entity-Grundgerüst.
- Vorteil: schließt den Nahrungskreislauf (jagen → rohes Fleisch → Ofen → gekochtes Fleisch) und nutzt den Ofen aus L4. Das Grundgerüst trägt später Gegner.
- Nachteil: ca. 1 Woche zusätzlich; Entity-Rendering und -Spawning sind neu.

**C: Tiere und ein einfacher Nachtgegner.** Verfolgen und Nahkampf.
- Vorteil: echte Gefahr und Waffen-Progression.
- Nachteil: braucht Licht (L1) für das Spawnen im Dunkeln, Kampfsystem (Schaden, Rückstoß, Tod/Respawn), Balancing. Das Risiko der Planung steigt deutlich.

### Empfehlung: B

- **Nahrung im MVP:** Apfel (Chance beim Abbauen von Blättern), rohes und gekochtes Fleisch. **Brot und Beeren entfallen** im MVP (Landwirtschaft und Nicht-Würfel-Geometrie kommen später).
- **Entity-Grundgerüst:** gemeinsame `VoxelBody`-Klasse für AABB-Bewegung und Kollision, aus `Player` herausgelöst. Der Spieler nutzt sie weiter. Kreaturen aus einfachen Quadern (Farbflächen), kein externes Modellformat.
- **Zustandsmaschine:** Idle, Wandern, Fliehen wie in der Spezifikation; Fressen entfällt zunächst.
- **Begrenzung:** harte Obergrenze aktiver Kreaturen, Spawn nur in Chunks nahe am Spieler, Despawn ohne Speicherung (Kreaturen werden im MVP nicht persistiert).
- **Spieler schlägt:** einfacher Nahkampf mit Schaden nach Werkzeug; Tier flieht.
- **Gegner:** nach dem MVP (Version 1.1), zusammen mit lichtabhängigem Spawn.

### Offene Fragen

- Ist Spannung im MVP wichtig genug, um Option C zu rechtfertigen (zusätzliche 2–3 Wochen)?
- Sollen Tiere gespeichert werden? Empfehlung: nein im MVP.

---

## Vorgeschlagene neue Reihenfolge

| Sprint | Inhalt |
| --- | --- |
| 5 | Item-Registry, Rezeptsystem, Inventar-UI, Abbauzeit und Drops, Werkbank, Ofen (Block-Entity) |
| 6a | Voxel-Licht Stufe 1 (L1), Nicht-Würfel-Geometrie für Fackeln (L2) |
| 6b | Survival-Werte, Tag/Nacht, Nahrung, Entity-Grundgerüst mit Tieren (L5/B), Sound |
| 7 | Persistenz inkl. Palette, Block-Entities, Menüs, Einstellungen |
| 8 | Tests, Performance, Release |

Damit verschiebt sich der MVP gegenüber dem ursprünglichen 12-Wochen-Plan realistisch auf etwa 16–20 Wochen.

## Beschlossen (18.12.2026)

1. **L1 Beleuchtung:** Option C, Stufe 1 im eigenen Sprint 6a. Voxel-Licht (Himmel und Block, 0–15) per Flood-Fill, pro Fläche, ohne Smooth Lighting und AO. Dynamische Lichter wie Fackeln in der Hand sind im MVP ausgeschlossen.
2. **L4 Item-Modell:** Option B. Getrennte `ItemRegistry` mit String-Schlüsseln, Weltpalette für die Speicherung, bis Sprint 7 gilt „IDs nur anhängen, nie ändern". Inventar mit 36 Plätzen insgesamt (27 + 9 Hotbar). Der Ofen braucht Brennstoff. Die Truhe ist im MVP als zweites Block-Entity enthalten.
3. **L5 Gegner:** Option B. Friedliche Tiere (Schwein, Schaf) mit einem Entity-Grundgerüst, keine Gegner im MVP. Gegner folgen in Version 1.1 mit lichtabhängigem Spawn. Tiere werden nicht gespeichert.

Die neue Reihenfolge der Sprints steht in „Vorgeschlagene neue Reihenfolge" und ist in [PLAN.md](PLAN.md) übernommen.

## Mesh-Verfahren: Greedy Merge (beschlossen)

Entscheidung durch den Projektleiter: **Option A**. Das Block-Gitter bleibt die Wahrheit, der Mesher bleibt Greedy Merge für Würfel (`src/meshing/GreedyMesher.ts`). Nicht-Würfel-Formen bekommen einen eigenen Mesh-Durchgang (F21). Marching Cubes und Dual Contouring werden nicht umgesetzt. Surface Nets über dem Gitter bleibt als Option B offen, falls der weichere Look später gewünscht wird. Begründung und Vergleich: siehe [FEATURE-IDEEN.md](FEATURE-IDEEN.md), Abschnitt A2.

## Statik: Modell „Reichweite“ (umgesetzt 20.12.2026, zur Bestätigung)

### Was am bisherigen Modell falsch war

1. **Fundament über die Säule.** Ein Block galt als Fundament, wenn seine Säule lückenlos massiv bis y=0 reicht. In echtem Gelände trifft das nur auf etwa 37 % der Bodenspalten zu, der Rest hat Höhlen darunter. Über Höhlen zählte das Gelände selbst als Bauwerk. Die Prüfung lief in den Boden hinein, überschritt die Obergrenze und gab auf. Folge: Ob ein Turm fällt, hing davon ab, ob unter ihm eine Höhle liegt. Die flachen Testwelten hatten keine Höhlen, deshalb fiel das in den Tests nicht auf.
2. **Last über einen Baum.** Jeder Block gab sein Gewicht an genau einen Elternblock weiter. Das Ergebnis hing von der Prüfreihenfolge ab (behoben in PR #9, das Grundproblem aber nicht).
3. **Last ist global.** Ein Block ganz oben verändert die Last ganz unten. Jede Änderung musste das ganze Bauwerk neu rechnen.

### Gewählt: natürliches Gelände als Anker, Reichweite je Material

- Jeder Chunk merkt sich, welche Blöcke gebaut sind (`Chunk.placed`, im Spielstand als Liste `placed`). Alles, was über die Command-Schicht gesetzt wird, ist gebaut. Generiertes Gelände nicht.
- Natürliches Gelände ist immer verankert. Die Prüfung betritt es nie, nur die Gruppe gebauter Blöcke um eine Änderung.
- Jeder gebaute Block hat einen Wert: die Reichweite, die ihm noch bleibt. Auf einem Anker bekommt er seine Materialreichweite. Auf einem gebauten Block bekommt er min(eigene, darunter). Seitlich bekommt er min(eigene, Nachbar) − 1. Unter 0 fällt er.
- Das Prinzip kennt man aus Valheim (Stabilität nimmt mit Abstand zum Boden ab). Es ist für Spieler lesbar, das Ergebnis ist eindeutig (ein Fixpunkt, unabhängig von der Reihenfolge), es sind nur kleine ganze Zahlen, und die Rechnung bleibt in der Gruppe gebauter Blöcke.

Bewusst verworfen:
- **Echte Last (Gewicht, Kräfte, Spannungen).** Physikalisch reizvoll, aber global, teuer und für Spieler schwer vorherzusagen. Eine echte Lastverteilung ist ein Fluss- bzw. Gleichungsproblem über das ganze Bauwerk.
- **Fundament über Säulen.** Siehe oben, funktioniert nicht mit Höhlen.
- **Gelände ebenfalls fallen lassen.** Höhlendecken und Überhänge würden beim Erkunden einstürzen. Wenn gewünscht, kommt das als eigene, lokale Regel (siehe unten).

Kosten: Gemessen in Tests mit rund 3000 gebauten Blöcken unter 1,5 s unter Volllast der Testsuite, allein deutlich schneller. Grenze: 16 384 gebaute Blöcke pro Gruppe, darüber wird nicht geprüft.

### Was als Nächstes kommen kann, und wie

| Problem | Wann es auftritt | Lösung |
|---|---|---|
| Spielstände von vor dieser Version | Alles gilt dort als natürlich und hält | Hinnehmen. Neu gebaute Blöcke werden normal geprüft. |
| Fackeln, Türen, Leitern auf fallenden Blöcken | Ihr Halteblock fällt, sie schweben | Regel „hängt an“: nicht massive Blöcke fallen als Item, wenn ihr Halteblock verschwindet. Gleiche Command-Schicht. |
| Hängende Bauteile (Ketten, Lampen, Seile) | Von oben hängen trägt heute nicht | Eigene Verbindungsart „von oben“ mit eigenem Abzug pro Block. |
| Balken und Stützen (F11) | Größere Spannweiten bauen | Eigenes Material mit hoher Reichweite, oder Bonus in Balkenrichtung. Passt direkt ins Modell. |
| Teilblöcke (Stufe, Treppe, Tür) | Tragen heute wie volle Blöcke | Pro Block festlegen, ob er nach oben und zur Seite trägt (Tür: nein). |
| Explosionen, Feuer | Viele Blöcke auf einmal weg | Mehrere Änderungen in einem Command bündeln und eine Prüfung mit allen Startpunkten machen (analyzeStructure kann das schon). |
| Sehr große Bauwerke | Über 16 384 gebaute Blöcke | Inkrementelle Rechnung wie beim Licht (nur betroffene Werte neu ausbreiten), oder über mehrere Frames verteilen. |
| Chunk-Grenzen | Ungeladener Nachbar gilt als Anker | Beim Laden eines Chunks die Gruppen an der Grenze einmal nachprüfen. |
| Fallende Blöcke | Kollision mit Spieler und Tieren, Landung auf Teilblöcken und in Wasser | Mit F13 (Fluid) und der Spielerphysik zusammen lösen. Schaden durch Treffer. |
| Höhleneinsturz | Gelände soll manchmal fallen | Getrennte Regel nur für lockeres Material (Sand, Kies) im Gelände, nur lokal um den Abbau. |
| Koop (später) | Alle müssen dasselbe Ergebnis sehen | Ist schon vorbereitet: Ergebnis hängt nur vom Weltzustand ab, ganze Zahlen, Einstürze laufen als Commands. Nur der Host rechnet. |
| Bauen ist schwer zu lesen | Spieler sehen den Wert nicht | Statik-Ansicht wie in Valheim: Blöcke beim Bauen nach Restwert einfärben (grün bis rot). |

Offen für die Bestätigung: die Reichweiten je Material, und ob Gelände (Sand, Kies) später einstürzen soll.

## Richtung: Weltsimulation, Labor, Torus (20.12.2026)

Entscheidung durch den Projektleiter, Begründung und Schritte in [RICHTUNG.md](RICHTUNG.md):

1. **R1:** Die Browser-Version ist ein Labor für das Weltmodell. Neue Spielinhalte ruhen, bis das Weltmodell steht.
2. **R2:** Die Welt ist geschlossen; die erste Form ist der Torus (X und Z wiederholen sich, Y offen). Die Form ist je Welt festgelegt (22.12.: Kleinsche Flasche und projektive Ebene später; 25.12.: projektive Ebene entfällt, siehe E12 in der ROADMAP). Ersetzt die Empfehlung „unbegrenzt“ aus D2.
3. **R3:** Rust-Kern. Weltdaten, Generator, Licht, Meshing und Simulation in Rust, im Browser als WebAssembly. Später Renderer mit wgpu für Browser und Desktop.
4. **R4:** Alte Welten werden nicht umgewandelt. Neu anfangen, der heutige Stand bleibt als Git-Tag „Prototyp 01“.
5. **R5:** Chunk-Größe vorläufig 32³ (25.12., gemessen gegen 16³, siehe IMPLEMENTATION.md). Offen: Licht je Würfel.
6. **R6:** Umfang je Welt verschieden, in X und Z getrennt (22.12.). 2²² = 4 194 304 Blöcke je Richtung ist nur die Obergrenze der Adressierung.
7. **R7:** Ein Block ist 1 m.
8. **R8:** Höhe der Welt höchstens 2²² Blöcke, Y von −2²¹ bis 2²¹ − 1. Y hängt nicht vom Umfang ab (22.12.); die spielbare Höhe ist offen.

A2 (Gitter ist die Wahrheit) bleibt gültig.
