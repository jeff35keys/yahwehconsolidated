import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { generateAssistantText } from "@/lib/ai/generateText";
import { PRODUCT_CATEGORIES } from "@/lib/productCategories";
import { requireAdmin } from "@/lib/supabase/requireAdmin";

function extractJson(text: string) {
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) {
    throw new Error("The AI did not return a valid category suggestion.");
  }
  return JSON.parse(text.slice(firstBrace, lastBrace + 1)) as {
    category?: unknown;
    confidence?: unknown;
    reason?: unknown;
  };
}

export async function POST(request: Request) {
  const access = await requireAdmin(request);
  if (access.response) {
    return access.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Provide a product name to categorize." },
      { status: 400 },
    );
  }

  const productName =
    typeof body === "object" && body !== null && "productName" in body
      ? body.productName
      : null;
  if (
    typeof productName !== "string" ||
    productName.trim().length < 2 ||
    productName.trim().length > 120
  ) {
    return NextResponse.json(
      { error: "Product names must contain between 2 and 120 characters." },
      { status: 400 },
    );
  }

  const client = createClient(access.url, access.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: categories, error: categoriesError } = await client
    .from("categories")
    .select("id, name")
    .in("name", [...PRODUCT_CATEGORIES])
    .order("name");

  if (categoriesError) {
    return NextResponse.json(
      { error: "Could not load product categories." },
      { status: 502 },
    );
  }
  if (categories.length !== PRODUCT_CATEGORIES.length) {
    return NextResponse.json(
      { error: "The product categories are incomplete. Run the latest Supabase schema." },
      { status: 409 },
    );
  }

  try {
    const prompt = [
      "Choose the best single category for this supermarket product.",
      "Return only a JSON object with category, confidence (0 to 1), and a short reason.",
      `Product name: ${JSON.stringify(productName.trim())}`,
      `Allowed categories: ${JSON.stringify(categories.map((item) => item.name))}`,
    ].join("\n");
    const generated = await generateAssistantText(prompt);
    const suggestion = extractJson(generated.text);

    const suggestedCategory = suggestion.category;
    if (typeof suggestedCategory !== "string") {
      throw new Error("The AI did not return a category.");
    }

    const category = categories.find(
      (item) =>
        item.name.toLowerCase() === suggestedCategory.toLowerCase(),
    );
    if (!category) {
      throw new Error("The AI suggested a category that is not in the allowed list.");
    }

    return NextResponse.json({
      categoryId: category.id,
      categoryName: category.name,
      confidence:
        typeof suggestion.confidence === "number"
          ? Math.max(0, Math.min(1, suggestion.confidence))
          : null,
      reason:
        typeof suggestion.reason === "string" ? suggestion.reason : null,
      provider: generated.provider,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not categorize this product.",
      },
      { status: 503 },
    );
  }
}
