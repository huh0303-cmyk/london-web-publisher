// Claude API 로 블로그 글 생성 (빌드 도구 없는 확장이라 Messages API 를 fetch 로 직접 호출)
import { PRESETS, COMMON_RULES } from "./presets.js";

const POST_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    slug: { type: "string" },
    excerpt: { type: "string" },
    tags: { type: "array", items: { type: "string" } },
    content_html: { type: "string" },
    image_prompts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          alt: { type: "string" },
        },
        required: ["prompt", "alt"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "slug", "excerpt", "tags", "content_html", "image_prompts"],
  additionalProperties: false,
};

function buildPrompt({ keyword, category, imageCount, preset, tone, length, extra, lang = "ko" }) {
  const markers = Array.from({ length: imageCount }, (_, i) => `[[IMAGE_${i + 1}]]`).join(", ");
  const p = PRESETS[preset] || PRESETS.general;
  const now = new Date();
  const today = lang === "en"
    ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
    : `${now.getFullYear()}년 ${now.getMonth() + 1}월`;
  const languageDirective = lang === "en"
    ? "Write the entire article (title, excerpt, tags, content_html, and alt text) strictly in natural English. Do NOT mix Korean characters into English content."
    : "다음 조건으로 워드프레스 블로그 글을 한국어로 작성하세요.";
  return `${languageDirective}

- 대상 언어: ${lang}
- 주제 키워드: ${keyword}
- 카테고리: ${category || "지정 없음"}
- 어조: ${tone}
- 분량: 본문 약 ${length}자
${extra ? `- 추가 지시: ${extra}\n` : ""}
작성 규칙:
- 검색 의도에 맞게 실제로 도움이 되는 정보 위주로 쓰고, 확인되지 않은 수치나 사실은 지어내지 마세요.
- content_html 은 워드프레스 본문에 그대로 넣을 HTML 입니다. <h2>, <h3>, <p>, <ul>, <li>, <strong>, <table> 만 사용하고 <h1> 과 제목은 넣지 마세요.
- 키워드는 첫 문단과 소제목 일부에 자연스럽게 포함하세요.
${imageCount > 0
    ? `- 이미지 ${imageCount}장을 넣을 자리에 ${markers} 마커를 각각 한 번씩, 별도 줄에 넣으세요. [[IMAGE_1]] 은 대표 이미지로 첫 문단 바로 뒤에 둡니다.
- image_prompts 에는 정확히 ${imageCount}개를 순서대로 넣으세요. prompt 는 이미지 생성 AI 용 영어 설명(사진풍, 글자·로고 없음), alt 는 한국어 대체텍스트입니다.`
    : "- 이미지 마커는 넣지 말고 image_prompts 는 빈 배열로 두세요."}
- slug 는 영어 소문자와 하이픈만, tags 는 3~6개, excerpt 는 150자 이내 요약입니다.
${COMMON_RULES(today)}
${p.rules ? `\n글 형식 (${p.label}):\n${p.rules}` : ""}`;
}

export async function generatePost(settings, input) {
  const model = settings.claudeModel || "claude-opus-5-5";
  const body = {
    model,
    max_tokens: 16000,
    output_config: {
      effort: settings.claudeEffort || "medium",
      format: { type: "json_schema", schema: POST_SCHEMA },
    },
    system: "당신은 SEO에 능숙한 한국어 블로그 작가입니다. 독자가 끝까지 읽을 만큼 구체적이고 정확하게 씁니다.",
    messages: [{ role: "user", content: buildPrompt(input) }],
  };

  const headers = {
    "content-type": "application/json",
    "x-api-key": settings.claudeKey,
    "anthropic-version": "2023-06-01",
    "anthropic-dangerous-direct-browser-access": "true",
  };

  // 안전 분류기가 거절할 때 서버가 다른 모델로 자동 재시도 (Haiku 는 미지원)
  if (!model.startsWith("claude-haiku")) {
    body.fallbacks = "default";
    headers["anthropic-beta"] = "server-side-fallback-2026-07-01";
  }

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Claude ${res.status}: ${data?.error?.message || "요청 실패"}`);
  }
  if (data.stop_reason === "refusal") {
    throw new Error(`Claude가 이 주제의 글 작성을 거절했습니다 (${data.stop_details?.category || "사유 미상"}).`);
  }
  if (data.stop_reason === "max_tokens") {
    throw new Error("글이 너무 길어 중간에 잘렸습니다. 분량을 줄여 다시 시도하세요.");
  }
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  const post = JSON.parse(text);
  post.image_prompts = (post.image_prompts || []).slice(0, input.imageCount);
  return { post, usage: data.usage };
}
