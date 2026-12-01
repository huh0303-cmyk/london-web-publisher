// 이미지 생성. 제공자는 설정에서 고릅니다: OpenAI(ChatGPT) 또는 Google Gemini.
// Claude 는 이미지를 만들지 못하므로 둘 중 하나의 키가 따로 필요합니다.

async function openaiImage(settings, prompt) {
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.openaiKey}`,
    },
    body: JSON.stringify({
      model: settings.openaiImageModel || "gpt-image-1",
      prompt,
      size: settings.imageSize || "1536x1024",
      n: 1,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`OpenAI 이미지 ${res.status}: ${data?.error?.message || "생성 실패"}`);
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) throw new Error("OpenAI 이미지 데이터가 비어 있습니다.");
  return b64ToBlob(b64);
}

async function geminiImage(settings, prompt) {
  const model = settings.geminiImageModel || "gemini-2.5-flash-image";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": settings.geminiKey,
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ["IMAGE"] },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Gemini 이미지 ${res.status}: ${data?.error?.message || "생성 실패"}`);
  const part = (data.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
  if (!part) throw new Error("Gemini 이미지 데이터가 비어 있습니다. 모델 이름이나 키 권한을 확인하세요.");
  return b64ToBlob(part.inlineData.data, part.inlineData.mimeType || "image/png");
}

function b64ToBlob(b64, type = "image/png") {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type });
}

export async function generateImage(settings, prompt) {
  if (settings.imageProvider === "gemini") return geminiImage(settings, prompt);
  return openaiImage(settings, prompt);
}
