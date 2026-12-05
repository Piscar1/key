import { readFile, writeFile } from 'node:fs/promises';

const file = 'yba_values.json';
const old = JSON.parse(await readFile(file, 'utf8'));
if (!Array.isArray(old.items) || old.items.length < 300) throw new Error('Existing list is invalid');
const response = await fetch('https://www.ybavalues.com/values', {
  headers: { 'User-Agent': 'SecretClubValuesUpdater/1.0' },
  signal: AbortSignal.timeout(30000),
});
if (!response.ok) throw new Error(`YBA Values returned HTTP ${response.status}`);
const html = await response.text();
const found = [];
function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node.items) && node.items.some(x => x?.slug === 'deep-sea-diver-dd')) found.push(node.items);
  for (const v of Object.values(node)) walk(v);
}
for (const match of html.matchAll(/self\.__next_f\.push\((\[1,"(?:\\.|[^"\\])*"\])\)/g)) {
  const chunk = JSON.parse(match[1])[1];
  if (!chunk.includes('deep-sea-diver-dd')) continue;
  const colon = chunk.indexOf(':');
  if (colon < 0) continue;
  try { walk(JSON.parse(chunk.slice(colon + 1))); } catch { /* Other flight chunks need not be JSON. */ }
}
if (found.length !== 1 || found[0].length < 300) throw new Error('Site data missing or incomplete; keeping previous list');
const oldBySlug = new Map(old.items.map(item => [item.slug, item]));
const seen = new Set();
const items = found[0].map(item => {
  if (typeof item.slug !== 'string' || seen.has(item.slug) || typeof item.name !== 'string' || !Number.isFinite(item.value)) {
    throw new Error(`Invalid or duplicate item: ${item.slug}`);
  }
  seen.add(item.slug);
  const previous = oldBySlug.get(item.slug);
  return {
    slug: item.slug,
    name: previous?.name || item.name,
    value: item.value,
    tier: item.tier ?? null,
    demand: item.demand ?? null,
    rarity: item.rarity ?? null,
    img: previous?.img || (typeof item.image === 'string' ? item.image.split('/').pop() : null),
  };
});
for (const item of old.items) if (!seen.has(item.slug)) items.push(item);
items.sort((a, b) => a.slug.localeCompare(b.slug, 'en'));
const previousSorted = [...old.items].sort((a, b) => a.slug.localeCompare(b.slug, 'en'));
if (JSON.stringify(items) === JSON.stringify(previousSorted)) {
  console.log(`No changes (${items.length} items).`);
} else {
  const updated = new Date().toISOString().slice(0, 10);
  await writeFile(file, JSON.stringify({ ...old, updated, items }, null, 2) + '\n');
  console.log(`Updated ${items.length} items on ${updated}.`);
}
