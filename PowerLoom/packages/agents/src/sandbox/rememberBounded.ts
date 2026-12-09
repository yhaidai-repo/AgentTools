/** Stores the entry as the newest one and drops the oldest entries past `max`, so a long-lived process keeps a bounded cache. */
export function rememberBounded<K, V>(map: Map<K, V>, key: K, value: V, max: number): void {
  map.delete(key);
  map.set(key, value);

  while (map.size > max) {
    map.delete(map.keys().next().value as K);
  }
}
