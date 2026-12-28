type ProviderResult = {
  provider: "Gemini" | "Groq";
  text: string;
};

async function providerError(
  response: Response,
  provider: string,
  model: string,
) {
  const body = await response.text();
  let detail = body;

  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: unknown } | string;
      message?: unknown;
    };
    const providerMessage =
      typeof parsed.error === "object" && parsed.error !== null
        ? parsed.error.message
        : typeof parsed.error === "string"
          ? parsed.error
          : parsed.message;
    if (typeof providerMessage === "string") {
      detail = providerMessage;
    }
  } catch {
    // Keep non-JSON provider errors as diagnostic detail.
  }

  const safeDetail = detail.replace(/\s+/g, " ").trim().slice(0, 240);
  return `${provider} model "${model}" returned HTTP ${response.status}${safeDetail ? `: ${safeDetail}` : "."}`;
}

async function generateWithGemini(prompt: string, apiKey: string) {
  const model = (process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite").replace(
    /^models\//,
    "",
  );
  const url = new URL(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
  );
  url.searchParams.set("key", apiKey);

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text: "You are a concise supermarket inventory assistant. Use only the supplied facts. Never invent prices, counts, or product details.",
          },
        ],
      },
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!response.ok) {
    throw new Error(await providerError(response, "Gemini", model));
  }

  const result = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = result.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("")
    .trim();

  if (!text) {
    throw new Error("Gemini returned no text.");
  }

  return text;
}

async function generateWithGroq(prompt: string, apiKey: string) {
  const model =
    process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-20b";
  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content:
              "You are a concise supermarket inventory assistant. Use only the supplied facts. Never invent prices, counts, or product details.",
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    },
  );

  if (!response.ok) {
    throw new Error(await providerError(response, "Groq", model));
  }

  const result = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const text = result.choices?.[0]?.message?.content?.trim();

  if (!text) {
    throw new Error("Groq returned no text.");
  }

  return text;
}

export async function generateAssistantText(
  prompt: string,
): Promise<ProviderResult> {
  const geminiKey = process.env.GEMINI_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;
  const failures: string[] = [];

  if (!geminiKey && !groqKey) {
    throw new Error(
      "AI is not configured. Add GEMINI_API_KEY or GROQ_API_KEY to the server environment.",
    );
  }

  if (geminiKey) {
    try {
      return {
        provider: "Gemini",
        text: await generateWithGemini(prompt, geminiKey),
      };
    } catch (error) {
      failures.push(
        error instanceof Error ? error.message : "Gemini request failed.",
      );
    }
  }

  if (groqKey) {
    try {
      return {
        provider: "Groq",
        text: await generateWithGroq(prompt, groqKey),
      };
    } catch (error) {
      failures.push(
        error instanceof Error ? error.message : "Groq request failed.",
      );
    }
  }

  throw new Error(`AI providers did not respond: ${failures.join(" ")}`);
}
