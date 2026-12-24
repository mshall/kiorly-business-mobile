/** Transfer-time model: setup round trips + payload bits / (rate * efficiency). A model with ASSUMED parameters, not a field measurement. */
export function transferSeconds(bytes, sc, dir, cfg) {
  const mbps = dir === "up" ? sc.uploadMbps : sc.downloadMbps;
  return (cfg.setupRoundTrips * sc.rttMs) / 1000 + (bytes * 8) / (mbps * 1e6 * cfg.efficiency);
}
export function transferTable(bytes, cfg) {
  return Object.fromEntries(cfg.scenarios.map((sc) => [sc.id, { upS: +transferSeconds(bytes, sc, "up", cfg).toFixed(2), downS: +transferSeconds(bytes, sc, "down", cfg).toFixed(2) }]));
}
