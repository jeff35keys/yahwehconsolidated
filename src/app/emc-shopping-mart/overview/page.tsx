"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { formatAmount, formatDateTime } from "@/lib/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useInventoryRefresh } from "@/lib/useInventoryRefresh";

type InventoryRow = {
  product_id: string;
  name: string;
  unit: string;
  available_quantity: number;
  sellable_quantity: number;
  stock_cost_value: number;
  stock_retail_value: number;
};

type PeriodSummary = {
  total_sales: number;
  gross_profit: number;
  sales_change_percent: number | null;
  sales_trend: string;
  transaction_count: number;
};

type RecentSale = {
  id: string;
  sale_number: number;
  total_amount: number;
  payment_method: string;
  created_at: string;
};

type DashboardData = {
  inventory: InventoryRow[];
  daily: PeriodSummary | null;
  monthly: PeriodSummary | null;
  recentSales: RecentSale[];
  alertCount: number;
};

function trendText(period: PeriodSummary | null) {
  if (!period) {
    return "No sales recorded";
  }
  if (
    period.sales_trend === "no_previous_day" ||
    period.sales_trend === "no_previous_month"
  ) {
    return "No previous period";
  }
  if (period.sales_change_percent === null) {
    return period.sales_trend === "up" ? "Up from zero" : period.sales_trend;
  }
  const direction = period.sales_trend === "up" ? "Up" : period.sales_trend;
  return `${direction} ${Math.abs(period.sales_change_percent).toFixed(2)}%`;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const supabase = createSupabaseBrowserClient();
      const [inventoryResult, dailyResult, monthlyResult, salesResult, alertsResult] =
        await Promise.all([
          supabase
            .from("product_inventory")
            .select(
              "product_id, name, unit, available_quantity, sellable_quantity, stock_cost_value, stock_retail_value",
            )
            .eq("is_active", true)
            .order("name"),
          supabase
            .from("daily_sales_summary")
            .select(
              "total_sales, gross_profit, sales_change_percent, sales_trend, transaction_count",
            )
            .order("sales_date", { ascending: false })
            .limit(1),
          supabase
            .from("monthly_sales_summary")
            .select(
              "total_sales, gross_profit, sales_change_percent, sales_trend, transaction_count",
            )
            .order("sales_month", { ascending: false })
            .limit(1),
          supabase
            .from("sales")
            .select("id, sale_number, total_amount, payment_method, created_at")
            .order("created_at", { ascending: false })
            .limit(5),
          supabase
            .from("inventory_notifications")
            .select("notification_key", { count: "exact", head: true }),
        ]);

      const queryError =
        inventoryResult.error ??
        dailyResult.error ??
        monthlyResult.error ??
        salesResult.error ??
        alertsResult.error;
      if (queryError) {
        throw queryError;
      }

      const inventory = (inventoryResult.data ?? []) as InventoryRow[];
      setData({
        inventory,
        daily: (dailyResult.data?.[0] as PeriodSummary | undefined) ?? null,
        monthly: (monthlyResult.data?.[0] as PeriodSummary | undefined) ?? null,
        recentSales: (salesResult.data ?? []) as RecentSale[],
        alertCount: alertsResult.count ?? 0,
      });
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load the dashboard.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useInventoryRefresh(() => {
    void loadDashboard();
  });

  const totals = data?.inventory.reduce(
    (result, item) => ({
      products: result.products + 1,
      quantity: result.quantity + Number(item.available_quantity),
      cost: result.cost + Number(item.stock_cost_value),
      retail: result.retail + Number(item.stock_retail_value),
    }),
    { products: 0, quantity: 0, cost: 0, retail: 0 },
  );

  return (
    <PortalShell
      title="EMC Shopping Hub overview"
      description="Daily view of EMC Shopping Hub stock, sales, and inventory alerts."
    >
      {error && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="audit-message">Loading your workspace...</p>}

      {data && (
        <>
          <div className="metric-grid dashboard-metrics">
            <article className="metric-card">
              <span>Today&apos;s sales</span>
              <strong>{formatAmount(data.daily?.total_sales)}</strong>
              <small>{trendText(data.daily)}</small>
            </article>
            <article className="metric-card">
              <span>Today&apos;s gross profit</span>
              <strong>{formatAmount(data.daily?.gross_profit)}</strong>
              <small>{data.daily?.transaction_count ?? 0} transactions</small>
            </article>
            <article className="metric-card">
              <span>This month&apos;s sales</span>
              <strong>{formatAmount(data.monthly?.total_sales)}</strong>
              <small>{trendText(data.monthly)}</small>
            </article>
            <article className="metric-card">
              <span>Inventory at cost</span>
              <strong>{formatAmount(totals?.cost)}</strong>
              <small>{totals?.products ?? 0} active products</small>
            </article>
            <article className="metric-card">
              <span>Units on hand</span>
              <strong>{totals?.quantity.toLocaleString() ?? "0"}</strong>
              <small>Includes sellable and expired stock</small>
            </article>
            <article className="metric-card">
              <span>Inventory retail value</span>
              <strong>{formatAmount(totals?.retail)}</strong>
              <small>Based on current selling prices</small>
            </article>
            <article className="metric-card">
              <span>Inventory alerts</span>
              <strong>{data.alertCount}</strong>
              <small>Expiry and low-stock warnings</small>
            </article>
          </div>

          <div className="dashboard-grid">
            <section className="portal-card">
              <div className="portal-card-heading">
                <div>
                  <p className="eyebrow">Quick actions</p>
                  <h2>Get work done</h2>
                </div>
              </div>
              <div className="quick-action-grid">
                <Link className="quick-action" href="/sales/new">
                  <strong>Record a sale</strong>
                  <span>Checkout products and update stock automatically.</span>
                </Link>
                <Link className="quick-action" href="/products">
                  <strong>Browse products</strong>
                  <span>Check available quantities and expiry information.</span>
                </Link>
                <Link className="quick-action" href="/reports">
                  <strong>View reports</strong>
                  <span>Review daily/monthly trends and export reports.</span>
                </Link>
                <Link className="quick-action" href="/notifications">
                  <strong>Review alerts</strong>
                  <span>{data.alertCount} inventory notifications need attention.</span>
                </Link>
              </div>
            </section>

            <section className="portal-card">
              <div className="portal-card-heading">
                <div>
                  <p className="eyebrow">Latest activity</p>
                  <h2>Recent sales</h2>
                </div>
                <Link className="portal-inline-link" href="/sales">
                  View all
                </Link>
              </div>
              {data.recentSales.length === 0 ? (
                <p className="audit-message">No sales recorded yet.</p>
              ) : (
                <div className="recent-sales-list">
                  {data.recentSales.map((sale) => (
                    <Link
                      className="recent-sale-row"
                      href="/sales"
                      key={sale.id}
                    >
                      <span>
                        <strong>Sale #{sale.sale_number}</strong>
                        <small>{formatDateTime(sale.created_at)}</small>
                      </span>
                      <span className="recent-sale-total">
                        {formatAmount(sale.total_amount)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="portal-card">
              <div className="portal-card-heading">
                <div>
                  <p className="eyebrow">Active catalog</p>
                  <h2>Products and availability</h2>
                </div>
                <Link className="portal-inline-link" href="/products">
                  View all
                </Link>
              </div>
              {data.inventory.length === 0 ? (
                <p className="audit-message">No active products have been added.</p>
              ) : (
                <div className="recent-sales-list">
                  {data.inventory.slice(0, 5).map((product) => (
                    <Link
                      className="recent-sale-row"
                      href="/products"
                      key={product.product_id}
                    >
                      <span>
                        <strong>{product.name}</strong>
                        <small>
                          {Number(product.sellable_quantity).toLocaleString()}{" "}
                          {product.unit} available to sell
                        </small>
                      </span>
                      <span className="recent-sale-total">
                        {Number(product.available_quantity).toLocaleString()}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </PortalShell>
  );
}
