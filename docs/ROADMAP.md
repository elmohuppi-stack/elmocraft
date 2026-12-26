# Roadmap

Stand: 26.12.2026, nach einer Durchsicht von Code, Tests und Doku. Diese Datei sagt, **was als Nächstes kommt und warum**. Wohin das Projekt will, steht in [RICHTUNG.md](RICHTUNG.md), wie es gebaut ist, in [IMPLEMENTATION.md](IMPLEMENTATION.md).

Erledigtes und die Begründungen zu B1 bis B12, K1 bis K25, D1 bis D8 und E1 bis E13 stehen im [Archiv](archiv/ROADMAP-bis-2026-12-26.md). Die Nummern laufen hier weiter.

## Wo das Projekt steht

Seit dem 26.12. ist die Würfelwelt das normale Spiel: Würfel zu 32³ ohne Höhengrenze, Licht, Flächen und Gelände in Rust, drei Weltformen ohne Naht, Fernsicht in 3D, dazu das ganze bisherige Spiel (Abbauen, Handwerk, Statik, Tiere, Gegner, Speichern).

Schutz, Tests und Messung sind seit dem 26.12. auf der Würfelwelt, die drei Formen der Ferne sind gebaut und warten auf das Urteil (E17). **Flüsse, Seen und Klima**, der Kern der Idee, gibt es weiterhin nur im [Kartenprototyp](KARTE.md).

## Leitlinien

1. **Fehler vor Funktionen.** Was Spielstände gefährdet, kommt zuerst.
2. **Risiko vor Reihenfolge.** Was das Projekt kippen kann, wird früh mit einem kleinen Versuch geprüft.
3. **Abnahme vor Status.** Ein Schritt ist erst fertig, wenn seine Abnahme erfüllt ist.
4. **Umschalten erst mit allem Zubehör** (neu). Ersetzt etwas Neues das Alte, ziehen Schutz, Tests und Messung vorher um.
5. **Abweichungen werden aufgeschrieben** (neu). Wer von einer Entscheidung abweicht, trägt das hier ein.
6. **Versuche haben ein Ende** (neu). Jeder Versuch endet mit einer Entscheidung. Was verliert, wird entfernt.
7. **Doku folgt dem Code im selben PR.** Erledigtes wandert ins Archiv.

## Reihenfolge

| Schritt | Inhalt | Abnahme |
| --- | --- | --- |
| **1 Absichern** | B13 bis B18, Generatorversion (K26), Golden-Test für das Gelände (K27) | Zu jedem Fehler gibt es einen Test. Eine Würfelwelt lässt sich exportieren und wieder einspielen. Eine unbeabsichtigte Änderung am Gelände lässt die CI fehlschlagen. |
| **2 Richtig messen** | Messung und Schutztests auf die Würfelwelt umstellen (K29), Speicher begrenzen (K28) | Median, p95 und Maximum der Würfelwelt stehen in IMPLEMENTATION.md. Veränderte Würfel außer Reichweite verlassen den Arbeitsspeicher. |
| **3 LOD-Vergleich** | Drei Formen der Ferne bei gleichem Detail je Sichtwinkel, siehe unten | Alle Varianten sind im Spiel umschaltbar und gemessen. Der Projektleiter hat sie gespielt und entschieden (E17). |
| **4 Flüsse, Seen, Klima** | Kartenprototyp in den Rust-Generator, vorher Höhen und Sichtweite festlegen (E18) | Flüsse enden im Meer oder in Seen, Leeseiten sind trocken, keine Kante an Weltrand oder Zellgrenzen. Golden-Test für die neue Version. |
| **5 Meilenstein „Kleine Welt“** | Kleine geschlossene Welt mit Gebirge, Fluss, Höhlen, dauerhafter Basis und Fernsicht | Eine Stunde am Stück mit echter Maus gespielt. Danach wird über alles Weitere neu entschieden, auch E17 noch einmal bestätigt. |
| **6 Danach** | Füllstand, fließendes Wasser, vertikale Welt (RICHTUNG, Schritte 5 bis 7) | Nach RICHTUNG |

**Pausiert bis nach Schritt 5:** neue Arbeit an Kleinscher Flasche und projektiver Ebene. Beide bleiben wählbar. Neue Spielinhalte ruhen weiter (R1).

## Schritt 1: Fehler

**Erledigt am 26.12.** (B13 bis B19, K26, K27, der E4-Teil aus K30), Tests in `e2e/wuerfel-schutz.e2e.ts`, `tests/cubes/archive.test.ts` und `tests/kern/terrain.test.ts`. Dabei entschieden: E15, neue Welten haben 65 536 Blöcke (Empfehlung, vom Projektleiter nicht widersprochen).

| Nr. | Problem | Beleg |
| --- | --- | --- |
| B13 | Öfen laufen nur im Grundrechteck. Westlich von x = 0, nördlich von z = 0 und jenseits der anderen Ränder stehen sie still, und der Start liegt nahe an 0. | nachgestellt: Glas bei x = 100, nichts bei x = −300 |
| B14 | Eine Welt ist durch Seed, Form und Größe bestimmt. Eine neue Welt mit gleichem Seed öffnet die alte, benennt sie um und ignoriert den gewählten Modus. In der Säulenwelt war das gelöst (D7). | nachgestellt |
| B15 | Der Weltname geht verloren, wenn die zuletzt gespielte Welt ohne Angaben in der Adresse geöffnet wird. | nachgestellt |
| B16 | Ohne IndexedDB bleibt das Spiel bei „Welt wird generiert …“ stehen, ohne Meldung. | nachgestellt |
| B17 | Würfelwelten haben keinen Export, das Menü nennt ihn aber als Sicherung. Auch die Vorschläge („Wüste und Gebirge“) beschreiben noch den alten Generator. | Code |
| B18 | `elmo_kern.wasm` hat keinen Hash im Namen und keine Cache-Regel. Nach einem Deploy kann neuer Code auf einen alten Kern treffen. | Antwort des Servers geprüft |
| B19 | Ließ sich ein Spielstand nicht laden, lief das Spiel trotzdem an; die erste Änderung überschrieb ihn. | Code |

**E16, entschieden am 26.12.:** Die Säulenwelt (`?alt=1`) bleibt, ist aber eingefroren. Sie bekommt keine neuen Funktionen, nur Reparaturen, wenn Spielstände in Gefahr sind. Nach Schritt 5 wird neu entschieden.

## Schritt 2: Messen

**Erledigt am 26.12.** (K28, K29): Messung und Schutztests laufen auf der Würfelwelt, die Werte stehen in [IMPLEMENTATION.md](IMPLEMENTATION.md), veränderte Würfel weit weg verlassen den Arbeitsspeicher. Zu E19 zeigt die Messung keinen Grund, die Weltdaten in den Kern zu holen. Die Würfelwelt lädt samt Ferne in 6 bis 14 s, ähnlich wie die alte; die Ladezeit im LOD-Vergleich mitmessen.

## Befunde zur Architektur

**K26 Der Generator der Würfelwelt ist nicht versioniert (hoch, Schritt 1).** Jeder Würfel speichert `GENERATOR = 1`, aber nichts liest den Wert. Ändert sich das Gelände in Schritt 4, stehen gespeicherte Würfel in fremder Umgebung. Das widerspricht R9 und D4. Lösung: Version in die Metadaten der Welt, prüfen beim Laden, Umgang mit alten Welten nach E14.

**K27 Das neue Gelände hat keinen Golden-Test (hoch, Schritt 1).** `kern/golden.txt` prüft Hash, altes Rauschen und Würfelformat, nicht `terrain.rs`. Außerdem rechnet das Gelände mit Gleitkommazahlen. Dass Rust nativ und WebAssembly dasselbe liefern, ist dafür nicht geprüft. Lösung: Prüfsummen einiger Würfel je Form, nativ und in der `.wasm`.

**K28 Der Speicher wächst mit jeder Änderung (mittel, Schritt 2).** Alle veränderten Würfel werden beim Start geladen und bleiben im Speicher. Schritt 1c hatte das für die Säulenwelt behoben.

**K29 Tests und Messung prüfen die falsche Welt (hoch, Schritt 2).** `npm run messung` und fast alle Browsertests zu Speichern, zwei Tabs und Export laufen mit `?alt=1`. Für die Würfelwelt gibt es keine vergleichbare Bildzeit. Die Kartentests brauchen zudem ein höheres Zeitlimit: Einer schlug auf einem ausgelasteten Rechner fehl.

**K30 Zwei Entscheidungen sind ohne Vermerk anders umgesetzt (mittel).** Die Weltdaten liegen in JavaScript statt in einer WASM-Instanz (E9), siehe E19. Zeitstempel je Region und Ablage für Anomalien (E4) fehlen im Speicher der Würfelwelt; sie kommen in Schritt 1 dazu, solange das Format ohnehin angefasst wird.

**K31 Die Statik rechnet je gesetztem Block die ganze Gruppe neu (mittel, vor Schritt 5).** Unter starker Fremdlast war sie in der Würfelwelt bei 4000 und 16 000 Blöcken etwa 1,4- bis 1,6-mal so langsam wie in der Säulenwelt. In Schritt 2 sauber messen, dann schrittweise rechnen (K20).

**K32 Karte und Gelände haben verschiedene Maßstäbe (hoch, vor Schritt 4).** Die Karte hat Berge bis etwa 3000 m, das Gelände endet bei 416, die Fernsicht reicht 2560 Blöcke weit und nur von −64 bis 448. RICHTUNG verlangt einen Berg in 10 km Entfernung. Siehe E18.

**K33 Die Fernsicht verteilt ihr Detail ungleich (mittel, Schritt 3).** Siehe den nächsten Abschnitt.

## Schritt 3: LOD-Vergleich

Wie die Ferne aussieht, prägt die Seele des Spiels. Deshalb wird es nicht am Schreibtisch entschieden: Mehrere Möglichkeiten werden gebaut, der Projektleiter spielt sie und entscheidet danach (26.12.).

### Regel für alle Varianten: gleich viel Detail je Grad

Idee des Projektleiters: Jedes Grad des Blickfelds soll etwa gleich viel Detail enthalten. Ein Stück Welt bekommt so viel Detail, wie Blickwinkel darauf entfällt.

- **Maß:** Zellgröße geteilt durch Entfernung. Doppelt so weit weg heißt doppelt so große Zellen.
- **Große Sichtweite wird billig:** Jede Verdopplung der Entfernung kostet etwa gleich viel. Teuer ist das Detail selbst: doppelt so fein heißt etwa viermal so viele Flächen.
- **Nur die Entfernung zählt, nicht die Blickrichtung.** Sonst würde sich die Welt beim Umsehen verändern.
- **Reicht die Leistung nicht, wird alles gleichmäßig gröber,** statt dass eine Entfernung einbricht. Das ergibt eine einzige verständliche Einstellung.
- **Ausnahmen werden ausprobiert:** etwas mehr Detail für Bauten des Spielers und für Umrisse vor dem Himmel.

Die heutige Fernsicht folgt der Regel nur teilweise. Berechnet aus `farView.ts`, Sichtweite 6, Bild 800 Pixel hoch:

| Entfernung | Zelle | Sichtwinkel | Größe im Bild |
| --- | --- | --- | --- |
| 127 | 1 Block | 0,45° | 4 Pixel |
| 159 | 2 | 0,7° | 7 Pixel |
| **160** | **8** | **2,9°** | **26 Pixel** |
| 319 | 8 | 1,4° | 13 Pixel |
| 640 | 32 | 2,9° | 26 Pixel |
| 2560 | 32 (gröbste Stufe) | 0,7° | 7 Pixel |

Bei rund 160 Blöcken springt die Zellgröße also von 2 auf 8, die Stufe mit 4 fehlt dort. Am Horizont ist das Bild dagegen feiner als in der Mitte, weil es über 32 Blöcken keine Stufe gibt.

### Drei Formen

| Form | Idee | Stärke | Schwäche |
| --- | --- | --- | --- |
| **1 Nur Polygone** | Freie Flächen, die der wahren Geländeform folgen | Beste Umrisse, ruhige Ferne | Keine Klötze von Weitem. Es muss gelöst werden, wie aus Fläche beim Näherkommen Klötze werden. Bauten können verschwimmen. |
| **2 Klötze, dann Polygone** | Nah gröbere Klötze, weiter weg Flächen | Voxel-Gefühl in der Nähe, weiche Berge am Horizont | Zwei Stile in einem Bild, der Wechsel darf nicht auffallen |
| **3 Nur Klötze** | Immer größere Klötze, ohne Obergrenze | Eine Sprache für die ganze Welt, einfachster Aufbau | Umrisse werden stufig, flache Hänge zu Terrassen, Stufenwechsel fallen eher auf |

Das heutige Spiel ist Form 3 mit einer Obergrenze von 32 Blöcken. Taste V zeigt Vorläufer der Formen 2 und 1. Sie kennen aber nur „voll“ oder „leer“ und deshalb fast nur 45°-Flächen. Echte freie Polygone brauchen die genaue Geländehöhe aus dem Generator.

Das Gitter bleibt in allen Formen die Wahrheit (A2). Es geht nur um die Darstellung.

### Ablauf

1. **Regel einbauen:** ein Wert für das Detail je Grad, keine übersprungene Stufe, keine Obergrenze der Zellgröße. *Stand 26.12.: Der Wert ist eingebaut (Taste B), ab „2° je Zelle“ wird keine Stufe mehr übersprungen. Die Obergrenze von 32 Blöcken besteht noch.*
2. **Übergänge:** weiches Überblenden zwischen den Stufen, für alle Formen gleich. *Erledigt am 26.12.*
3. **Drei Formen mal drei Feinheiten** (etwa 0,5°, 1° und 2° je Zelle), im Spiel umschaltbar. Werden die Zellen im Bild sehr klein, sehen alle drei Formen fast gleich aus. Der Vergleich zeigt also auch, wie viel die Wahl der Form überhaupt ausmacht. *Gebaut am 26.12. (V: Form, B: Feinheit). Die Obergrenze von 32 Blöcken je Klotz besteht noch; bei 2560 Blöcken Sichtweite wirkt sie sich kaum aus (E18).*
4. **Gleiche Bedingungen:** gleicher Seed, gleiche Stellen (Ebene, Berggipfel, Küste, schwebende Insel, eigenes Bauwerk), dazu Gehen und Fliegen.
5. **Messen:** Bildzeit, Dreiecke, Aufbauzeit und Speicher.
6. **Entscheiden (E17).** Die Verlierer werden entfernt. Nach Schritt 4 wird mit dem neuen Gelände noch einmal hingesehen.

Fragen beim Ansehen: Fühlt sich die Ferne wie dieselbe Welt an? Erkennt man Orte und eigene Bauten wieder? Stört etwas beim Näherkommen? Macht der Blick neugierig?

## Offene Entscheidungen

| Nr. | Frage | Empfehlung | Nötig vor |
| --- | --- | --- | --- |
| E14 | Was geschieht mit Würfelwelten beim neuen Generator? | Einmal bewusst neu anfangen, mit Ankündigung und Export. Danach wird jede veröffentlichte Version eingefroren. | Schritt 4 |
| E17 | Welche Form hat die Ferne, und wie fein ist sie? | Keine. Entscheidung nach dem Vergleich. | Ende Schritt 3 |
| E18 | Wie hoch ist die Welt, wie weit reicht die Sicht? | Projektleiter (26.12.): höchste Berge um 3000 m, 1000 m immer wieder, 500 m sehr häufig; Sicht so weit wie irgend möglich, die Höhen werden nicht gestaucht. Versuch mit `?berge=1`, siehe IMPLEMENTATION.md. Die Web-Version ist das Labor, das Spiel wird später heruntergeladen und hat dann mehr Spielraum. | Schritt 4 |
| E19 | Weltdaten in JavaScript lassen oder wie in E9 in den Kern holen? | Lassen, bis die Messung in Schritt 2 einen Grund zeigt. Dann E9 anpassen oder umsetzen. | Ende Schritt 2 |

## Später

Reihenfolge und Inhalt nach [RICHTUNG.md](RICHTUNG.md), Spielideen in [FEATURE-IDEEN.md](FEATURE-IDEEN.md). Offen aus der Zeit davor: Balancing (Hunger, Gegner, Tiere), Reichweiten der Statik (D6), Gestaltung der Gegner (D1), restliche Commands vor Koop (K19).
