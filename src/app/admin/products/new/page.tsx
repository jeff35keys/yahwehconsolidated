"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ToastProvider";
import { PortalShell } from "@/components/PortalShell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { announceInventoryUpdated } from "@/lib/useInventoryRefresh";

type Category = {
  id: string;
  name: string;
};

type CategorySuggestion = {
  name: string;
  reason: string | null;
  provider: string;
  confidence: number | null;
};

type Notice = {
  kind: "success" | "error";
  text: string;
};

async function getAccessToken() {
  const supabase = createSupabaseBrowserClient();
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw error;
  }
  if (!session) {
    throw new Error("Sign in as an administrator to add products.");
  }

  return session.access_token;
}

export default function NewProductPage() {
  const showToast = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [productName, setProductName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [suggestion, setSuggestion] = useState<CategorySuggestion | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const manualCategorySelection = useRef(false);

  useEffect(() => {
    let active = true;

    async function loadCategories() {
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
          throw new Error("Sign in as an administrator to add products.");
        }

        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) {
          throw userError;
        }
        if (!user) {
          throw new Error("Sign in as an administrator to add products.");
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .single();

        if (profileError) {
          throw profileError;
        }
        if (profile.role !== "admin") {
          throw new Error("Only administrators can add products.");
        }

        const { data, error } = await supabase
          .from("categories")
          .select("id, name")
          .order("name");

        if (error) {
          throw error;
        }
        if (active) {
          setCategories(data ?? []);
        }
      } catch (error) {
        if (active) {
          setCategoriesError(
            error instanceof Error
              ? error.message
              : "Could not load product categories.",
          );
        }
      }
    }

    void loadCategories();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const name = productName.trim();
    if (name.length < 3) {
      setSuggesting(false);
      setSuggestion(null);
      setSuggestionError(null);
      return;
    }

    let active = true;
    const controller = new AbortController();
    manualCategorySelection.current = false;
    setSuggesting(true);
    setSuggestion(null);
    setSuggestionError(null);

    const timer = window.setTimeout(async () => {
      try {
        const token = await getAccessToken();
        const response = await fetch("/api/assistant/categorize", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ productName: name }),
          signal: controller.signal,
        });
        const result = (await response.json()) as {
          error?: string;
          categoryId?: string;
          categoryName?: string;
          confidence?: number | null;
          reason?: string | null;
          provider?: string;
        };

        if (!response.ok) {
          throw new Error(result.error ?? "Could not suggest a category.");
        }
        if (!result.categoryId || !result.categoryName || !result.provider) {
          throw new Error("The category suggestion was incomplete.");
        }

        if (active) {
          if (!manualCategorySelection.current) {
            setCategoryId(result.categoryId);
          }
          setSuggestion({
            name: result.categoryName,
            reason: result.reason ?? null,
            provider: result.provider,
            confidence: result.confidence ?? null,
          });
        }
      } catch (error) {
        if (active) {
          setSuggestionError(
            error instanceof Error
              ? error.message
              : "Could not suggest a category.",
          );
        }
      } finally {
        if (active) {
          setSuggesting(false);
        }
      }
    }, 500);

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [productName]);

  async function addProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    setSaving(true);

    const form = event.currentTarget;
    const values = new FormData(form);
    const name = String(values.get("name") ?? "").trim();
    const sku = String(values.get("sku") ?? "").trim();
    const barcode = String(values.get("barcode") ?? "").trim();
    const unit = String(values.get("unit") ?? "each").trim();
    const category = String(values.get("categoryId") ?? "");
    const costPrice = Number(values.get("costPrice"));
    const sellingPrice = Number(values.get("sellingPrice"));
    const reorderLevel = Number(values.get("reorderLevel") || 0);
    const initialQuantity = Number(values.get("initialQuantity") || 0);
    const expiresOn = String(values.get("expiresOn") ?? "") || null;
    const image = values.get("image");

    if (name.length < 2 || name.length > 120 || !unit) {
      setNotice({
        kind: "error",
        text: "Enter a product name (2 to 120 characters) and a unit.",
      });
      setSaving(false);
      return;
    }
    if (!category) {
      setNotice({ kind: "error", text: "Choose a product category." });
      setSaving(false);
      return;
    }
    if (
      !Number.isFinite(costPrice) ||
      !Number.isFinite(sellingPrice) ||
      !Number.isFinite(reorderLevel) ||
      !Number.isFinite(initialQuantity) ||
      costPrice < 0 ||
      sellingPrice < 0 ||
      reorderLevel < 0 ||
      initialQuantity < 0
    ) {
      setNotice({ kind: "error", text: "Enter valid prices and quantities." });
      setSaving(false);
      return;
    }
    if (
      image instanceof File &&
      image.size > 5 * 1024 * 1024
    ) {
      setNotice({
        kind: "error",
        text: "Product images must be 5 MB or smaller.",
      });
      setSaving(false);
      return;
    }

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
        throw new Error("Sign in as an administrator to add products.");
      }

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }
      if (!user) {
        throw new Error("Sign in as an administrator to add products.");
      }

      const { data: product, error: productError } = await supabase
        .from("products")
        .insert({
          name,
          category_id: category,
          sku: sku || null,
          barcode: barcode || null,
          unit,
          cost_price: costPrice,
          selling_price: sellingPrice,
          reorder_level: reorderLevel,
          created_by: user.id,
        })
        .select("id")
        .single();

      if (productError) {
        throw productError;
      }

      const warnings: string[] = [];
      if (initialQuantity > 0) {
        const { error: stockError } = await supabase.rpc(
          "record_stock_receipt",
          {
            p_product_id: product.id,
            p_quantity: initialQuantity,
            p_unit_cost: costPrice,
            p_expires_on: expiresOn,
            p_notes: "Initial stock entered with product.",
          },
        );
        if (stockError) {
          warnings.push(`Product saved, but initial stock was not recorded: ${stockError.message}`);
        }
      }

      if (image instanceof File && image.size > 0) {
        const extension = image.name.split(".").pop()?.toLowerCase();
        const allowedTypes: Record<string, string> = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp",
        };

        if (!allowedTypes[image.type] || !extension) {
          warnings.push(
            "Product saved without the image: use a JPG, PNG, or WebP image.",
          );
        } else {
          const imagePath = `${product.id}/${crypto.randomUUID()}.${allowedTypes[image.type]}`;
          const { error: uploadError } = await supabase.storage
            .from("product-images")
            .upload(imagePath, image, { contentType: image.type });

          if (uploadError) {
            warnings.push(
              `Product saved without the image: ${uploadError.message}`,
            );
          } else {
            const { error: imagePathError } = await supabase
              .from("products")
              .update({ image_path: imagePath })
              .eq("id", product.id);

            if (imagePathError) {
              const { error: cleanupError } = await supabase.storage
                .from("product-images")
                .remove([imagePath]);
              warnings.push(
                cleanupError
                  ? `Product saved, but the image path could not be saved or cleaned up: ${imagePathError.message} ${cleanupError.message}`
                  : `Product saved without the image: ${imagePathError.message}`,
              );
            }
          }
        }
      }

      announceInventoryUpdated();
      form.reset();
      setProductName("");
      setCategoryId("");
      setSuggestion(null);
      showToast(
        warnings.length
          ? "Product added. Check the form message for any additional warnings."
          : "Product added successfully.",
      );
      setNotice(
        warnings.length
          ? { kind: "error", text: warnings.join(" ") }
          : {
              kind: "success",
              text: "Product saved to the database and active catalog. Receive stock before recording a sale.",
            },
      );
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error ? error.message : "Could not add the product.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalShell
      title="Add product"
      description="AI suggests a category as you type. You can change it before saving."
      requiredRole="admin"
    >
      {categoriesError && (
        <p aria-live="polite" className="notice notice-error" role="alert">
          {categoriesError}
        </p>
      )}
      {!categoriesError && categories.length === 0 && (
        <p className="audit-message">
          No categories are available. Run the updated Supabase schema first.
        </p>
      )}

      <section className="auth-card product-card">
          <form className="product-form" onSubmit={addProduct}>
            <label>
              Product name
              <input
                autoComplete="off"
                maxLength={120}
                minLength={2}
                onChange={(event) => {
                  setProductName(event.target.value);
                  setCategoryId("");
                  manualCategorySelection.current = false;
                }}
                name="name"
                required
                value={productName}
              />
              {suggesting && (
                <span className="field-note">Suggesting a category...</span>
              )}
              {suggestion && (
                <span className="field-note">
                  {suggestion.provider} suggests {suggestion.name}
                  {suggestion.confidence !== null
                    ? ` (${Math.round(suggestion.confidence * 100)}% confidence)`
                    : ""}
                  {suggestion.reason ? ` — ${suggestion.reason}` : ""}
                </span>
              )}
              {suggestionError && (
                <span className="field-error">
                  {suggestionError} You can still choose a category manually.
                </span>
              )}
            </label>

            <label>
              Category
              <select
                name="categoryId"
                onChange={(event) => {
                  manualCategorySelection.current = true;
                  setCategoryId(event.target.value);
                }}
                required
                value={categoryId}
              >
                <option value="">Choose category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="product-form-grid">
              <label>
                SKU (optional)
                <input autoComplete="off" name="sku" />
              </label>
              <label>
                Barcode (optional)
                <input autoComplete="off" name="barcode" />
              </label>
              <label>
                Unit
                <select defaultValue="each" name="unit" required>
                  <option value="each">Each</option>
                  <option value="full pack">Full pack</option>
                </select>
              </label>
              <label>
                Cost price
                <input
                  min="0"
                  name="costPrice"
                  required
                  step="0.01"
                  type="number"
                />
              </label>
              <label>
                Selling price
                <input
                  min="0"
                  name="sellingPrice"
                  required
                  step="0.01"
                  type="number"
                />
              </label>
              <label>
                Low-stock alert threshold
                <input
                  defaultValue="0"
                  min="0"
                  name="reorderLevel"
                  step="0.001"
                  type="number"
                />
                <span className="field-note">
                  Shows a low-stock alert when sellable stock reaches this
                  amount. It does not add stock; 0 keeps the zero-stock alert
                  only.
                </span>
              </label>
              <label>
                Initial stock quantity (optional)
                <input
                  min="0.001"
                  name="initialQuantity"
                  placeholder="Enter units currently on hand"
                  step="0.001"
                  type="number"
                />
                <span className="field-note">
                  Enter the quantity you already have. Leaving this blank
                  creates the catalog item with 0 stock; you can add stock
                  later from Receive stock.
                </span>
              </label>
              <label>
                Expiry date (optional)
                <input name="expiresOn" type="date" />
              </label>
            </div>

            <label>
              Product image (optional, JPG/PNG/WebP up to 5 MB)
              <input
                accept="image/jpeg,image/png,image/webp"
                name="image"
                type="file"
              />
            </label>

            {notice && (
              <p
                aria-live="polite"
                className={`notice notice-${notice.kind}`}
                role={notice.kind === "error" ? "alert" : "status"}
              >
                {notice.text}
                {notice.kind === "success" && (
                  <>
                    {" "}
                    <Link href="/products">View product catalog</Link>
                    {" · "}
                    <Link href="/admin/stock">Receive stock</Link>
                  </>
                )}
              </p>
            )}

            <button
              className="submit-button"
              disabled={
                saving ||
                categories.length === 0 ||
                Boolean(categoriesError)
              }
              type="submit"
            >
              {saving ? "Saving product..." : "Save product"}
            </button>
          </form>
      </section>
    </PortalShell>
  );
}
