/**
 * Eindeutige Welt-ID für eine neue Welt: aus dem Namen und einem Zufallsteil (D7). So können zwei
 * Welten denselben Namen oder denselben Seed haben, ohne sich zu überschreiben.
 */
export function makeWorldId(name: string, random: () => number = Math.random): string {
  const slug = name
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .replace(/-+$/, '');
  const suffix = random().toString(36).slice(2, 8).padEnd(6, '0');
  return `${slug || 'welt'}-${suffix}`;
}
