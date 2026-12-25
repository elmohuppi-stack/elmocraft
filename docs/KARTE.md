# 2D-Kartenprototyp

ROADMAP Schritt 4 (K22). Grundlage für die Design-Note E6 und für Generator v7. Code in `karte/`, gehört noch nicht zum Spiel. Bilder erzeugen mit `npm run karte -- eins,zwei,drei` (nach `karte-bilder/`, etwa 9 s je Seed).

## Stufe 1: die ganze Welt in einem Stück (25.12.2026)

1024 × 1024 Zellen auf dem Torus; bei 65 536 Blöcken Umfang ist eine Zelle 64 Blöcke groß.

1. **Gelände:** periodisches Gradientenrauschen auf zufällig versetzten Stützpunkten, Koordinaten in zwei Größen verzerrt, 62 % Meer, Gebirgszüge als Grate.
2. **Senken:** kleine werden mit Sediment gefüllt, ab 30 m Tiefe bleibt ein See.
3. **Klima:** ein warmer und ein kalter Gürtel. Luft nimmt über dem Meer Feuchte auf und verliert sie über Land, beim Aufsteigen besonders. Passat nach Westen, sonst Westwind.
4. **Flüsse:** vom Meer aus entwässert (Priority-Flood), Abfluss ist der aufsummierte Regen.

Geprüft in `tests/karte/`: gleicher Seed gleiche Welt, keine Naht am Weltrand, jede Landzelle erreicht das Meer ohne bergauf zu fließen, hinter Gebirgen ist es trockener, keine rechnerabhängigen Math-Funktionen.

## Rückmeldung 1 (25.12.): Kontinente eckig, oft waagrecht oder senkrecht

Ursache: Das Rauschen lag auf einem regelmäßigen Gitter, bei nur drei Zellen je Umfang sieht man es in der Form der Kontinente. Jetzt sind die Stützpunkte versetzt. Gedrehte Rauschlagen wurden verworfen, sie wiederholen das Muster mehrfach über die Welt.

## Offen

- **Ansehen und beurteilen** (Projektleiter): Gefallen Kontinente, Gebirge, Flüsse und Klima?
- **Bekannte Schwächen:** auf flachen Ebenen laufen manche Flüsse noch parallel und gerade; Klimagrenzen sind stellenweise noch deutlich; kein Verdunsten aus Seen, keine echte Erosion (keine eingeschnittenen Täler).
- **Stufe 2:** 2²² Blöcke mit einer feineren Stufe je Region, die sich an die grobe hält, ohne Naht an Regionsgrenzen. Erst danach ist die Abnahme von Schritt 4 erfüllt und E6 geschrieben.
