"use client";

import { useCallback, useEffect, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatAmount } from "@/lib/format";

type SalesPeriod = {
  total_sales: number;
  gross_profit: number;
  cost_of_goods: number;
  sales_change_percent: number | null;
  sales_trend: string;
  transaction_count: number;
  units_sold: number;
};

type FrequentProduct = {
  product_id: string;
  product_name: string;
  units_sold_30d: number;
  purchase_count_30d: number;
  sales_revenue_30d: number;
  gross_profit_30d: number;
};

type AssistantMetrics = {
  daily: SalesPeriod | null;
  monthly: SalesPeriod | null;
  frequentlyPurchased: FrequentProduct[];
};

type AssistantResult = {
  metrics?: AssistantMetrics;
  summary?: string;
  provider?: string;
  error?: string;
};

function trend(period: SalesPeriod | null) {
  if (!period) {
    return "No sales yet";
  }
  if (period.sales_trend === "no_previous_day" ||
      period.sales_trend === "no_previous_month") {
    return "No previous period";
  }
  if (period.sales_change_percent === null) {
    return period.sales_trend === "up" ? "Up from zero" : period.sales_trend;
  }
  const direction = period.sales_trend === "up" ? "Up" : period.sales_trend;
  return `${direction} ${Math.abs(period.sales_change_percent).toFixed(2)}%`;
}

export default function AdminAssistantPage() {
  const [result, setResult] = useState<AssistantResult | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) {
        throw sessionError;
      }
      if (!session) {
        throw new Error("Sign in to view market insights.");
      }

      const response = await fetch("/api/assistant/sales-summary", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const body = (await response.json()) as AssistantResult;
      setResult(body);
    } catch (error) {
      setResult({
        error:
          error instanceof Error
            ? error.message
            : "Could not load the supermarket summary.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const metrics = result?.metrics;

  return (
    <PortalShell
      title="Market insight"
      description="SQL calculates the sales figures; AI summarizes trends, popular products, and inventory alerts."
    >
      <div className="portal-toolbar">
        <button
          className="secondary-button"
          disabled={loading}
          onClick={() => void loadSummary()}
          type="button"
        >
          {loading ? "Refreshing..." : "Refresh insights"}
        </button>
      </div>
      {loading && <p className="audit-message">Loading sales insights...</p>}
      {result?.error && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {result.error}
        </p>
      )}

      {metrics && (
        <>
            <div className="metric-grid">
              <article className="metric-card">
                <span>Today&apos;s sales</span>
                <strong>{formatAmount(metrics.daily?.total_sales)}</strong>
                <small>{trend(metrics.daily)}</small>
              </article>
              <article className="metric-card">
                <span>Today&apos;s gross profit</span>
                <strong>{formatAmount(metrics.daily?.gross_profit)}</strong>
                <small>{metrics.daily?.transaction_count ?? 0} transactions</small>
              </article>
              <article className="metric-card">
                <span>This month&apos;s sales</span>
                <strong>{formatAmount(metrics.monthly?.total_sales)}</strong>
                <small>{trend(metrics.monthly)}</small>
              </article>
              <article className="metric-card">
                <span>This month&apos;s gross profit</span>
                <strong>{formatAmount(metrics.monthly?.gross_profit)}</strong>
                <small>{metrics.monthly?.units_sold ?? 0} units sold</small>
              </article>
            </div>

            {result.summary && (
              <article className="assistant-summary">
                <div className="notification-heading">
                  <p className="eyebrow">Summary for Yahweh Supermarket</p>
                  {result.provider && <span>Powered by {result.provider}</span>}
                </div>
                <p>{result.summary}</p>
              </article>
            )}

            <section className="assistant-products">
              <div className="audit-heading">
                <div>
                  <p className="eyebrow">Last 30 days</p>
                  <h2>Frequently purchased products</h2>
                </div>
              </div>
              {metrics.frequentlyPurchased.length === 0 ? (
                <p className="audit-message">No sales recorded in the last 30 days.</p>
              ) : (
                <div className="audit-table-wrap">
                  <table className="audit-table">
                    <thead>
                      <tr>
                        <th scope="col">Product</th>
                        <th scope="col">Units sold</th>
                        <th scope="col">Purchases</th>
                        <th scope="col">Sales</th>
                        <th scope="col">Gross profit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.frequentlyPurchased.map((product) => (
                        <tr key={product.product_id}>
                          <td>{product.product_name}</td>
                          <td>{product.units_sold_30d}</td>
                          <td>{product.purchase_count_30d}</td>
                          <td>{formatAmount(product.sales_revenue_30d)}</td>
                          <td>{formatAmount(product.gross_profit_30d)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
        </>
      )}
    </PortalShell>
  );
}
