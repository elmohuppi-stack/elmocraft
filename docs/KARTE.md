# 2D-Kartenprototyp

Schritt 4 der [alten Roadmap](archiv/ROADMAP-bis-2026-12-26.md) (K22), Übernahme ins Spiel in Schritt 4 der [aktuellen](ROADMAP.md). Grundlage für die Design-Note E6 und für Generator v7. Code in `karte/`, gehört noch nicht zum Spiel. Bilder erzeugen mit `npm run karte -- eins,zwei,drei` (nach `karte-bilder/`, etwa 9 s je Seed).

## Stufe 1: die ganze Welt in einem Stück (25.12.2026)

1024 × 1024 Zellen auf dem Torus; bei 65 536 Blöcken Umfang ist eine Zelle 64 Blöcke groß.

1. **Gelände:** periodisches Gradientenrauschen auf zufällig versetzten Stützpunkten, Koordinaten in zwei Größen verzerrt, 62 % Meer, Gebirgszüge als Grate.
2. **Senken:** kleine werden mit Sediment gefüllt, ab 30 m Tiefe bleibt ein See.
3. **Klima:** ein warmer und ein kalter Gürtel. Luft nimmt über dem Meer Feuchte auf und verliert sie über Land, beim Aufsteigen besonders. Passat nach Westen, sonst Westwind.
4. **Flüsse:** vom Meer aus entwässert (Priority-Flood), Abfluss ist der aufsummierte Regen.

Geprüft in `tests/karte/`: gleicher Seed gleiche Welt, keine Naht am Weltrand, jede Landzelle erreicht das Meer ohne bergauf zu fließen, hinter Gebirgen ist es trockener, keine rechnerabhängigen Math-Funktionen.

## Rückmeldung 1 (25.12.): Kontinente eckig, oft waagrecht oder senkrecht

Ursache: Das Rauschen lag auf einem regelmäßigen Gitter, bei nur drei Zellen je Umfang sieht man es in der Form der Kontinente. Jetzt sind die Stützpunkte versetzt. Gedrehte Rauschlagen wurden verworfen, sie wiederholen das Muster mehrfach über die Welt.

## Stufe 2: die große Welt (25.12.2026)

2²² Blöcke je Richtung. Die grobe Karte hat 1024 Zellen zu 4096 Blöcken, die feine Stufe (`karte/fein.ts`) rechnet jeden Punkt einzeln.

## Design-Note E6 (angenommen am 25.12.)

Frage: Wie passt die feine Stufe an Regionsgrenzen zur groben (K4)?

**Antwort: Es gibt keine Regionsfenster.** Jeder Punkt ist eine Funktion aus seiner Lage und der groben Karte. Damit entfallen Fenstergröße, Überlappung und Tests für Fensterränder.

| Feld | Herkunft |
|---|---|
| Meereshöhe, Sedimentfüllung, Fließrichtung, Wasserspiegel, Abfluss | global, grobe Karte |
| Gelände | dieselbe Funktion wie grob, dazu Wellen von 2048 bis 32 Blöcken |
| Hauptflüsse und Seen | je grober Zelle ein Lauf zur nächsten, als Tal mit Gerinne ins Gelände geschnitten |
| Nebenflüsse | je grober Zelle 8 × 8 Stützpunkte, die in den Hauptlauf münden; hängt nur von der Zelle und ihren Nachbarn ab |
| Temperatur, Regen | grob, dazwischen gemittelt; Temperatur nach der feinen Höhe berichtigt |

Damit man weder Zellen noch gerade Strecken sieht, werden die Wasserläufe verbogen (sieben Größen von Schlingen).

Geprüft in `tests/karte/fein.test.ts`: gleicher Punkt unabhängig von der Reihenfolge, kein Sprung am Weltrand und an Zellgrenzen, Hauptflüsse führen bis ins Meer Wasser und ihr Spiegel fällt.

## Offen

- **Abgenommen am 25.12.**, mit den folgenden Mängeln als Arbeit für Generator v7. `npm run karte -- eins,zwei,drei` schreibt je Welt die ganze Karte und drei Ausschnitte (`-region` 262 144, `-nah` 32 768, `-ganznah` 4096 Blöcke).
- **Höhen passen nicht zum Spiel:** Die Karte hat Berge bis etwa 3000 m, die Welt des Spiels ist 256 Blöcke hoch. Vor Generator v7 zu entscheiden.
- **Wasserstufen:** Berühren sich zwei Gewässer mit verschiedenem Spiegel, gilt der tiefere. Im Testlauf bis 14 m, an unter 1 % der Stellen.
- **Aussehen:** Talränder wirken wie Gräben, Bäche enden stumpf, das Innere großer Ebenen ist eintönig, Klimazonen sind nah betrachtet nur breite Farbflecken. Keine echte Erosion.
- **Tempo:** etwa 15 µs je Spalte, also rund 4 ms je 16 × 16 Blöcke allein für die Karte. Noch nicht in Rust.
- **Nur quadratische Welten:** X und Z getrennt (R6) fehlt.
