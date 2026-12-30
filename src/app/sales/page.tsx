"use client";

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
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
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { getErrorMessage } from "@/lib/errors";
import {
  downloadBlob,
  getServerTimestamp,
  loadShoppingHubLogo,
} from "@/lib/exportFiles";
import { formatAmount, formatDateTime } from "@/lib/format";
import { formatSaleReference } from "@/lib/references";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type SaleRow = {
  id: string;
  sale_number: number;
  total_amount: number;
  cost_total: number;
  payment_method: string;
  notes: string | null;
  created_at: string;
};

type SaleItemRow = {
  sale_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  cost_total: number;
};

const tableBorders = {
  top: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
  bottom: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
  left: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
  right: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: "E8EDE9" },
  insideVertical: { style: BorderStyle.SINGLE, size: 2, color: "E8EDE9" },
};

export default function SalesHistoryPage() {
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [itemsBySale, setItemsBySale] = useState<Map<string, SaleItemRow[]>>(
    new Map(),
  );
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);
  const [saleToPrint, setSaleToPrint] = useState<SaleRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (!saleToPrint) {
      return;
    }

    const printFrame = window.requestAnimationFrame(() => window.print());
    const clearPrintedSale = () => setSaleToPrint(null);
    window.addEventListener("afterprint", clearPrintedSale);

    return () => {
      window.cancelAnimationFrame(printFrame);
      window.removeEventListener("afterprint", clearPrintedSale);
    };
  }, [saleToPrint]);

  useEffect(() => {
    let active = true;

    async function loadSales() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: salesData, error: salesError } = await supabase
          .from("sales")
          .select(
            "id, sale_number, total_amount, cost_total, payment_method, notes, created_at",
          )
          .order("created_at", { ascending: false })
          .limit(200);

        if (salesError) {
          throw salesError;
        }

        const saleIds = (salesData ?? []).map((sale) => sale.id);
        let groupedItems = new Map<string, SaleItemRow[]>();
        if (saleIds.length > 0) {
          const { data: itemData, error: itemsError } = await supabase
            .from("sale_items")
            .select(
              "sale_id, product_id, product_name, quantity, unit_price, line_total, cost_total",
            )
            .in("sale_id", saleIds);

          if (itemsError) {
            throw itemsError;
          }
          groupedItems = (itemData ?? []).reduce((result, item) => {
            const existing = result.get(item.sale_id) ?? [];
            result.set(item.sale_id, [...existing, item as SaleItemRow]);
            return result;
          }, new Map<string, SaleItemRow[]>());
        }

        if (active) {
          setSales((salesData ?? []) as SaleRow[]);
          setItemsBySale(groupedItems);
        }
      } catch (loadError) {
        if (active) {
          setError(getErrorMessage(loadError, "Could not load sales history."));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadSales();
    return () => {
      active = false;
    };
  }, []);

  const visibleSales = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) {
      return sales;
    }
    return sales.filter((sale) => {
      const itemNames = (itemsBySale.get(sale.id) ?? [])
        .map((item) => item.product_name)
        .join(" ");
      return `${sale.sale_number} ${sale.payment_method} ${sale.notes ?? ""} ${itemNames}`
        .toLowerCase()
        .includes(term);
    });
  }, [itemsBySale, sales, search]);

  const salesTotals = visibleSales.reduce(
    (totals, sale) => {
      const items = itemsBySale.get(sale.id) ?? [];
      return {
        sales: totals.sales + Number(sale.total_amount),
        cost: totals.cost + Number(sale.cost_total),
        units:
          totals.units +
          items.reduce((sum, item) => sum + Number(item.quantity), 0),
      };
    },
    { sales: 0, cost: 0, units: 0 },
  );
  const grossProfit = salesTotals.sales - salesTotals.cost;
  const averageSale =
    visibleSales.length > 0 ? salesTotals.sales / visibleSales.length : 0;

  const exportRows = visibleSales.map((sale) => {
    const items = itemsBySale.get(sale.id) ?? [];
    const itemDetails = items
      .map(
        (item) =>
          `${item.product_name}${item.product_id ? "" : " · manual, not inventory-tracked"} · ${Number(item.quantity).toLocaleString()} × ${formatAmount(item.unit_price)} = ${formatAmount(item.line_total)}`,
      )
      .join("\n");
    const notes = sale.notes ? `\nNote: ${sale.notes}` : "";

    return [
      formatSaleReference(sale.sale_number),
      formatDateTime(sale.created_at),
      `${itemDetails || "No item details"}${notes}`,
      sale.payment_method.replace(/_/g, " "),
      formatAmount(sale.total_amount),
      formatAmount(sale.cost_total),
      formatAmount(Number(sale.total_amount) - Number(sale.cost_total)),
    ].map((value) => value.toUpperCase());
  });

  const fileName = (extension: "pdf" | "docx", date: string) =>
    `emc-shopping-hub-sales-history-${search.trim() ? "search-results" : "latest-200"}-${date}.${extension}`;

  async function exportPdf() {
    setExportError(null);
    setExporting("pdf");
    try {
      const timestamp = await getServerTimestamp();
      const logo = await loadShoppingHubLogo();
      const pdf = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });
      pdf.setProperties({
        title: "EMC Shopping Hub - Sales History",
        subject: "Sales history report",
        author: "EMC Shopping Hub",
      });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 12;
      const widths = [19, 35, 102, 25, 31, 31, 30];
      const generatedAt = timestamp.display;
      let y = 0;

      const drawTableHeader = () => {
        const headers = [
          "SALE REFERENCE",
          "DATE AND TIME",
          "ITEMS AND NOTES",
          "PAYMENT",
          "SALES",
          "COST",
          "GROSS PROFIT",
        ];
        pdf.setFillColor(7, 94, 84);
        pdf.rect(margin, y, pageWidth - margin * 2, 9, "F");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(7);
        pdf.setTextColor(255, 255, 255);
        let x = margin;
        headers.forEach((header, index) => {
          pdf.text(header, x + 2, y + 5.8, {
            maxWidth: widths[index] - 4,
          });
          x += widths[index];
        });
        y += 9;
      };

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
        pdf.text("SALES HISTORY", margin + 25, 21);
        pdf.setFontSize(8);
        pdf.text(`GENERATED ${generatedAt}`.toUpperCase(), pageWidth - margin, 13, {
          align: "right",
        });
        pdf.text(
          `${visibleSales.length} RECORDS · ${search.trim() ? "SEARCH APPLIED TO LATEST 200 SALES" : "LATEST 200 SALES"}`,
          pageWidth - margin,
          21,
          { align: "right" },
        );

        if (firstPage) {
          const cardY = 37;
          const cardGap = 4;
          const cardWidth = (pageWidth - margin * 2 - cardGap * 2) / 3;
          const cards = [
            ["TRANSACTIONS", visibleSales.length.toLocaleString()],
            ["UNITS SOLD", salesTotals.units.toLocaleString()],
            ["SALES TOTAL", formatAmount(salesTotals.sales)],
            ["COST OF GOODS", formatAmount(salesTotals.cost)],
            ["GROSS PROFIT", formatAmount(grossProfit)],
            ["AVERAGE SALE", formatAmount(averageSale)],
          ];
          cards.forEach(([label, value], index) => {
            const column = index % 3;
            const row = Math.floor(index / 3);
            const x = margin + column * (cardWidth + cardGap);
            const top = cardY + row * 20;
            pdf.setFillColor(246, 248, 246);
            pdf.setDrawColor(220, 228, 223);
            pdf.roundedRect(x, top, cardWidth, 18, 1.5, 1.5, "FD");
            pdf.setTextColor(96, 106, 100);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(7);
            pdf.text(label, x + 4, top + 6);
            pdf.setTextColor(23, 26, 24);
            pdf.setFontSize(12);
            pdf.text(value, x + 4, top + 13.5);
          });
          y = 80;
        } else {
          y = 38;
        }
        drawTableHeader();
      };

      drawPageHeader(true);
      exportRows.forEach((row, rowIndex) => {
        const wrapped = row.map((value, index) =>
          pdf.splitTextToSize(value, widths[index] - 4) as string[],
        );
        const rowHeight = Math.max(
          9,
          ...wrapped.map((lines) => lines.length * 3.2 + 4),
        );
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
          "EMC SHOPPING HUB · SALES HISTORY · LATEST 200 RECORDS",
          margin,
          pageHeight - 6,
        );
        pdf.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 6, {
          align: "right",
        });
      }
      downloadBlob(pdf.output("blob"), fileName("pdf", timestamp.date));
    } catch (exportError) {
      setExportError(
        getErrorMessage(exportError, "Could not create the sales history PDF."),
      );
    } finally {
      setExporting(null);
    }
  }

  async function exportDocx() {
    setExportError(null);
    setExporting("docx");
    try {
      const timestamp = await getServerTimestamp();
      const logo = await loadShoppingHubLogo();
      const columnWidths = [1050, 1900, 5500, 1500, 1500, 1450, 1500];
      const headers = [
        "SALE REFERENCE",
        "DATE AND TIME",
        "ITEMS AND NOTES",
        "PAYMENT",
        "SALES",
        "COST",
        "GROSS PROFIT",
      ];
      const tableRows = [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: headers.map(
            (header, index) =>
              new TableCell({
                width: { size: columnWidths[index], type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, fill: "075E54" },
                margins: { top: 100, bottom: 100, left: 90, right: 90 },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: header,
                        bold: true,
                        color: "FFFFFF",
                        size: 15,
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
                      size: columnWidths[columnIndex],
                      type: WidthType.DXA,
                    },
                    shading: {
                      type: ShadingType.CLEAR,
                      fill: rowIndex % 2 === 1 ? "F3F6F4" : "FFFFFF",
                    },
                    margins: { top: 85, bottom: 85, left: 90, right: 90 },
                    children: value.split("\n").map(
                      (line) =>
                        new Paragraph({
                          children: [
                            new TextRun({
                              text: line,
                              size: 14,
                              color: "29312C",
                            }),
                          ],
                        }),
                    ),
                  }),
              ),
            }),
        ),
      ];
      const metricCells = [
        ["TRANSACTIONS", visibleSales.length.toLocaleString()],
        ["UNITS SOLD", salesTotals.units.toLocaleString()],
        ["SALES TOTAL", formatAmount(salesTotals.sales)],
        ["COST OF GOODS", formatAmount(salesTotals.cost)],
        ["GROSS PROFIT", formatAmount(grossProfit)],
        ["AVERAGE SALE", formatAmount(averageSale)],
      ];
      const report = new Document({
        creator: "EMC Shopping Hub",
        title: "EMC Shopping Hub - Sales History",
        subject: "Sales history report",
        styles: {
          default: {
            document: {
              run: { font: "Arial", size: 18, color: "171A18" },
              paragraph: { spacing: { after: 80 } },
            },
          },
        },
        sections: [
          {
            properties: {
              page: {
                size: { orientation: PageOrientation.LANDSCAPE },
                margin: { top: 900, right: 680, bottom: 850, left: 680 },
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
                        text: "  EMC SHOPPING HUB  |  SALES HISTORY",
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
                        text: "EMC SHOPPING HUB · SALES HISTORY · LATEST 200 RECORDS",
                        color: "68716B",
                        size: 15,
                      }),
                    ],
                  }),
                ],
              }),
            },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: "SALES HISTORY",
                    bold: true,
                    color: "075E54",
                    size: 32,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 180 },
                children: [
                  new TextRun({
                    text: `GENERATED ${timestamp.display} · ${visibleSales.length} RECORDS · ${search.trim() ? "SEARCH APPLIED TO LATEST 200 SALES" : "LATEST 200 SALES"}`,
                    color: "68716B",
                    size: 15,
                  }),
                ],
              }),
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                columnWidths: [4800, 4800, 4800],
                layout: TableLayoutType.FIXED,
                borders: tableBorders,
                rows: [0, 1].map(
                  (rowIndex) =>
                    new TableRow({
                      cantSplit: true,
                      children: [0, 1, 2].map((columnIndex) => {
                        const [label, value] =
                          metricCells[rowIndex * 3 + columnIndex];
                        return new TableCell({
                          width: {
                            size: 4800,
                            type: WidthType.DXA,
                          },
                          shading: {
                            type: ShadingType.CLEAR,
                            fill: "F3F6F4",
                          },
                          margins: {
                            top: 110,
                            bottom: 110,
                            left: 130,
                            right: 130,
                          },
                          children: [
                            new Paragraph({
                              children: [
                                new TextRun({
                                  text: label,
                                  bold: true,
                                  color: "075E54",
                                  size: 14,
                                }),
                              ],
                            }),
                            new Paragraph({
                              children: [
                                new TextRun({
                                  text: value,
                                  bold: true,
                                  color: "171A18",
                                  size: 22,
                                }),
                              ],
                            }),
                          ],
                        });
                      }),
                    }),
                ),
              }),
              new Paragraph({
                spacing: { before: 220, after: 100 },
                children: [
                  new TextRun({
                    text: "TRANSACTION DETAILS",
                    bold: true,
                    color: "075E54",
                    size: 20,
                  }),
                ],
              }),
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                columnWidths,
                layout: TableLayoutType.FIXED,
                borders: tableBorders,
                rows: tableRows,
              }),
              new Paragraph({
                spacing: { before: 140 },
                children: [
                  new TextRun({
                    text: "SALES AND GROSS PROFIT VALUES ARE TAKEN FROM THE SAVED SALE RECORDS. SEARCH RESULTS ARE LIMITED TO THE LATEST 200 LOADED SALES.",
                    italics: true,
                    color: "68716B",
                    size: 14,
                  }),
                ],
              }),
            ],
          },
        ],
      });
      downloadBlob(
        await Packer.toBlob(report),
        fileName("docx", timestamp.date),
      );
    } catch (exportError) {
      setExportError(
        getErrorMessage(exportError, "Could not create the sales history DOCX."),
      );
    } finally {
      setExporting(null);
    }
  }

  return (
    <PortalShell
      title="Transaction History"
      description="Review timestamped transactions, sale items, payment method, and gross profit."
    >
      <div className="portal-toolbar sales-history-toolbar">
        <label className="portal-search">
          Search sales
          <input
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Receipt number, product, or payment"
            type="search"
            value={search}
          />
        </label>
        <div className="sales-history-actions">
          <button
            className="secondary-button"
            disabled={loading || Boolean(error) || !visibleSales.length || exporting !== null}
            onClick={() => void exportPdf()}
            type="button"
          >
            {exporting === "pdf" ? "Preparing PDF..." : "Download PDF"}
          </button>
          <button
            className="submit-button"
            disabled={loading || Boolean(error) || !visibleSales.length || exporting !== null}
            onClick={() => void exportDocx()}
            type="button"
          >
            {exporting === "docx" ? "Preparing DOCX..." : "Download DOCX"}
          </button>
          <Link className="submit-button portal-action-button" href="/sales/new">
            Record a sale
          </Link>
        </div>
      </div>

      {exportError && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {exportError}
        </p>
      )}
      {error && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="audit-message">Loading sales history...</p>}
      {!loading && !error && visibleSales.length === 0 && (
        <p className="audit-message">
          {sales.length ? "No sales match your search." : "No sales recorded yet."}
        </p>
      )}

      {!loading && !error && visibleSales.length > 0 && (
        <div className="audit-table-wrap">
          <table className="audit-table">
            <thead>
              <tr>
                <th scope="col">Sale reference</th>
                <th scope="col">Date and time</th>
                <th scope="col">Items</th>
                <th scope="col">Payment</th>
                <th scope="col">Sales total</th>
                <th scope="col">Gross profit</th>
                <th scope="col">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {visibleSales.map((sale) => {
                const items = itemsBySale.get(sale.id) ?? [];
                const itemSummary = items
                  .map(
                    (item) =>
                      `${item.product_name}${item.product_id ? "" : " (manual)"} × ${item.quantity}`,
                  )
                  .join(", ");

                return (
                  <tr key={sale.id}>
                    <td>{formatSaleReference(sale.sale_number)}</td>
                    <td>{formatDateTime(sale.created_at)}</td>
                    <td>
                      <details className="sale-items-details">
                        <summary>
                          {items.length} line items
                          {itemSummary ? ` · ${itemSummary}` : ""}
                        </summary>
                        <ul>
                          {items.map((item, index) => (
                            <li key={`${sale.id}-${index}`}>
                              {item.product_name}
                              {!item.product_id && " · Manual, not inventory-tracked"}
                              {" · "}{item.quantity} ×{" "}
                              {formatAmount(item.unit_price)} ={" "}
                              {formatAmount(item.line_total)}
                            </li>
                          ))}
                          {sale.notes && <li>Note: {sale.notes}</li>}
                        </ul>
                      </details>
                    </td>
                    <td>{sale.payment_method.replace("_", " ")}</td>
                    <td>{formatAmount(sale.total_amount)}</td>
                    <td>
                      {formatAmount(
                        Number(sale.total_amount) - Number(sale.cost_total),
                      )}
                    </td>
                    <td>
                      <button
                        aria-label={`Print receipt ${formatSaleReference(sale.sale_number)}`}
                        className="secondary-button print-sale-button"
                        onClick={() => setSaleToPrint(sale)}
                        type="button"
                      >
                        Print
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {saleToPrint && (
        <section
          aria-hidden="true"
          className="sale-print-receipt"
          id="sale-print-receipt"
        >
          <header className="sale-print-header">
            <p className="sale-print-brand">EMC Shopping Hub</p>
            <p>Sales receipt</p>
          </header>
          <div className="sale-print-metadata">
            <p>
              <span>Reference</span>
              <strong>{formatSaleReference(saleToPrint.sale_number)}</strong>
            </p>
            <p>
              <span>Date</span>
              <strong>{formatDateTime(saleToPrint.created_at)}</strong>
            </p>
            <p>
              <span>Payment</span>
              <strong>{saleToPrint.payment_method.replace(/_/g, " ")}</strong>
            </p>
          </div>
          <table className="sale-print-items">
            <thead>
              <tr>
                <th>Item</th>
                <th>Qty</th>
                <th>Price</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {(itemsBySale.get(saleToPrint.id) ?? []).map((item, index) => (
                <tr key={`${saleToPrint.id}-print-${index}`}>
                  <td>{item.product_name}</td>
                  <td>{Number(item.quantity).toLocaleString()}</td>
                  <td>{formatAmount(item.unit_price)}</td>
                  <td>{formatAmount(item.line_total)}</td>
                </tr>
              ))}
              {(itemsBySale.get(saleToPrint.id) ?? []).length === 0 && (
                <tr>
                  <td colSpan={4}>No item details available</td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="sale-print-total">
            <span>Total</span>
            <strong>{formatAmount(saleToPrint.total_amount)}</strong>
          </p>
          <p className="sale-print-thanks">Thank you for shopping with us.</p>
        </section>
      )}
      <p className="portal-footnote">
        The database assigns receipt numbers and timestamps and saves each sale
        atomically. Manual items do not change inventory or record costs, so
        gross profit may be overstated for receipts containing them.
      </p>
    </PortalShell>
  );
}
