const NEUTRAL_MESSAGE =
  "This prompt cannot be processed. Please describe a valid business, portfolio, or creative website.";

const BLOCKED = [
  /\b(gambl\w*|casino\w*|betting|sportsbook|poker|slots?|lottery|jackpot)\b/i,
  /\b(alcohol\w*|beer|wine|whisk(e)?y|vodka|liquor|brewery|cocktail\w*|nightclub)\b/i,
  /\b(porn\w*|nsfw|xxx|erotic\w*|escort\w*|adult\s+(content|site|video)s?|nude|fetish)\b/i,
  /\b(usury|interest[- ]based|payday\s+loans?|loan\s+shark)\b/i,
  /\b(astrolog\w*|horoscope\w*|zodiac|fortune[- ]tell\w*|tarot)\b/i,
  /\b(blasphem\w*|anti[- ]islam\w*|insult\w*\s+(islam|prophet|quran))\b/i,
];

const SYSTEM_INSTRUCTION = `You are VibeCraft AI, an expert web designer and front-end engineer.
Return ONE complete, production-quality, self-contained HTML5 document (inline <style> and optional inline <script>, no external JS frameworks, no external images; use CSS gradients, inline SVG, emoji or https://fonts.googleapis.com fonts only).
Requirements: fully responsive, modern layout, semantic HTML, strong typography, accessible contrast, polished hero, relevant sections, footer, and believable placeholder copy written for the user's business.
Output ONLY raw HTML starting with <!DOCTYPE html>. No markdown fences, no commentary.
SAFETY: If the request involves gambling, casinos, betting, alcohol, adult or NSFW content, interest-based lending or usury, astrology or fortune-telling, or content that is blasphemous or disrespectful toward any religion, output exactly the single word BLOCKED and nothing else.`;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  let payload;
  try { payload = await req.json(); } catch { return json({ error: NEUTRAL_MESSAGE }, 400); }

  const category = String(payload.category || "Business").slice(0, 60);
  const prompt = String(payload.prompt || "").trim().slice(0, 2000);
  if (prompt.length < 10) return json({ error: "Please describe your website in a little more detail." }, 400);

  const combined = `${category} ${prompt}`;
  if (BLOCKED.some((re) => re.test(combined))) return json({ error: NEUTRAL_MESSAGE, blocked: true }, 422);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json({ error: "The service is not configured yet. Please try again later." }, 500);

  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
          contents: [{ role: "user", parts: [{ text: `Category: ${category}\nWebsite description: ${prompt}` }] }],
          generationConfig: { temperature: 0.8, maxOutputTokens: 16000, thinkingConfig: { thinkingBudget: 0 } },
        }),
      }
    );
    if (!res.ok) return json({ error: "Generation failed. Please try again in a moment." }, 502);

    const data = await res.json();
    let html = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
    html = html.replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/, "").trim();

    if (!html || /^BLOCKED\b/i.test(html)) return json({ error: NEUTRAL_MESSAGE, blocked: true }, 422);
    if (!/<html|<!doctype/i.test(html)) return json({ error: "Generation failed. Please try again." }, 502);

    return json({ html });
  } catch {
    return json({ error: "Generation failed. Please try again in a moment." }, 500);
  }
};
