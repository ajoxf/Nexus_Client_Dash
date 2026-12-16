const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** client, and an optional from/to (YYYY-MM-DD). `to` defaults to today and cannot be later; null = invalid. */
export function statementParams(sp: URLSearchParams, today: string): { clientId: string; from: string | null; to: string } | null {
  const clientId = sp.get("client") ?? "";
  const from = sp.get("from") || null;
  const to = sp.get("to") || today;
  if (!UUID.test(clientId)) return null;
  if ((from && !ISO.test(from)) || !ISO.test(to)) return null;
  if (from && from > to) return null;
  return { clientId, from, to: to > today ? today : to };
}
