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
import {
  downloadBlob,
  getServerTimestamp,
  loadShoppingHubLogo,
} from "@/lib/exportFiles";
import { formatAmount, formatDate } from "@/lib/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useInventoryRefresh } from "@/lib/useInventoryRefresh";

type DailySummary = {
  sales_date: string;
  transaction_count: number;
  units_sold: number;
  total_sales: number;
  cost_of_goods: number;
  gross_profit: number;
  sales_change_percent: number | null;
  sales_trend: string;
};

type MonthlySummary = {
  sales_month: string;
  transaction_count: number;
  units_sold: number;
  total_sales: number;
  cost_of_goods: number;
  gross_profit: number;
  sales_change_percent: number | null;
  sales_trend: string;
};

type InventorySummary = {
  product_id: string;
  name: string;
  sku: string | null;
  unit: string;
  total_added: number;
  total_sold: number;
  available_quantity: number;
  sellable_quantity: number;
  expired_quantity: number;
  stock_cost_value: number;
  stock_retail_value: number;
  next_expiry_date: string | null;
};

function makeWavePath(values: number[]) {
  if (values.length < 2) {
    return "";
  }
  const width = 720;
  const height = 220;
  const inset = 18;
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => ({
    x: inset + (index / (values.length - 1)) * (width - inset * 2),
    y: height - inset - (value / max) * (height - inset * 2),
  }));
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const midpoint = (previous.x + current.x) / 2;
    path += ` Q ${midpoint} ${previous.y} ${current.x} ${current.y}`;
  }
  return path;
}

function makeDocxTable(
  headers: string[],
  rows: string[][],
  columnWidths: number[],
) {
  const tableBorders = {
    top: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
    bottom: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
    left: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
    right: { style: BorderStyle.SINGLE, size: 3, color: "D9E4DE" },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: "E8EDE9" },
    insideVertical: { style: BorderStyle.SINGLE, size: 2, color: "E8EDE9" },
  };
  const dataRows = [
    headers.map((value) => value.toUpperCase()),
    ...(rows.length > 0
      ? rows.map((row) => row.map((value) => value.toUpperCase()))
      : [["NO RECORDS FOR THIS PERIOD."]]),
  ];

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    columnWidths,
    layout: TableLayoutType.FIXED,
    borders: tableBorders,
    rows: dataRows.map((row, rowIndex) => {
      const isHeader = rowIndex === 0;
      const isEmptyRow = rows.length === 0 && rowIndex === 1;
      const values = isEmptyRow ? [row[0], ...headers.slice(1).map(() => "")] : row;
      return new TableRow({
        tableHeader: isHeader,
        cantSplit: true,
        children: values.map(
          (value, columnIndex) =>
            new TableCell({
              width: {
                size: columnWidths[columnIndex],
                type: WidthType.DXA,
              },
              shading: isHeader
                ? { type: ShadingType.CLEAR, fill: "075E54" }
                : {
                    type: ShadingType.CLEAR,
                    fill: rowIndex % 2 === 0 ? "F3F6F4" : "FFFFFF",
                  },
              margins: { top: 90, bottom: 90, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: value,
                      bold: isHeader,
                      color: isHeader ? "FFFFFF" : "29312C",
                      size: 16,
                    }),
                  ],
                }),
              ],
            }),
        ),
      });
    }),
  });
}

function makeDocxHeading(text: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 240, after: 100 },
    children: [
      new TextRun({
        text: text.toUpperCase(),
        bold: true,
        color: "075E54",
        size: 24,
      }),
    ],
  });
}

export default function ReportsPage() {
  const [daily, setDaily] = useState<DailySummary[]>([]);
  const [monthly, setMonthly] = useState<MonthlySummary[]>([]);
  const [inventory, setInventory] = useState<InventorySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    try {
      const supabase = createSupabaseBrowserClient();
      const [dailyResult, monthlyResult, inventoryResult] = await Promise.all([
        supabase
          .from("daily_sales_summary")
          .select(
            "sales_date, transaction_count, units_sold, total_sales, cost_of_goods, gross_profit, sales_change_percent, sales_trend",
          )
          .order("sales_date", { ascending: false })
          .limit(30),
        supabase
          .from("monthly_sales_summary")
          .select(
            "sales_month, transaction_count, units_sold, total_sales, cost_of_goods, gross_profit, sales_change_percent, sales_trend",
          )
          .order("sales_month", { ascending: false })
          .limit(12),
        supabase
          .from("product_inventory")
          .select(
            "product_id, name, sku, unit, total_added, total_sold, available_quantity, sellable_quantity, expired_quantity, stock_cost_value, stock_retail_value, next_expiry_date",
          )
          .eq("is_active", true),
      ]);

      const queryError =
        dailyResult.error ?? monthlyResult.error ?? inventoryResult.error;
      if (queryError) {
        throw queryError;
      }

      setDaily(((dailyResult.data ?? []) as DailySummary[]).reverse());
      setMonthly(((monthlyResult.data ?? []) as MonthlySummary[]).reverse());
      setInventory((inventoryResult.data ?? []) as InventorySummary[]);
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load sales reports.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useInventoryRefresh(() => {
    void loadReports();
  });

  const inventoryTotals = useMemo(
    () =>
      inventory.reduce(
        (totals, product) => ({
          onHand: totals.onHand + Number(product.available_quantity),
          sellable: totals.sellable + Number(product.sellable_quantity),
          expired: totals.expired + Number(product.expired_quantity),
          costValue: totals.costValue + Number(product.stock_cost_value),
          retailValue: totals.retailValue + Number(product.stock_retail_value),
        }),
        { onHand: 0, sellable: 0, expired: 0, costValue: 0, retailValue: 0 },
      ),
    [inventory],
  );

  const salesTotals = useMemo(
    () =>
      daily.reduce(
        (totals, day) => ({
          transactions: totals.transactions + Number(day.transaction_count),
          units: totals.units + Number(day.units_sold),
          sales: totals.sales + Number(day.total_sales),
          costOfGoods: totals.costOfGoods + Number(day.cost_of_goods),
          grossProfit: totals.grossProfit + Number(day.gross_profit),
        }),
        { transactions: 0, units: 0, sales: 0, costOfGoods: 0, grossProfit: 0 },
      ),
    [daily],
  );

  const grossMargin =
    salesTotals.sales > 0
      ? (salesTotals.grossProfit / salesTotals.sales) * 100
      : 0;
  const averageSale =
    salesTotals.transactions > 0
      ? salesTotals.sales / salesTotals.transactions
      : 0;

  const dailyRows = daily.map((day) => [
    formatDate(day.sales_date),
    String(day.transaction_count),
    Number(day.units_sold).toLocaleString(),
    formatAmount(day.total_sales),
    formatAmount(day.cost_of_goods),
    formatAmount(day.gross_profit),
    day.sales_change_percent === null
      ? day.sales_trend.replace(/_/g, " ")
      : `${day.sales_trend} ${Math.abs(day.sales_change_percent).toFixed(2)}%`,
  ]);
  const monthlyRows = monthly.map((month) => [
    formatDate(month.sales_month),
    String(month.transaction_count),
    Number(month.units_sold).toLocaleString(),
    formatAmount(month.total_sales),
    formatAmount(month.cost_of_goods),
    formatAmount(month.gross_profit),
    month.sales_change_percent === null
      ? month.sales_trend.replace(/_/g, " ")
      : `${month.sales_trend} ${Math.abs(month.sales_change_percent).toFixed(2)}%`,
  ]);
  const inventoryRows = inventory.map((product) => [
    product.sku ? `${product.name} (${product.sku})` : product.name,
    product.unit,
    Number(product.total_added).toLocaleString(),
    Number(product.total_sold).toLocaleString(),
    Number(product.available_quantity).toLocaleString(),
    Number(product.sellable_quantity).toLocaleString(),
    Number(product.expired_quantity).toLocaleString(),
    formatAmount(product.stock_cost_value),
    formatAmount(product.stock_retail_value),
    product.next_expiry_date ? formatDate(product.next_expiry_date) : "Not set",
  ]);

  async function exportPdf() {
    setError(null);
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
        title: "EMC Shopping Hub - Sales and Inventory Report",
        subject: "Sales and inventory report",
        author: "EMC Shopping Hub",
      });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 12;
      const usableWidth = pageWidth - margin * 2;
      const generatedAt = timestamp.display;
      let y = 0;

      const drawPageHeader = () => {
        pdf.setFillColor(7, 94, 84);
        pdf.rect(0, 0, pageWidth, 27, "F");
        pdf.addImage(logo.dataUrl, "PNG", margin, 6, 18, 10.125);
        pdf.setTextColor(255, 255, 255);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(15);
        pdf.text("EMC SHOPPING HUB", margin + 21, 12);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.text("SALES AND INVENTORY REPORT", margin + 21, 19);
        pdf.setFontSize(8);
        pdf.text(`GENERATED ${generatedAt}`.toUpperCase(), pageWidth - margin, 11, {
          align: "right",
        });
        pdf.text("SALES: LATEST 30 DAYS | MONTHLY: LATEST 12 MONTHS", pageWidth - margin, 19, {
          align: "right",
        });
        y = 33;
      };

      const startNewPage = () => {
        pdf.addPage();
        drawPageHeader();
      };

      const drawSectionTitle = (title: string) => {
        if (y + 13 > pageHeight - 13) {
          startNewPage();
        }
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(12);
        pdf.setTextColor(7, 94, 84);
        pdf.text(title.toUpperCase(), margin, y + 5);
        pdf.setDrawColor(198, 162, 58);
        pdf.setLineWidth(0.7);
        pdf.line(margin, y + 8, margin + 24, y + 8);
        y += 12;
      };

      const drawTable = (
        title: string,
        columns: { label: string; width: number; align?: "right" | "left" }[],
        rows: string[][],
      ) => {
        const headerHeight = 10;
        const drawTableHeader = () => {
          pdf.setFillColor(7, 94, 84);
          pdf.rect(margin, y, usableWidth, headerHeight, "F");
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(7);
          pdf.setTextColor(255, 255, 255);
          let x = margin;
          columns.forEach((column) => {
            pdf.text(column.label.toUpperCase(), x + 2, y + 6.5, {
              maxWidth: column.width - 4,
            });
            x += column.width;
          });
          y += headerHeight;
        };

        drawTableHeader();
        const contentRows =
          rows.length > 0
            ? rows
            : [columns.map((_, index) => (index === 0 ? "No records available." : ""))];

        contentRows.forEach((row, rowIndex) => {
          const wrapped = row.map((value, index) =>
            pdf.splitTextToSize(value.toUpperCase(), columns[index].width - 4) as string[],
          );
          const rowHeight = Math.max(
            9,
            ...wrapped.map((lines) => lines.length * 3.2 + 4),
          );
          if (y + rowHeight > pageHeight - 14) {
            startNewPage();
            drawSectionTitle(`${title} (continued)`);
            drawTableHeader();
          }
          if (rowIndex % 2 === 1) {
            pdf.setFillColor(243, 246, 244);
            pdf.rect(margin, y, usableWidth, rowHeight, "F");
          }
          pdf.setDrawColor(225, 231, 227);
          pdf.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(7.5);
          pdf.setTextColor(41, 49, 44);
          let x = margin;
          wrapped.forEach((lines, index) => {
            const column = columns[index];
            const textX =
              column.align === "right" ? x + column.width - 2 : x + 2;
            pdf.text(lines, textX, y + 4, {
              align: column.align ?? "left",
              maxWidth: column.width - 4,
            });
            x += column.width;
          });
          y += rowHeight;
        });
        y += 5;
      };

      drawPageHeader();
      drawSectionTitle("Executive summary");
      const summaryCards = [
        ["Sales · last 30 days", formatAmount(salesTotals.sales)],
        ["Cost of goods sold", formatAmount(salesTotals.costOfGoods)],
        ["Gross profit", formatAmount(salesTotals.grossProfit)],
        ["Gross margin", `${grossMargin.toFixed(2)}%`],
        ["Transactions", salesTotals.transactions.toLocaleString()],
        ["Units sold", salesTotals.units.toLocaleString()],
        ["Inventory at cost", formatAmount(inventoryTotals.costValue)],
        ["Inventory at retail", formatAmount(inventoryTotals.retailValue)],
        ["On hand / sellable / expired", `${inventoryTotals.onHand.toLocaleString()} / ${inventoryTotals.sellable.toLocaleString()} / ${inventoryTotals.expired.toLocaleString()}`],
      ];
      const cardGap = 4;
      const cardWidth = (usableWidth - cardGap * 2) / 3;
      summaryCards.forEach(([label, value], index) => {
        const column = index % 3;
        const row = Math.floor(index / 3);
        const x = margin + column * (cardWidth + cardGap);
        const cardY = y + row * 20;
        pdf.setFillColor(243, 246, 244);
        pdf.setDrawColor(217, 228, 222);
        pdf.roundedRect(x, cardY, cardWidth, 17, 1.5, 1.5, "FD");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(7);
        pdf.setTextColor(96, 106, 100);
        pdf.text(label.toUpperCase(), x + 4, cardY + 6);
        pdf.setFontSize(11);
        pdf.setTextColor(23, 26, 24);
        pdf.text(value, x + 4, cardY + 13);
      });
      y += 62;
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(96, 106, 100);
      pdf.text(
        `AVERAGE SALE: ${formatAmount(averageSale)}  |  INVENTORY PRODUCTS: ${inventory.length}  |  REPORT FIGURES USE DATABASE SALES SUMMARIES AND CURRENT INVENTORY VALUATIONS.`,
        margin,
        y,
      );
      y += 9;

      drawSectionTitle("Daily sales · latest 30 days");
      drawTable(
        "Daily sales · latest 30 days",
        [
          { label: "Date", width: 37 },
          { label: "Transactions", width: 27, align: "right" },
          { label: "Units", width: 24, align: "right" },
          { label: "Sales", width: 40, align: "right" },
          { label: "Cost of goods", width: 40, align: "right" },
          { label: "Gross profit", width: 42, align: "right" },
          { label: "Change vs prior day", width: 63 },
        ],
        dailyRows,
      );

      drawSectionTitle("Monthly sales · latest 12 months");
      drawTable(
        "Monthly sales · latest 12 months",
        [
          { label: "Month", width: 37 },
          { label: "Transactions", width: 27, align: "right" },
          { label: "Units", width: 24, align: "right" },
          { label: "Sales", width: 40, align: "right" },
          { label: "Cost of goods", width: 40, align: "right" },
          { label: "Gross profit", width: 42, align: "right" },
          { label: "Change vs prior month", width: 63 },
        ],
        monthlyRows,
      );

      drawSectionTitle("Current inventory by product");
      drawTable(
        "Current inventory by product",
        [
          { label: "Product / SKU", width: 50 },
          { label: "Unit", width: 18 },
          { label: "Added", width: 24, align: "right" },
          { label: "Sold", width: 24, align: "right" },
          { label: "On hand", width: 25, align: "right" },
          { label: "Sellable", width: 25, align: "right" },
          { label: "Expired", width: 22, align: "right" },
          { label: "Cost value", width: 30, align: "right" },
          { label: "Retail value", width: 30, align: "right" },
          { label: "Next expiry", width: 25 },
        ],
        inventoryRows,
      );

      const pageCount = pdf.getNumberOfPages();
      for (let page = 1; page <= pageCount; page += 1) {
        pdf.setPage(page);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7);
        pdf.setTextColor(105, 113, 108);
        pdf.text(
          "EMC SHOPPING HUB · INTERNAL SALES AND INVENTORY REPORT",
          margin,
          pageHeight - 6,
        );
        pdf.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 6, {
          align: "right",
        });
      }
      downloadBlob(
        pdf.output("blob"),
        `emc-shopping-hub-report-${timestamp.date}.pdf`,
      );
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? exportError.message
          : "Could not create the PDF report.",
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
      const metricCells = [
        ["SALES · LAST 30 DAYS", formatAmount(salesTotals.sales)],
        ["COST OF GOODS SOLD", formatAmount(salesTotals.costOfGoods)],
        ["GROSS PROFIT", formatAmount(salesTotals.grossProfit)],
        ["GROSS MARGIN", `${grossMargin.toFixed(2)}%`],
        ["TRANSACTIONS", salesTotals.transactions.toLocaleString()],
        ["UNITS SOLD", salesTotals.units.toLocaleString()],
        ["INVENTORY AT COST", formatAmount(inventoryTotals.costValue)],
        ["INVENTORY AT RETAIL", formatAmount(inventoryTotals.retailValue)],
        ["ON HAND / SELLABLE / EXPIRED", `${inventoryTotals.onHand.toLocaleString()} / ${inventoryTotals.sellable.toLocaleString()} / ${inventoryTotals.expired.toLocaleString()}`],
      ];
      const metricsTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        columnWidths: [4800, 4800, 4800],
        layout: TableLayoutType.FIXED,
        rows: [0, 1, 2].map(
          (rowIndex) =>
            new TableRow({
              cantSplit: true,
              children: [0, 1, 2].map((columnIndex) => {
                const [label, value] =
                  metricCells[rowIndex * 3 + columnIndex];
                return new TableCell({
                  width: { size: 4800, type: WidthType.DXA },
                  shading: { type: ShadingType.CLEAR, fill: "F3F6F4" },
                  margins: { top: 130, bottom: 130, left: 150, right: 150 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: label,
                          bold: true,
                          color: "075E54",
                          size: 15,
                        }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: value,
                          bold: true,
                          color: "171A18",
                          size: 25,
                        }),
                      ],
                    }),
                  ],
                });
              }),
            }),
        ),
      });

      const report = new Document({
        creator: "EMC Shopping Hub",
        title: "EMC Shopping Hub - Sales and Inventory Report",
        subject: "Sales and inventory report",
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
                margin: { top: 850, right: 720, bottom: 850, left: 720 },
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
                        text: "  EMC SHOPPING HUB  |  SALES AND INVENTORY",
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
                        text: "EMC SHOPPING HUB · SALES AND INVENTORY REPORT",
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
                alignment: AlignmentType.CENTER,
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: "EMC SHOPPING HUB",
                    bold: true,
                    color: "075E54",
                    size: 38,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 100 },
                children: [
                  new TextRun({
                    text: "SALES AND INVENTORY REPORT",
                    bold: true,
                    color: "A98520",
                    size: 24,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 200 },
                children: [
                  new TextRun({
                    text: `GENERATED ${timestamp.display}  ·  SALES: LATEST 30 DAYS  ·  MONTHLY: LATEST 12 MONTHS`.toUpperCase(),
                    color: "68716B",
                    size: 16,
                  }),
                ],
              }),
              makeDocxHeading("Executive summary"),
              metricsTable,
              new Paragraph({
                spacing: { before: 100, after: 80 },
                children: [
                  new TextRun({
                    text: `AVERAGE SALE: ${formatAmount(averageSale)}  ·  GROSS MARGIN IS GROSS PROFIT DIVIDED BY SALES REVENUE.`,
                    italics: true,
                    color: "68716B",
                    size: 16,
                  }),
                ],
              }),
              makeDocxHeading("Daily sales · latest 30 days"),
              makeDocxTable(
                ["Date", "Transactions", "Units sold", "Sales", "Cost of goods", "Gross profit", "Change vs prior day"],
                dailyRows,
                [1900, 1450, 1300, 2100, 2100, 2200, 3350],
              ),
              makeDocxHeading("Monthly sales · latest 12 months"),
              makeDocxTable(
                ["Month", "Transactions", "Units sold", "Sales", "Cost of goods", "Gross profit", "Change vs prior month"],
                monthlyRows,
                [1900, 1450, 1300, 2100, 2100, 2200, 3350],
              ),
              makeDocxHeading("Current inventory by product"),
              makeDocxTable(
                ["Product / SKU", "Unit", "Added", "Sold", "On hand", "Sellable", "Expired", "Cost value", "Retail value", "Next expiry"],
                inventoryRows,
                [2900, 800, 1100, 1100, 1250, 1250, 1100, 1650, 1650, 1600],
              ),
              new Paragraph({
                spacing: { before: 180 },
                children: [
                  new TextRun({
                    text: "CALCULATION NOTES: COST OF GOODS AND GROSS PROFIT COME FROM THE DATABASE SALES SUMMARIES. INVENTORY VALUES ARE CURRENT VALUATIONS. ON-HAND STOCK IS SPLIT INTO SELLABLE AND EXPIRED QUANTITIES; FIGURES MAY DIFFER FROM HISTORICAL STOCK AT THE TIME OF A SALE.",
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
        `emc-shopping-hub-report-${timestamp.date}.docx`,
      );
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? exportError.message
          : "Could not create the DOCX report.",
      );
    } finally {
      setExporting(null);
    }
  }

  const dailyValues = daily.map((day) => Number(day.total_sales));
  const monthlyMaximum = Math.max(
    ...monthly.map((month) => Number(month.total_sales)),
    1,
  );
  const dailyPath = makeWavePath(dailyValues);

  return (
    <PortalShell
      title="Reports and charts"
      description="Daily and monthly sales trends, profit, and current inventory valuation."
    >
      {error && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="audit-message">Loading reports...</p>}

      <div className="portal-toolbar report-exports">
        <p>Download the latest sales and current inventory report:</p>
        <button
          className="submit-button portal-action-button"
          disabled={loading || Boolean(error) || exporting !== null}
          onClick={() => void exportPdf()}
          type="button"
        >
          {exporting === "pdf" ? "Creating PDF..." : "Download PDF"}
        </button>
        <button
          className="secondary-button"
          disabled={loading || Boolean(error) || exporting !== null}
          onClick={() => void exportDocx()}
          type="button"
        >
          {exporting === "docx" ? "Creating DOCX..." : "Download DOCX"}
        </button>
      </div>

      <p className="eyebrow report-metric-heading">Sales · latest 30 days</p>
      <div className="metric-grid report-inventory-metrics">
        <article className="metric-card">
          <span>Sales revenue</span>
          <strong>{formatAmount(salesTotals.sales)}</strong>
        </article>
        <article className="metric-card">
          <span>Cost of goods sold</span>
          <strong>{formatAmount(salesTotals.costOfGoods)}</strong>
        </article>
        <article className="metric-card">
          <span>Gross profit</span>
          <strong>{formatAmount(salesTotals.grossProfit)}</strong>
        </article>
        <article className="metric-card">
          <span>Gross margin</span>
          <strong>{grossMargin.toFixed(2)}%</strong>
        </article>
        <article className="metric-card">
          <span>Transactions</span>
          <strong>{salesTotals.transactions.toLocaleString()}</strong>
        </article>
        <article className="metric-card">
          <span>Units sold</span>
          <strong>{salesTotals.units.toLocaleString()}</strong>
        </article>
        <article className="metric-card">
          <span>Average sale</span>
          <strong>{formatAmount(averageSale)}</strong>
        </article>
      </div>

      <p className="eyebrow report-metric-heading">Current inventory</p>
      <div className="metric-grid report-inventory-metrics">
        <article className="metric-card">
          <span>Inventory at cost</span>
          <strong>{formatAmount(inventoryTotals.costValue)}</strong>
        </article>
        <article className="metric-card">
          <span>Inventory at retail</span>
          <strong>{formatAmount(inventoryTotals.retailValue)}</strong>
        </article>
        <article className="metric-card">
          <span>Total on hand</span>
          <strong>{inventoryTotals.onHand.toLocaleString()}</strong>
        </article>
        <article className="metric-card">
          <span>Sellable units</span>
          <strong>{inventoryTotals.sellable.toLocaleString()}</strong>
        </article>
        <article className="metric-card">
          <span>Expired units</span>
          <strong>{inventoryTotals.expired.toLocaleString()}</strong>
        </article>
      </div>

      {!loading && (
        <div className="report-chart-grid">
          <section className="portal-card chart-card">
            <div className="portal-card-heading">
              <div>
                <p className="eyebrow">Daily</p>
                <h2>Sales trend · last 30 days</h2>
              </div>
            </div>
            {daily.length === 0 ? (
              <p className="audit-message">No daily sales data yet.</p>
            ) : (
              <>
                <svg
                  aria-label="Curved line chart of daily sales"
                  className="sales-wave-chart"
                  role="img"
                  viewBox="0 0 720 220"
                >
                  <path className="chart-grid-line" d="M 18 18 H 702 M 18 110 H 702 M 18 202 H 702" />
                  <path className="sales-wave-area" d={`${dailyPath} L 702 202 L 18 202 Z`} />
                  <path className="sales-wave-line" d={dailyPath} />
                </svg>
                <div className="chart-axis-labels">
                  <span>{formatDate(daily[0].sales_date)}</span>
                  <span>{formatDate(daily[daily.length - 1].sales_date)}</span>
                </div>
              </>
            )}
          </section>

          <section className="portal-card chart-card">
            <div className="portal-card-heading">
              <div>
                <p className="eyebrow">Monthly</p>
                <h2>Sales comparison · last 12 months</h2>
              </div>
            </div>
            {monthly.length === 0 ? (
              <p className="audit-message">No monthly sales data yet.</p>
            ) : (
              <div
                aria-label="Bar chart comparing monthly sales"
                className="monthly-bar-chart"
                role="img"
              >
                {monthly.map((month) => {
                  const amount = Number(month.total_sales);
                  return (
                    <div className="monthly-bar-column" key={month.sales_month}>
                      <span className="monthly-bar-value">
                        {formatAmount(amount)}
                      </span>
                      <div className="monthly-bar-track">
                        <div
                          className="monthly-bar"
                          style={{
                            height: `${Math.max(3, (amount / monthlyMaximum) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="monthly-bar-label">
                        {new Date(`${month.sales_month}T00:00:00`).toLocaleDateString(
                          undefined,
                          { month: "short" },
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {!loading && (
        <section className="portal-card report-table-card">
          <div className="portal-card-heading">
            <div>
              <p className="eyebrow">Sales performance</p>
              <h2>Recent daily summary</h2>
            </div>
          </div>
          <div className="audit-table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Transactions</th>
                  <th scope="col">Units sold</th>
                  <th scope="col">Sales</th>
                  <th scope="col">Cost of goods</th>
                  <th scope="col">Gross profit</th>
                  <th scope="col">Change</th>
                </tr>
              </thead>
              <tbody>
                {[...daily].reverse().map((day) => (
                  <tr key={day.sales_date}>
                    <td>{formatDate(day.sales_date)}</td>
                    <td>{day.transaction_count}</td>
                    <td>{Number(day.units_sold).toLocaleString()}</td>
                    <td>{formatAmount(day.total_sales)}</td>
                    <td>{formatAmount(day.cost_of_goods)}</td>
                    <td>{formatAmount(day.gross_profit)}</td>
                    <td>
                      {day.sales_change_percent === null
                        ? day.sales_trend.replace(/_/g, " ")
                        : `${day.sales_trend} ${Math.abs(day.sales_change_percent).toFixed(2)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!loading && (
        <section className="portal-card report-table-card">
          <div className="portal-card-heading">
            <div>
              <p className="eyebrow">Monthly performance</p>
              <h2>Recent monthly summary</h2>
            </div>
          </div>
          <div className="audit-table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  <th scope="col">Transactions</th>
                  <th scope="col">Units sold</th>
                  <th scope="col">Sales</th>
                  <th scope="col">Cost of goods</th>
                  <th scope="col">Gross profit</th>
                  <th scope="col">Change</th>
                </tr>
              </thead>
              <tbody>
                {[...monthly].reverse().map((month) => (
                  <tr key={month.sales_month}>
                    <td>{formatDate(month.sales_month)}</td>
                    <td>{month.transaction_count}</td>
                    <td>{Number(month.units_sold).toLocaleString()}</td>
                    <td>{formatAmount(month.total_sales)}</td>
                    <td>{formatAmount(month.cost_of_goods)}</td>
                    <td>{formatAmount(month.gross_profit)}</td>
                    <td>
                      {month.sales_change_percent === null
                        ? month.sales_trend.replace(/_/g, " ")
                        : `${month.sales_trend} ${Math.abs(month.sales_change_percent).toFixed(2)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </PortalShell>
  );
}
