export const CHUNK_SIZE = 16;
/** Fernsicht: Gelände als reine Höhenfläche bis so viele Chunks um den Spieler. */
export const FAR_CHUNKS = 48;
/** Fernsicht-Stücke sind so viele Chunks breit. */
export const FAR_BLOCK_CHUNKS = 8;
/** Abstand der Höhenproben in Blöcken. */
export const FAR_STEP = 4;
export const FAR_BLOCKS = FAR_CHUNKS * CHUNK_SIZE;
/** Fernsicht Stufe 2: grobes Raster (alle 16 Blöcke) bis so viele Chunks um den Spieler. */
export const FAR2_CHUNKS = 160;
export const FAR2_BLOCK_CHUNKS = 32;
export const FAR2_STEP = 16;
export const FAR2_BLOCKS = FAR2_CHUNKS * CHUNK_SIZE;
export const CHUNK_HEIGHT = 256;
/** Höhe der Welt vor Version 4: alte Spielstände werden beim Laden auf diese Höhe aufgefüllt. */
export const LEGACY_CHUNK_HEIGHT = 128;
export const SEA_LEVEL = 42;
export const GENERATOR_VERSION = 6;
export const DEFAULT_VIEW_DISTANCE = 6;
/**
 * Sekunden zwischen den Prüfungen des Autosaves. Gespeichert wird nur, wenn sich seit dem letzten
 * Speichern etwas geändert hat (Welt oder Spielerstand). Kurz genug, damit ein Schließen der Seite
 * höchstens wenige Sekunden Arbeit kostet (Phase 0, B5).
 */
export const AUTOSAVE_SECONDS = 2;
