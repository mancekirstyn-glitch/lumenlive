export const PAYID_TOKEN_PACKS = [
  { id: "spark", name: "Spark", tokens: 500, priceCents: 500 },
  { id: "orbit", name: "Orbit", tokens: 1200, priceCents: 1000 },
  { id: "nebula", name: "Nebula", tokens: 3000, priceCents: 2000 },
] as const;

export type PayIdPackId = (typeof PAYID_TOKEN_PACKS)[number]["id"];

export function formatAud(cents: number) {
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);
}
