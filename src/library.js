export function selectionAfterFilter({items, open, dirty}) {
  if (dirty || items.some((item) => item.id === open)) return open;
  return items[0]?.id ?? null;
}
