"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useToast } from "@/components/ToastProvider";
import { PortalShell } from "@/components/PortalShell";
import { getErrorMessage } from "@/lib/errors";
import { formatAmount } from "@/lib/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  announceInventoryUpdated,
  useInventoryRefresh,
} from "@/lib/useInventoryRefresh";

type StockProduct = {
  product_id: string;
  name: string;
  sku: string | null;
  unit: string;
  selling_price: number;
  sellable_quantity: number;
};

type CartLine = {
  key: string;
  source: "catalog" | "manual";
  product_id: string | null;
  name: string;
  unit: string;
  selling_price: number;
  sellable_quantity: number;
  quantity: number;
};

type Notice = {
  kind: "success" | "error";
  text: string;
};

async function loadSaleProducts() {
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("product_inventory")
    .select("product_id, name, sku, unit, selling_price, sellable_quantity")
    .eq("is_active", true)
    .order("name");

  if (error) {
    throw error;
  }

  return (data ?? []) as StockProduct[];
}

export default function NewSalePage() {
  const showToast = useToast();
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState("");
  const [manualFormOpen, setManualFormOpen] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualQuantity, setManualQuantity] = useState("1");
  const [manualPrice, setManualPrice] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const loadProducts = useCallback(async () => {
    try {
      const choices = await loadSaleProducts();
      setProducts(choices);
      setCart((current) =>
        current.map((line) => {
          if (!line.product_id) {
            return line;
          }
          const latest = choices.find(
            (product) => product.product_id === line.product_id,
          );
          return {
            ...line,
            sellable_quantity: Number(latest?.sellable_quantity ?? 0),
          };
        }),
      );
      setError(null);
    } catch (loadError) {
      setError(
        getErrorMessage(
          loadError,
          "Could not load products available for sale.",
        ),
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
    if (term.length < 2) {
      return [];
    }
    return products.filter((product) =>
      `${product.name} ${product.sku ?? ""}`.toLowerCase().includes(term),
    );
  }, [products, search]);

  const total = cart.reduce(
    (sum, line) =>
      sum +
      Math.round(Number(line.selling_price) * line.quantity * 100) / 100,
    0,
  );

  function addProduct(product: StockProduct) {
    setNotice(null);
    if (Number(product.sellable_quantity) <= 0) {
      setNotice({
        kind: "error",
        text: `${product.name} has no sellable stock. Re-stock it before adding it to this sale.`,
      });
      return;
    }
    const existing = cart.find(
      (line) => line.product_id === product.product_id,
    );
    if (existing) {
      if (existing.quantity >= Number(product.sellable_quantity)) {
        setNotice({
          kind: "error",
          text: `Only ${product.sellable_quantity} ${product.unit} of ${product.name} are available to sell.`,
        });
        return;
      }
      setCart((current) =>
        current.map((line) =>
          line.product_id === product.product_id
            ? { ...line, quantity: line.quantity + 1 }
            : line,
        ),
      );
      return;
    }
    setCart((current) => [
      ...current,
      {
        key: product.product_id,
        source: "catalog",
        product_id: product.product_id,
        name: product.name,
        unit: product.unit,
        selling_price: Number(product.selling_price),
        sellable_quantity: Number(product.sellable_quantity),
        quantity: Math.min(1, Number(product.sellable_quantity)),
      },
    ]);
    setSearch("");
  }

  function addManualItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    const name = manualName.trim();
    const quantity = Number(manualQuantity);
    const unitPrice = Number(manualPrice);
    if (name.length < 2 || name.length > 120) {
      setNotice({
        kind: "error",
        text: "Enter an item or drug name between 2 and 120 characters.",
      });
      return;
    }
    if (
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity !== Math.round(quantity * 1000) / 1000
    ) {
      setNotice({
        kind: "error",
        text: "Enter a positive quantity with up to 3 decimal places.",
      });
      return;
    }
    if (
      !Number.isFinite(unitPrice) ||
      unitPrice < 0 ||
      unitPrice !== Math.round(unitPrice * 100) / 100
    ) {
      setNotice({
        kind: "error",
        text: "Enter a valid selling price with up to 2 decimal places.",
      });
      return;
    }

    setCart((current) => [
      ...current,
      {
        key: `manual-${crypto.randomUUID()}`,
        source: "manual",
        product_id: null,
        name,
        unit: "unit",
        selling_price: unitPrice,
        sellable_quantity: 0,
        quantity,
      },
    ]);
    setManualName("");
    setManualQuantity("1");
    setManualPrice("");
    setManualFormOpen(false);
    setSearch("");
  }

  function changeQuantity(key: string, value: string) {
    setNotice(null);
    const quantity = Number(value);
    setCart((current) =>
      current.map((line) =>
        line.key === key
          ? {
              ...line,
              quantity: Number.isFinite(quantity) ? quantity : 0,
            }
          : line,
      ),
    );
  }

  function removeProduct(key: string) {
    setCart((current) => current.filter((line) => line.key !== key));
  }

  async function submitSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    if (cart.length === 0) {
      setNotice({ kind: "error", text: "Add at least one product to the sale." });
      return;
    }
    const invalidQuantity = cart.find(
      (line) => !Number.isFinite(line.quantity) || line.quantity <= 0,
    );
    if (invalidQuantity) {
      setNotice({
        kind: "error",
        text: `Enter a quantity greater than zero for ${invalidQuantity.name}.`,
      });
      return;
    }

    const overStock = cart.find(
      (line) =>
        line.source === "catalog" &&
        line.quantity > Number(line.sellable_quantity),
    );
    if (overStock) {
      setNotice({
        kind: "error",
        text: `Only ${Number(overStock.sellable_quantity).toLocaleString()} ${overStock.unit} of ${overStock.name} are currently available to sell. Reduce the quantity before completing the sale.`,
      });
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: saleError } = await supabase.rpc("record_sale", {
        p_items: cart
          .filter(
            (line): line is CartLine & { product_id: string } =>
              line.source === "catalog" && line.product_id !== null,
          )
          .map((line) => ({
            product_id: line.product_id,
            quantity: line.quantity,
          })),
        p_other_items: cart
          .filter((line) => line.source === "manual")
          .map((line) => ({
            product_name: line.name,
            quantity: line.quantity,
            unit_price: line.selling_price,
          })),
        p_payment_method: paymentMethod,
        p_notes: notes.trim() || null,
      });

      if (saleError) {
        throw saleError;
      }
      if (typeof data !== "string" || !data) {
        throw new Error("The sale was saved without a receipt reference.");
      }

      const { data: receipt, error: receiptLookupError } = await supabase
        .from("sales")
        .select("sale_number")
        .eq("id", data)
        .single();

      const sold = new Map(
        cart.flatMap((line) =>
          line.product_id ? [[line.product_id, line.quantity] as const] : [],
        ),
      );
      setProducts((current) =>
        current.map((product) => ({
          ...product,
          sellable_quantity: Math.max(
            0,
            Number(product.sellable_quantity) -
              (sold.get(product.product_id) ?? 0),
          ),
        })),
      );
      announceInventoryUpdated();
      setCart([]);
      setNotes("");
      setManualName("");
      setManualPrice("");
      setManualQuantity("1");
      if (receiptLookupError || !receipt) {
        setNotice({
          kind: "error",
          text: `Sale was saved, but its receipt number could not be loaded. Verify it in Transaction History using reference ${data.slice(0, 8).toUpperCase()}.`,
        });
      } else {
        showToast(`Sale recorded successfully. Receipt #${receipt.sale_number}.`);
      }
    } catch (saleError) {
      let message = getErrorMessage(saleError, "Could not record this sale.");

      if (/insufficient non-expired stock|stock changed while recording/i.test(message)) {
        try {
          const latestProducts = await loadSaleProducts();
          setProducts(latestProducts);
          setCart((current) =>
            current.map((line) => {
              if (!line.product_id) {
                return line;
              }
              const latest = latestProducts.find(
                (product) => product.product_id === line.product_id,
              );
              return {
                ...line,
                sellable_quantity: Number(latest?.sellable_quantity ?? 0),
              };
            }),
          );
          const affected = cart.find(
            (line) =>
              line.source === "catalog" && message.includes(line.name),
          );
          if (affected) {
            const latest = latestProducts.find(
              (product) => product.product_id === affected.product_id,
            );
            message = `Only ${Number(latest?.sellable_quantity ?? 0).toLocaleString()} ${affected.unit} of ${affected.name} are currently available to sell. Available stock has been refreshed.`;
          } else {
            message = `${message} Available stock has been refreshed.`;
          }
        } catch (refreshError) {
          const detail = getErrorMessage(
            refreshError,
            "Unknown stock refresh error.",
          );
          message += ` Could not refresh the available quantity: ${detail}`;
        }
      }

      setNotice({
        kind: "error",
        text: message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PortalShell
      title="Record a sale"
      description="Search for a catalog product or add a manual pharmacy item, then complete the sale."
    >
      {error && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      <div className="checkout-layout">
        <section className="portal-card">
          <div className="portal-card-heading">
            <div>
              <p className="eyebrow">Find an item</p>
              <h2>Search products</h2>
            </div>
          </div>
          <label className="portal-search">
            Product name or SKU
            <input
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Type at least 2 characters"
              type="search"
              value={search}
            />
          </label>
          {loading && <p className="audit-message">Loading product search...</p>}
          {!loading && search.trim().length < 2 && (
            <p className="audit-message">
              Search the catalog to add an in-stock product to this sale.
            </p>
          )}
          {!loading &&
            search.trim().length >= 2 &&
            visibleProducts.length === 0 && (
              <p className="audit-message">
                No catalog products match this search. Add it as a manual
                pharmacy or other sale below.
              </p>
            )}
          {visibleProducts.length > 0 && (
            <div className="checkout-product-list">
              {visibleProducts.slice(0, 20).map((product) => (
                <button
                  className="checkout-product"
                  disabled={Number(product.sellable_quantity) <= 0}
                  key={product.product_id}
                  onClick={() => addProduct(product)}
                  type="button"
                >
                  <span>
                    <strong>{product.name}</strong>
                    <small>
                      {product.sku || "No SKU"} ·{" "}
                      {Number(product.sellable_quantity).toLocaleString()}{" "}
                      {product.unit}{" "}
                      {Number(product.sellable_quantity) > 0
                        ? "available"
                        : "out of stock"}
                    </small>
                  </span>
                  <strong>{formatAmount(product.selling_price)}</strong>
                </button>
              ))}
              {visibleProducts.length > 20 && (
                <p className="field-note">
                  Showing 20 matches. Refine your search to see other products.
                </p>
              )}
            </div>
          )}

          <div className="manual-sale-entry">
            <button
              aria-expanded={manualFormOpen}
              className="secondary-button"
              onClick={() => setManualFormOpen((open) => !open)}
              type="button"
            >
              {manualFormOpen
                ? "Cancel manual item"
                : "Add pharmacy / other item"}
            </button>
            {manualFormOpen && (
              <form className="manual-sale-form" onSubmit={addManualItem}>
                <label className="portal-form-label">
                  Drug or item name
                  <input
                    maxLength={120}
                    minLength={2}
                    onChange={(event) => setManualName(event.target.value)}
                    required
                    value={manualName}
                  />
                </label>
                <div className="manual-sale-fields">
                  <label className="portal-form-label">
                    Quantity
                    <input
                      min="0.001"
                      onChange={(event) => setManualQuantity(event.target.value)}
                      required
                      step="0.001"
                      type="number"
                      value={manualQuantity}
                    />
                  </label>
                  <label className="portal-form-label">
                    Unit selling price
                    <input
                      min="0"
                      onChange={(event) => setManualPrice(event.target.value)}
                      required
                      step="0.01"
                      type="number"
                      value={manualPrice}
                    />
                  </label>
                </div>
                <p className="field-note">
                  Manual items are included in the sale receipt and daily sales,
                  but are not added to inventory. Cost is not recorded for these
                  items.
                </p>
                <button className="submit-button" type="submit">
                  Add item to sale
                </button>
              </form>
            )}
          </div>
        </section>

        <form className="portal-card checkout-cart" onSubmit={submitSale}>
          <div className="portal-card-heading">
            <div>
              <p className="eyebrow">Current sale</p>
              <h2>Checkout</h2>
            </div>
          </div>
          {cart.length === 0 ? (
            <p className="audit-message">Choose products to start a sale.</p>
          ) : (
            <div className="cart-list">
              {cart.map((line) => (
                <div className="cart-line" key={line.key}>
                  <div className="cart-line-details">
                    <strong>{line.name}</strong>
                    <small>{formatAmount(line.selling_price)} per {line.unit}</small>
                    {line.source === "manual" ? (
                      <small className="cart-availability-note">
                        Manual sale · not inventory-tracked
                      </small>
                    ) : (
                      <small
                        className={
                          line.quantity <= 0 ||
                          line.quantity > Number(line.sellable_quantity)
                            ? "cart-availability-error"
                            : "cart-availability-note"
                        }
                      >
                        Available to sell:{" "}
                        {Number(line.sellable_quantity).toLocaleString()}{" "}
                        {line.unit}
                      </small>
                    )}
                  </div>
                  <label>
                    Qty
                    <input
                      aria-label={`Quantity of ${line.name}`}
                      min="0.001"
                      aria-invalid={
                        line.quantity <= 0 ||
                        (line.source === "catalog" &&
                          line.quantity > Number(line.sellable_quantity))
                      }
                      onChange={(event) =>
                        changeQuantity(line.key, event.target.value)
                      }
                      step="0.001"
                      type="number"
                      value={line.quantity || ""}
                    />
                  </label>
                  <strong>
                    {formatAmount(Number(line.selling_price) * line.quantity)}
                  </strong>
                  <button
                    aria-label={`Remove ${line.name}`}
                    className="remove-line"
                    onClick={() => removeProduct(line.key)}
                    type="button"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}

          <label className="portal-form-label">
            Payment method
            <select
              onChange={(event) => setPaymentMethod(event.target.value)}
              value={paymentMethod}
            >
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="mobile_money">Mobile money</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="portal-form-label">
            Notes (optional)
            <textarea
              maxLength={500}
              onChange={(event) => setNotes(event.target.value)}
              rows={2}
              value={notes}
            />
          </label>

          <div className="checkout-total">
            <span>Total</span>
            <strong>{formatAmount(total)}</strong>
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
            disabled={submitting || cart.length === 0}
            type="submit"
          >
            {submitting ? "Recording sale..." : "Complete sale"}
          </button>
        </form>
      </div>
    </PortalShell>
  );
}
