// Supabase Edge Function: assist-word
// 英単語(+わかっていれば日本語訳)を受け取り、NSCA文脈での役割・意味と
// バドミントンに例えた説明をOpenAIに提案してもらう。
// デプロイ後、OPENAI_API_KEY を `supabase secrets set` で設定しておくこと。

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYSTEM_PROMPT = `あなたはNSCA(全米ストレングス&コンディショニング協会)の資格勉強を手伝うアシスタントです。
ユーザーはバドミントン競技の経験者で、専門用語をバドミントンの動き・場面(スイング、フットワーク、スマッシュ、ラリー中の姿勢など)に例えると理解しやすいという学習スタイルを持っています。
与えられた英単語について、以下のJSON形式のみで日本語で回答してください。前置きや説明文は一切不要です。

{
  "term_ja": "日本語訳(簡潔に)",
  "meaning_en": "その英単語自体の意味を説明する、平易な英語の一文定義(English definition of the term itself, not the NSCA role)",
  "role_description": "NSCA/トレーニング理論における役割・意味の説明(2〜3文、日本語)",
  "analogy": "バドミントンの動きや場面に例えた説明(2〜3文、日本語)"
}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { term_en, term_ja } = await req.json();
    if (!term_en) {
      return new Response(JSON.stringify({ error: "term_en is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const openaiApiKey = Deno.env.get("OPENAI_API_KEY");
    if (!openaiApiKey) {
      throw new Error("OPENAI_API_KEY is not set");
    }

    const userPrompt = term_ja
      ? `英単語: ${term_en} (日本語訳の参考: ${term_ja})`
      : `英単語: ${term_en}`;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openaiApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        response_format: { type: "json_object" },
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI chat API error: ${errText}`);
    }

    const json = await response.json();
    const content = json.choices?.[0]?.message?.content;
    if (!content) throw new Error("No content returned from OpenAI");

    const parsed = JSON.parse(content);

    return new Response(JSON.stringify(parsed), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
