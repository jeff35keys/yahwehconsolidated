"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PortalShell } from "@/components/PortalShell";
import { formatAmount, formatDate } from "@/lib/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useInventoryRefresh } from "@/lib/useInventoryRefresh";

type ProductInventoryRow = {
  product_id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  category_id: string | null;
  unit: string;
  cost_price: number;
  selling_price: number;
  reorder_level: number;
  available_quantity: number;
  sellable_quantity: number;
  expired_quantity: number;
  stock_cost_value: number;
  stock_retail_value: number;
  total_added: number;
  total_sold: number;
  next_expiry_date: string | null;
};

type Category = {
  id: string;
  name: string;
};

export default function ProductsPage() {
  const [products, setProducts] = useState<ProductInventoryRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    try {
      const supabase = createSupabaseBrowserClient();
      const [inventoryResult, categoryResult] = await Promise.all([
        supabase
          .from("product_inventory")
          .select(
            "product_id, name, sku, barcode, category_id, unit, cost_price, selling_price, reorder_level, available_quantity, sellable_quantity, expired_quantity, stock_cost_value, stock_retail_value, total_added, total_sold, next_expiry_date",
          )
          .eq("is_active", true)
          .order("name"),
        supabase.from("categories").select("id, name").order("name"),
      ]);

      const queryError = inventoryResult.error ?? categoryResult.error;
      if (queryError) {
        throw queryError;
      }

      setProducts((inventoryResult.data ?? []) as ProductInventoryRow[]);
      setCategories((categoryResult.data ?? []) as Category[]);
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load products and stock.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useInventoryRefresh(() => {
    void loadProducts();
  });

  const visibleProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) {
      return products;
    }
    return products.filter((product) =>
      [product.name, product.sku ?? "", product.barcode ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [products, search]);

  const categoryNames = new Map(
    categories.map((category) => [category.id, category.name]),
  );

  return (
    <PortalShell
      title="Products and stock"
      description="Search the catalog and see on-hand, sellable, expired, and valuation totals."
    >
      <div className="portal-toolbar">
        <label className="portal-search">
          Search products
          <input
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, SKU, or barcode"
            type="search"
            value={search}
          />
        </label>
        <Link className="submit-button portal-action-button" href="/sales/new">
          Record a sale
        </Link>
      </div>

      {error && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="audit-message">Loading product stock...</p>}
      {!loading && !error && visibleProducts.length === 0 && (
        <p className="audit-message">
          {products.length === 0
            ? "No active products yet. Ask an administrator to add products and receive stock."
            : "No products match your search."}
        </p>
      )}

      {!loading && !error && visibleProducts.length > 0 && (
        <div className="audit-table-wrap">
          <table className="audit-table inventory-table">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Category</th>
                <th scope="col">On hand</th>
                <th scope="col">Sellable</th>
                <th scope="col">Expired</th>
                <th scope="col">Added</th>
                <th scope="col">Sold</th>
                <th scope="col">Cost value</th>
                <th scope="col">Retail value</th>
                <th scope="col">Next expiry</th>
              </tr>
            </thead>
            <tbody>
              {visibleProducts.map((product) => (
                <tr key={product.product_id}>
                  <td>
                    <strong>{product.name}</strong>
                    <small className="table-subtext">
                      {product.sku || product.barcode || "No SKU/barcode"} ·{" "}
                      {formatAmount(product.selling_price)} / {product.unit}
                    </small>
                  </td>
                  <td>
                    {product.category_id
                      ? categoryNames.get(product.category_id) ?? "Uncategorized"
                      : "Uncategorized"}
                  </td>
                  <td>
                    {Number(product.available_quantity).toLocaleString()}{" "}
                    {product.unit}
                  </td>
                  <td>
                    {Number(product.sellable_quantity).toLocaleString()}{" "}
                    {product.unit}
                  </td>
                  <td>{Number(product.expired_quantity).toLocaleString()}</td>
                  <td>{Number(product.total_added).toLocaleString()}</td>
                  <td>{Number(product.total_sold).toLocaleString()}</td>
                  <td>{formatAmount(product.stock_cost_value)}</td>
                  <td>{formatAmount(product.stock_retail_value)}</td>
                  <td>
                    {product.next_expiry_date
                      ? formatDate(product.next_expiry_date)
                      : "Not set"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="portal-footnote">
        Stock value includes all remaining batches. Expired stock is shown
        separately and cannot be sold.
      </p>
    </PortalShell>
  );
}
