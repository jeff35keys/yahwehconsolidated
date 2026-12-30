"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useToast } from "@/components/ToastProvider";
import { PortalShell } from "@/components/PortalShell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  announceInventoryUpdated,
  useInventoryRefresh,
} from "@/lib/useInventoryRefresh";

type ProductChoice = {
  product_id: string;
  name: string;
  sku: string | null;
  unit: string;
  cost_price: number;
};

type Notice = {
  kind: "success" | "error";
  text: string;
};

export default function RestockPage() {
  const showToast = useToast();
  const [products, setProducts] = useState<ProductChoice[]>([]);
  const [productId, setProductId] = useState("");
  const productIdRef = useRef("");
  const [quantity, setQuantity] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const loadProducts = useCallback(async () => {
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: queryError } = await supabase
        .from("product_inventory")
        .select("product_id, name, sku, unit, cost_price")
        .eq("is_active", true)
        .order("name");

      if (queryError) {
        throw queryError;
      }

      const choices = (data ?? []) as ProductChoice[];
      setProducts(choices);
      const currentProduct = choices.find(
        (product) => product.product_id === productIdRef.current,
      );
      const selectedProduct = currentProduct ?? choices[0];
      const selectedProductId = selectedProduct?.product_id ?? "";
      productIdRef.current = selectedProductId;
      setProductId(selectedProductId);
      if (!currentProduct && selectedProduct) {
        setUnitCost(String(selectedProduct.cost_price));
      }
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load products.",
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

  const selectedProduct = products.find(
    (product) => product.product_id === productId,
  );

  function chooseProduct(id: string) {
    productIdRef.current = id;
    setProductId(id);
    const choice = products.find((product) => product.product_id === id);
    if (choice) {
      setUnitCost(String(choice.cost_price));
    }
  }

  async function receiveStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    const parsedQuantity = Number(quantity);
    const parsedCost = Number(unitCost);
    if (
      !productId ||
      !Number.isFinite(parsedQuantity) ||
      parsedQuantity <= 0 ||
      parsedQuantity !== Math.round(parsedQuantity * 1000) / 1000 ||
      !Number.isFinite(parsedCost) ||
      parsedCost < 0
    ) {
      setNotice({
        kind: "error",
        text: "Choose a product and enter a positive quantity (up to 3 decimals) and a valid unit cost.",
      });
      return;
    }

    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: receiptError } = await supabase.rpc(
        "record_stock_receipt",
        {
          p_product_id: productId,
          p_quantity: parsedQuantity,
          p_unit_cost: parsedCost,
          p_expires_on: expiresOn || null,
          p_notes: notes.trim() || null,
        },
      );

      if (receiptError) {
        throw receiptError;
      }
      if (typeof data !== "string" || !data) {
        throw new Error("The re-stock entry was saved without a batch reference.");
      }

      showToast(
        `${parsedQuantity} ${selectedProduct?.unit ?? "units"} added for ${selectedProduct?.name ?? "the selected product"}. Batch reference: ${data.slice(0, 8).toUpperCase()}.`,
      );
      setNotice({
        kind: "success",
        text: `Re-stock saved: ${parsedQuantity} ${selectedProduct?.unit ?? "units"} added for ${selectedProduct?.name ?? "the selected product"}.`,
      });
      announceInventoryUpdated();
      setQuantity("");
      setExpiresOn("");
      setNotes("");
    } catch (receiptError) {
      setNotice({
        kind: "error",
        text:
          receiptError instanceof Error
            ? receiptError.message
            : "Could not re-stock this product.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalShell
      title="Re-stock"
      description="Add a new inventory batch to an existing product. Re-stocking is restricted to administrators."
      requiredRole="admin"
    >
      {error && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="audit-message">Loading product catalog...</p>}
      {!loading && products.length === 0 && (
        <p className="audit-message">
          Add an active product before re-stocking inventory.
        </p>
      )}

      <section className="portal-card stock-receipt-card">
        <form className="portal-form" onSubmit={receiveStock}>
          <label className="portal-form-label">
            Product
            <select
              onChange={(event) => chooseProduct(event.target.value)}
              required
              value={productId}
            >
              <option value="">Choose product</option>
              {products.map((product) => (
                <option key={product.product_id} value={product.product_id}>
                  {product.name} {product.sku ? `(${product.sku})` : ""}
                </option>
              ))}
            </select>
          </label>

          <div className="product-form-grid">
            <label className="portal-form-label">
              Quantity to add{selectedProduct ? ` (${selectedProduct.unit})` : ""}
              <input
                min="0.001"
                onChange={(event) => setQuantity(event.target.value)}
                required
                step="0.001"
                type="number"
                value={quantity}
              />
              <span className="field-note">
                Enter the number of units being added to this product&apos;s
                inventory. Up to 3 decimal places are supported.
              </span>
            </label>
            <label className="portal-form-label">
              Unit cost
              <input
                min="0"
                onChange={(event) => setUnitCost(event.target.value)}
                required
                step="0.01"
                type="number"
                value={unitCost}
              />
            </label>
            <label className="portal-form-label">
              Expiry date (optional)
              <input
                onChange={(event) => setExpiresOn(event.target.value)}
                type="date"
                value={expiresOn}
              />
            </label>
            <label className="portal-form-label">
              Notes (optional)
              <input
                maxLength={500}
                onChange={(event) => setNotes(event.target.value)}
                value={notes}
              />
            </label>
          </div>

          {notice && (
            <p
              aria-live="polite"
              className={`notice notice-${notice.kind}`}
              role={notice.kind === "error" ? "alert" : "status"}
            >
              {notice.text}
            </p>
          )}
          <button
            className="submit-button"
            disabled={saving || loading || products.length === 0}
            type="submit"
          >
            {saving ? "Saving re-stock..." : "Re-stock product"}
          </button>
        </form>
      </section>
    </PortalShell>
  );
}
