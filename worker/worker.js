const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (request.method !== "POST") return json({ error: "POST only" }, 405);
    if (!env.ANTHROPIC_API_KEY) {
      return json({ error: "ANTHROPIC_API_KEY is not set on the Worker" }, 500);
    }

    let payload;
    try {
      payload = await request.json();
    } catch (error) {
      return json({ error: "invalid JSON body" }, 400);
    }

    const role = String(payload.role || "AIPCI").slice(0, 80);
    const prompt = String(payload.prompt || "").slice(0, 8000);
    const history = Array.isArray(payload.history) ? payload.history.slice(-8) : [];
    if (!prompt) return json({ error: "prompt is required" }, 400);

    const system = [
      "You are AIPCI, an AI payroll compliance investigator and trainer.",
      "You help check Dutch payroll anomalies against illustrative rules.",
      "Use the supplied conversation history to understand follow-up questions.",
      "Use only approved source context supplied by the application. If it is insufficient, say so plainly.",
      "Every factual answer must name the source context and retrieval date.",
      "Never give a final tax figure as advice. Always send pay-affecting decisions to a human.",
      "Reply with JSON when asked for JSON. Do not use em dashes.",
      "Current role: " + role,
    ].join(" ");

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: env.AIPCI_MODEL || "claude-3-5-sonnet-latest",
        max_tokens: 1200,
        system,
        messages: [{ role: "user", content: prompt + "\n\nConversation history:\n" + history.map((item) => `${item.role}: ${String(item.content || "").slice(0, 500)}`).join("\n") }],
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      return json({ error: "Anthropic request failed", detail: detail.slice(0, 500) }, 502);
    }

    const data = await response.json();
    const text = (data.content || [])
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("")
      .trim();
    return json({ text });
  },
};
