/** Build a same-path URL with merged query params (null/'' removes a key). */
export function buildQuery(path: string, base: Record<string, string>, overrides: Record<string, string | null>) {
  const merged = { ...base };
  for (const [k, v] of Object.entries(overrides)) {
    if (v === null || v === '') delete merged[k];
    else merged[k] = v;
  }
  const qs = new URLSearchParams(merged).toString();
  return qs ? `${path}?${qs}` : path;
}

export const firstParam = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
