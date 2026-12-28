import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { generateAssistantText } from "@/lib/ai/generateText";
import { requirePortalUser } from "@/lib/supabase/requirePortalUser";

export async function GET(request: Request) {
  const access = await requirePortalUser(request);
  if (access.response) {
    return access.response;
  }

  const client = createClient(access.url, access.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const [dailyResult, monthlyResult, productsResult, alertsResult] =
    await Promise.all([
      client
        .from("daily_sales_summary")
        .select(
          "sales_date, total_sales, cost_of_goods, gross_profit, sales_change_percent, sales_trend, transaction_count, units_sold",
        )
        .order("sales_date", { ascending: false })
        .limit(2),
      client
        .from("monthly_sales_summary")
        .select(
          "sales_month, total_sales, cost_of_goods, gross_profit, sales_change_percent, sales_trend, transaction_count, units_sold",
        )
        .order("sales_month", { ascending: false })
        .limit(2),
      client
        .from("frequently_purchased_products")
        .select(
          "product_id, product_name, units_sold_30d, purchase_count_30d, sales_revenue_30d, gross_profit_30d",
        )
        .order("rank", { ascending: true })
        .limit(5),
      client
        .from("inventory_notifications")
        .select("notification_type, severity, product_name, message")
        .order("event_date", { ascending: true })
        .limit(10),
    ]);

  const queryError =
    dailyResult.error ??
    monthlyResult.error ??
    productsResult.error ??
    alertsResult.error;
  if (queryError) {
    return NextResponse.json(
      { error: "Could not load sales and inventory summaries." },
      { status: 502 },
    );
  }

  if (
    !dailyResult.data ||
    !monthlyResult.data ||
    !productsResult.data ||
    !alertsResult.data
  ) {
    return NextResponse.json(
      { error: "The database returned incomplete sales and inventory summaries." },
      { status: 502 },
    );
  }

  const metrics = {
    daily: dailyResult.data[0] ?? null,
    previousDay: dailyResult.data[1] ?? null,
    monthly: monthlyResult.data[0] ?? null,
    previousMonth: monthlyResult.data[1] ?? null,
    frequentlyPurchased: productsResult.data,
    alerts: alertsResult.data,
  };

  try {
    const generated = await generateAssistantText(
      [
        "Write a concise supermarket management summary in 3 to 5 short sentences.",
        "Use only these metrics. Distinguish sales revenue from gross profit.",
        "Mention daily and monthly direction when available, the top frequently purchased products, and urgent expiry/low-stock alerts.",
        "Do not invent values or give medical, food-safety, or financial guarantees.",
        `Metrics: ${JSON.stringify(metrics)}`,
      ].join("\n"),
    );

    return NextResponse.json({
      metrics,
      summary: generated.text,
      provider: generated.provider,
    });
  } catch (error) {
    return NextResponse.json(
      {
        metrics,
        error:
          error instanceof Error
            ? error.message
            : "Could not generate the supermarket summary.",
      },
      { status: 503 },
    );
  }
}
