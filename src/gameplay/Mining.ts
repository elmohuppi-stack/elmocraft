import { BlockRegistry, dropKeys } from '../blocks/BlockRegistry';
import { makeStack, materialName, type ItemStack, type ToolProps } from '../items/Items';
import { worldRandom } from '../core/Random';

/** Geschwindigkeit der bloßen Hand. */
export const HAND_SPEED = 1;

/** Abbauzeit in Sekunden: Härte geteilt durch die Werkzeuggeschwindigkeit (Faust 1). */
export function breakTime(blockId: number, tool: ToolProps | null): number {
  const d = BlockRegistry.get(blockId);
  if (!Number.isFinite(d.hardness)) return Infinity;
  const speed = tool && d.tool === tool.kind ? tool.speed : HAND_SPEED;
  return d.hardness / speed;
}

/**
 * Was ein Block beim Abbau liefert. Blöcke mit Mindeststufe fallen nur,
 * wenn das passende Werkzeug mindestens diese Stufe hat (z. B. Eisenerz mit Steinspitzhacke).
 */
export function dropsFor(blockId: number, tool: ToolProps | null, roll = worldRandom.mining.next()): ItemStack[] {
  const d = BlockRegistry.get(blockId);
  if (d.tool && d.minTier) {
    if (!tool || tool.kind !== d.tool || tool.tier < d.minTier) return [];
  }
  // `roll` ist eine Zufallszahl von 0 bis 1; Blätter liefern nur selten einen Apfel
  if (d.dropChance !== undefined && roll >= d.dropChance) return [];
  return dropKeys(blockId).map((key) => makeStack(key, 1));
}

const TOOL_NAME: Record<'pickaxe' | 'axe' | 'shovel', string> = { pickaxe: 'Spitzhacke', axe: 'Axt', shovel: 'Schaufel' };

/**
 * Hinweis für einen Block, der nur mit einem besseren Werkzeug Drops gibt (F17). Null, wenn das Werkzeug
 * reicht oder der Block keine Stufe verlangt. Der Text nennt das benötigte Werkzeug.
 */
export function toolHint(blockId: number, tool: ToolProps | null): string | null {
  const d = BlockRegistry.get(blockId);
  if (!d.tool || !d.minTier) return null;
  if (tool && tool.kind === d.tool && tool.tier >= d.minTier) return null;
  return `${d.name} braucht eine ${materialName(d.minTier)}-${TOOL_NAME[d.tool]}`;
}
