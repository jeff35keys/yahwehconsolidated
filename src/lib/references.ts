export function formatSaleReference(saleNumber: number | string) {
  return `SALE-${String(saleNumber).padStart(6, "0")}`;
}

export function formatLedgerReference(ledgerId: number | string) {
  return `LED-${String(ledgerId).padStart(8, "0")}`;
}
