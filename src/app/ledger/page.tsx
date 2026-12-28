"use client";

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  PageOrientation,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { jsPDF } from "jspdf";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { getErrorMessage } from "@/lib/errors";
import {
  downloadBlob,
  getServerTimestamp,
  loadShoppingHubLogo,
} from "@/lib/exportFiles";
import { formatAmount, formatDateTime } from "@/lib/format";
import { formatLedgerReference, formatSaleReference } from "@/lib/references";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useInventoryRefresh } from "@/lib/useInventoryRefresh";

type LedgerMovement = {
  id: number;
  product_id: string;
  batch_id: string;
  sale_item_id: string | null;
  movement_type: "stock_in" | "sale" | "adjustment" | "return";
  quantity_delta: number;
  unit_cost: number;
  notes: string | null;
  created_at: string;
};
type MovementFilter = "all" | LedgerMovement["movement_type"];

type InventorySummary = {
  product_id: string;
  name: string;
  unit: string;
  available_quantity: number;
  sellable_quantity: number;
  expired_quantity: number;
};

const movementLabels: Record<LedgerMovement["movement_type"], string> = {
  stock_in: "Stock received",
  sale: "Sale",
  adjustment: "Adjustment",
  return: "Return",
};

const exportColumns = [
  { label: "DATE AND TIME", width: 28, docxWidth: 1450 },
  { label: "REFERENCE", width: 35, docxWidth: 1750 },
  { label: "PRODUCT", width: 37, docxWidth: 1700 },
  { label: "MOVEMENT", width: 25, docxWidth: 1200 },
  { label: "QUANTITY CHANGE", width: 31, docxWidth: 1550 },
  { label: "UNIT COST", width: 22, docxWidth: 1050 },
  { label: "CURRENT ON HAND / SELLABLE", width: 43, docxWidth: 2200 },
  { label: "NOTES", width: 52, docxWidth: 3540 },
];

const tableBorders = {
  top: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
  bottom: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
  left: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
  right: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: "E8EDE9" },
  insideVertical: { style: BorderStyle.SINGLE, size: 2, color: "E8EDE9" },
};

function ledgerFileName(
  extension: "pdf" | "docx",
  filter: MovementFilter,
  date: string,
) {
  const type = filterName(filter).toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return `emc-shopping-hub-inventory-ledger-${type}-${date}.${extension}`;
}

function filterName(value: MovementFilter) {
  return value === "all" ? "All movements" : movementLabels[value as LedgerMovement["movement_type"]];
}

function isMovementFilter(value: string): value is MovementFilter {
  return value === "all" || Object.hasOwn(movementLabels, value);
}

export default function InventoryLedgerPage() {
  const [movements, setMovements] = useState<LedgerMovement[]>([]);
  const [inventory, setInventory] = useState<InventorySummary[]>([]);
  const [saleNumberByItemId, setSaleNumberByItemId] = useState<
    Map<string, number>
  >(new Map());
  const [filter, setFilter] = useState<MovementFilter>("all");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadLedger = useCallback(async () => {
    try {
      const supabase = createSupabaseBrowserClient();
      const [movementResult, inventoryResult] = await Promise.all([
        supabase
          .from("inventory_ledger")
          .select(
            "id, product_id, batch_id, sale_item_id, movement_type, quantity_delta, unit_cost, notes, created_at",
          )
          .order("created_at", { ascending: false })
          .limit(500),
        supabase
          .from("product_inventory")
          .select(
            "product_id, name, unit, available_quantity, sellable_quantity, expired_quantity",
          )
          .order("name"),
      ]);

      const queryError = movementResult.error ?? inventoryResult.error;
      if (queryError) {
        throw queryError;
      }

      const loadedMovements = (movementResult.data ?? []) as LedgerMovement[];
      const saleItemIds = [
        ...new Set(
          loadedMovements
            .map((movement) => movement.sale_item_id)
            .filter((id): id is string => id !== null),
        ),
      ];
      let saleNumbers = new Map<string, number>();
      if (saleItemIds.length > 0) {
        const { data: itemData, error: itemError } = await supabase
          .from("sale_items")
          .select("id, sale_id")
          .in("id", saleItemIds);
        if (itemError) {
          throw itemError;
        }

        const saleIds = [...new Set((itemData ?? []).map((item) => item.sale_id))];
        if (saleIds.length > 0) {
          const { data: salesData, error: salesError } = await supabase
            .from("sales")
            .select("id, sale_number")
            .in("id", saleIds);
          if (salesError) {
            throw salesError;
          }

          const numberBySaleId = new Map(
            (salesData ?? []).map((sale) => [
              sale.id,
              Number(sale.sale_number),
            ]),
          );
          saleNumbers = new Map(
            (itemData ?? []).flatMap((item) => {
              const saleNumber = numberBySaleId.get(item.sale_id);
              return saleNumber === undefined
                ? []
                : [[item.id, saleNumber] as [string, number]];
            }),
          );
        }
      }

      setMovements(loadedMovements);
      setInventory((inventoryResult.data ?? []) as InventorySummary[]);
      setSaleNumberByItemId(saleNumbers);
      setError(null);
    } catch (loadError) {
      setError(getErrorMessage(loadError, "Could not load the inventory ledger."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  useInventoryRefresh(() => {
    void loadLedger();
  });

  const productById = new Map(
    inventory.map((product) => [product.product_id, product]),
  );
  const visibleMovements = useMemo(
    () =>
      filter === "all"
        ? movements
        : movements.filter((movement) => movement.movement_type === filter),
    [filter, movements],
  );

  const totals = inventory.reduce(
    (result, product) => ({
      available: result.available + Number(product.available_quantity),
      sellable: result.sellable + Number(product.sellable_quantity),
      expired: result.expired + Number(product.expired_quantity),
    }),
    { available: 0, sellable: 0, expired: 0 },
  );

  const exportRows = visibleMovements.map((movement) => {
    const product = productById.get(movement.product_id);
    const delta = Number(movement.quantity_delta);
    const saleNumber = movement.sale_item_id
      ? saleNumberByItemId.get(movement.sale_item_id)
      : undefined;
    return [
      formatDateTime(movement.created_at),
      [
        formatLedgerReference(movement.id),
        saleNumber === undefined ? null : formatSaleReference(saleNumber),
      ]
        .filter((reference): reference is string => reference !== null)
        .join(" · "),
      product?.name ?? "Product no longer available",
      movementLabels[movement.movement_type],
      `${delta > 0 ? "+" : ""}${delta.toLocaleString()} ${product?.unit ?? ""}`.trim(),
      formatAmount(movement.unit_cost),
      product
        ? `${Number(product.available_quantity).toLocaleString()} on hand / ${Number(product.sellable_quantity).toLocaleString()} sellable ${product.unit}`
        : "Unavailable",
      movement.notes || "—",
    ].map((value) => value.toUpperCase());
  });

  async function exportPdf() {
    setError(null);
    setExporting("pdf");
    try {
      const timestamp = await getServerTimestamp();
      const logo = await loadShoppingHubLogo();
      const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      pdf.setProperties({
        title: "EMC Shopping Hub - Inventory Ledger",
        subject: "Inventory movement ledger",
        author: "EMC Shopping Hub",
      });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 12;
      const widths = exportColumns.map((column) => column.width);
      const generatedAt = timestamp.display;
      let y = 0;

      const drawPageHeader = (firstPage: boolean) => {
        pdf.setFillColor(7, 94, 84);
        pdf.rect(0, 0, pageWidth, 31, "F");
        pdf.addImage(logo.dataUrl, "PNG", margin, 7, 24, 13.5);
        pdf.setTextColor(255, 255, 255);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(15);
        pdf.text("EMC SHOPPING HUB", margin + 25, 13);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.text("INVENTORY MOVEMENT LEDGER", margin + 25, 21);
        pdf.setFontSize(8);
        pdf.text(`GENERATED ${generatedAt}`.toUpperCase(), pageWidth - margin, 13, {
          align: "right",
        });
        pdf.text(`VIEW: ${filterName(filter)}`.toUpperCase(), pageWidth - margin, 21, {
          align: "right",
        });

        if (firstPage) {
          const cardY = 37;
          const cardGap = 4;
          const cardWidth = (pageWidth - margin * 2 - cardGap * 3) / 4;
          const cards = [
            ["TOTAL ON HAND", totals.available.toLocaleString()],
            ["SELLABLE", totals.sellable.toLocaleString()],
            ["EXPIRED", totals.expired.toLocaleString()],
            ["MOVEMENTS IN VIEW", String(visibleMovements.length)],
          ];
          cards.forEach(([label, value], index) => {
            const x = margin + index * (cardWidth + cardGap);
            pdf.setFillColor(246, 248, 246);
            pdf.setDrawColor(220, 228, 223);
            pdf.roundedRect(x, cardY, cardWidth, 18, 1.5, 1.5, "FD");
            pdf.setTextColor(96, 106, 100);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(7);
            pdf.text(label, x + 4, cardY + 6);
            pdf.setTextColor(23, 26, 24);
            pdf.setFontSize(12);
            pdf.text(value, x + 4, cardY + 13.5);
          });
          y = 62;
        } else {
          y = 38;
        }

        pdf.setFillColor(7, 94, 84);
        pdf.rect(margin, y, pageWidth - margin * 2, 9, "F");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(7);
        pdf.setTextColor(255, 255, 255);
        let x = margin;
        exportColumns.forEach((column, index) => {
          pdf.text(column.label, x + 2, y + 5.8, {
            maxWidth: widths[index] - 4,
          });
          x += widths[index];
        });
        y += 9;
      };

      drawPageHeader(true);
      exportRows.forEach((row, rowIndex) => {
        const wrapped = row.map((value, index) =>
          pdf.splitTextToSize(value, widths[index] - 4) as string[],
        );
        const rowHeight = Math.max(9, ...wrapped.map((lines) => lines.length * 3.2 + 4));
        if (y + rowHeight > pageHeight - 14) {
          pdf.addPage();
          drawPageHeader(false);
        }
        if (rowIndex % 2 === 1) {
          pdf.setFillColor(246, 248, 246);
          pdf.rect(margin, y, pageWidth - margin * 2, rowHeight, "F");
        }
        pdf.setDrawColor(225, 231, 227);
        pdf.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7.5);
        pdf.setTextColor(35, 42, 38);
        let x = margin;
        wrapped.forEach((lines, index) => {
          pdf.text(lines, x + 2, y + 4, {
            maxWidth: widths[index] - 4,
          });
          x += widths[index];
        });
        y += rowHeight;
      });

      const pageCount = pdf.getNumberOfPages();
      for (let page = 1; page <= pageCount; page += 1) {
        pdf.setPage(page);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8);
        pdf.setTextColor(105, 113, 108);
        pdf.text(
          "STOCK MOVEMENT HISTORY · CURRENT STOCK FIGURES ARE LIVE TOTALS, NOT HISTORICAL BALANCES",
          margin,
          pageHeight - 6,
        );
        pdf.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 6, {
          align: "right",
        });
      }

      downloadBlob(
        pdf.output("blob"),
        ledgerFileName("pdf", filter, timestamp.date),
      );
    } catch (exportError) {
      setError(
        getErrorMessage(exportError, "Could not create the ledger PDF."),
      );
    } finally {
      setExporting(null);
    }
  }

  async function exportDocx() {
    setError(null);
    setExporting("docx");
    try {
      const timestamp = await getServerTimestamp();
      const logo = await loadShoppingHubLogo();
      const widths = exportColumns.map((column) => column.docxWidth);
      const rows = [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: exportColumns.map(
            (column) =>
              new TableCell({
                width: { size: column.docxWidth, type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, fill: "075E54" },
                margins: { top: 100, bottom: 100, left: 90, right: 90 },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: column.label,
                        bold: true,
                        color: "FFFFFF",
                        size: 16,
                      }),
                    ],
                  }),
                ],
              }),
          ),
        }),
        ...exportRows.map(
          (row, rowIndex) =>
            new TableRow({
              cantSplit: true,
              children: row.map(
                (value, columnIndex) =>
                  new TableCell({
                    width: {
                      size: widths[columnIndex],
                      type: WidthType.DXA,
                    },
                    shading:
                      rowIndex % 2 === 1
                        ? { type: ShadingType.CLEAR, fill: "F3F6F4" }
                        : { type: ShadingType.CLEAR, fill: "FFFFFF" },
                    margins: { top: 85, bottom: 85, left: 90, right: 90 },
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: value,
                            size: 15,
                            color: "29312C",
                          }),
                        ],
                      }),
                    ],
                  }),
              ),
            }),
        ),
      ];

      const report = new Document({
        creator: "EMC Shopping Hub",
        title: "EMC Shopping Hub - Inventory Ledger",
        subject: "Inventory movement ledger",
        styles: {
          default: {
            document: {
              run: { font: "Arial", size: 18, color: "171A18" },
              paragraph: { spacing: { after: 100 } },
            },
          },
        },
        sections: [
          {
            properties: {
              page: {
                size: { orientation: PageOrientation.LANDSCAPE },
                margin: { top: 850, right: 680, bottom: 850, left: 680 },
              },
            },
            headers: {
              default: new Header({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new ImageRun({
                        type: "png",
                        data: logo.bytes,
                        transformation: { width: 30, height: 17 },
                      }),
                      new TextRun({
                        text: "  EMC SHOPPING HUB  |  INVENTORY LEDGER",
                        bold: true,
                        color: "075E54",
                        size: 18,
                      }),
                    ],
                  }),
                ],
              }),
            },
            footers: {
              default: new Footer({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: "EMC SHOPPING HUB · INVENTORY MOVEMENT HISTORY · PAGE ",
                        color: "68716B",
                        size: 16,
                      }),
                    ],
                  }),
                ],
              }),
            },
            children: [
              new Paragraph({
                heading: HeadingLevel.TITLE,
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: "EMC SHOPPING HUB",
                    bold: true,
                    color: "075E54",
                    size: 34,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 100 },
                children: [
                  new TextRun({
                    text: "INVENTORY MOVEMENT LEDGER",
                    bold: true,
                    color: "A98520",
                    size: 22,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 220 },
                children: [
                  new TextRun({
                    text: `VIEW: ${filterName(filter)}    ·    GENERATED: ${timestamp.display}    ·    SHOWING UP TO THE LATEST 500 MOVEMENTS`.toUpperCase(),
                    color: "68716B",
                    size: 16,
                  }),
                ],
              }),
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                columnWidths: [3610, 3610, 3610, 3610],
                layout: TableLayoutType.FIXED,
                borders: tableBorders,
                rows: [
                  new TableRow({
                    cantSplit: true,
                    children: [
                      ["TOTAL ON HAND", totals.available.toLocaleString()],
                      ["SELLABLE", totals.sellable.toLocaleString()],
                      ["EXPIRED", totals.expired.toLocaleString()],
                      ["MOVEMENTS IN VIEW", String(visibleMovements.length)],
                    ].map(
                      ([label, value]) =>
                        new TableCell({
                          width: { size: 3610, type: WidthType.DXA },
                          shading: { type: ShadingType.CLEAR, fill: "F3F6F4" },
                          margins: { top: 120, bottom: 120, left: 130, right: 130 },
                          children: [
                            new Paragraph({
                              children: [
                                new TextRun({
                                  text: `${label}\n`,
                                  bold: true,
                                  color: "075E54",
                                  size: 15,
                                }),
                                new TextRun({
                                  text: value,
                                  bold: true,
                                  size: 24,
                                }),
                              ],
                            }),
                          ],
                        }),
                    ),
                  }),
                ],
              }),
              new Paragraph({
                spacing: { before: 220, after: 100 },
                children: [
                  new TextRun({
                    text: "MOVEMENT DETAILS",
                    bold: true,
                    color: "075E54",
                    size: 20,
                  }),
                ],
              }),
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                columnWidths: widths,
                layout: TableLayoutType.FIXED,
                borders: tableBorders,
                rows,
              }),
              new Paragraph({
                spacing: { before: 150 },
                children: [
                  new TextRun({
                    text: "NOTE: ON-HAND AND SELLABLE FIGURES SHOW THE CURRENT PRODUCT TOTALS; THEY ARE NOT HISTORICAL BALANCES AT THE TIME OF EACH MOVEMENT.",
                    italics: true,
                    color: "68716B",
                    size: 15,
                  }),
                ],
              }),
            ],
          },
        ],
      });

      downloadBlob(
        await Packer.toBlob(report),
        ledgerFileName("docx", filter, timestamp.date),
      );
    } catch (exportError) {
      setError(
        getErrorMessage(exportError, "Could not create the ledger DOCX."),
      );
    } finally {
      setExporting(null);
    }
  }

  return (
    <PortalShell
      title="Inventory ledger"
      description="Every receipt and sale is recorded as a permanent stock movement."
    >
      <div className="metric-grid ledger-metrics">
        <article className="metric-card">
          <span>Total on hand</span>
          <strong>{totals.available.toLocaleString()}</strong>
        </article>
        <article className="metric-card">
          <span>Sellable units</span>
          <strong>{totals.sellable.toLocaleString()}</strong>
        </article>
        <article className="metric-card">
          <span>Expired units</span>
          <strong>{totals.expired.toLocaleString()}</strong>
        </article>
        <article className="metric-card">
          <span>Recorded movements</span>
          <strong>{movements.length}</strong>
        </article>
      </div>

      <div className="portal-toolbar">
        <label className="portal-search">
          Movement type
          <select
            onChange={(event) => {
              if (isMovementFilter(event.target.value)) {
                setFilter(event.target.value);
              }
            }}
            value={filter}
          >
            <option value="all">All movements</option>
            <option value="stock_in">Stock received</option>
            <option value="sale">Sales</option>
            <option value="adjustment">Adjustments</option>
            <option value="return">Returns</option>
          </select>
        </label>
        <div className="ledger-export-actions">
          <button
            className="secondary-button"
            disabled={loading || Boolean(error) || exporting !== null}
            onClick={() => void exportPdf()}
            type="button"
          >
            {exporting === "pdf" ? "Preparing PDF..." : "Download PDF"}
          </button>
          <button
            className="submit-button"
            disabled={loading || Boolean(error) || exporting !== null}
            onClick={() => void exportDocx()}
            type="button"
          >
            {exporting === "docx" ? "Preparing DOCX..." : "Download DOCX"}
          </button>
        </div>
      </div>

      {error && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="audit-message">Loading ledger entries...</p>}
      {!loading && !error && visibleMovements.length === 0 && (
        <p className="audit-message">No ledger movements match this filter.</p>
      )}
      {!loading && !error && visibleMovements.length > 0 && (
        <div className="audit-table-wrap">
          <table className="audit-table">
            <thead>
              <tr>
                <th scope="col">Date and time</th>
                <th scope="col">Reference</th>
                <th scope="col">Product</th>
                <th scope="col">Movement</th>
                <th scope="col">Quantity change</th>
                <th scope="col">Unit cost</th>
                <th scope="col">On hand</th>
                <th scope="col">Notes</th>
              </tr>
            </thead>
            <tbody>
              {visibleMovements.map((movement) => {
                const product = productById.get(movement.product_id);
                const delta = Number(movement.quantity_delta);
                const saleNumber = movement.sale_item_id
                  ? saleNumberByItemId.get(movement.sale_item_id)
                  : undefined;
                return (
                  <tr key={movement.id}>
                    <td>{formatDateTime(movement.created_at)}</td>
                    <td>
                      {formatLedgerReference(movement.id)}
                      {saleNumber !== undefined && (
                        <small className="table-subtext">
                          {formatSaleReference(saleNumber)}
                        </small>
                      )}
                    </td>
                    <td>{product?.name ?? "Product no longer available"}</td>
                    <td>{movementLabels[movement.movement_type]}</td>
                    <td className={delta < 0 ? "quantity-negative" : "quantity-positive"}>
                      {delta > 0 ? "+" : ""}
                      {delta.toLocaleString()} {product?.unit ?? ""}
                    </td>
                    <td>{formatAmount(movement.unit_cost)}</td>
                    <td>
                      {product
                        ? `${Number(product.available_quantity).toLocaleString()} (${Number(product.sellable_quantity).toLocaleString()} sellable)`
                        : "—"}
                    </td>
                    <td>{movement.notes || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="portal-footnote">
        Sales reduce stock from the earliest-expiring eligible batches first.
        Inventory totals are calculated from these ledger movements.
      </p>
    </PortalShell>
  );
}
