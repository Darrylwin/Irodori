/** The item at `index`, or an error: the array is expected to hold it. */
export function nth<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new RangeError(`No item at index ${index}`);
  }
  return item;
}
