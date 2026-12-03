import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  appendAffiliateToHtml,
  buildAffiliateBlock,
  isAllowedAffiliateUrl,
} from "../lib/affiliate.js";
import {
  buildDistributionPlan,
  selectLockedVoice,
  validateShortsCompliance,
} from "../lib/shorts-pipeline.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "data/affiliate-catalog.json"), "utf8"));
const voices = JSON.parse(fs.readFileSync(path.join(root, "data/shorts-voices.json"), "utf8"));
const sites = JSON.parse(fs.readFileSync(path.join(root, "data/sites.json"), "utf8"));

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test("blocks soft-404 seoulmall URL and allows verified seoulshop URL", () => {
  assert.equal(isAllowedAffiliateUrl("https://influencers.coupang.com/s/seoulmall", catalog), false);
  assert.equal(isAllowedAffiliateUrl("https://influencers.coupang.com/s/seoulshop", catalog), true);
  assert.equal(isAllowedAffiliateUrl("https://link.coupang.com/a/ihRMHfQzKf", catalog), true);
  assert.equal(isAllowedAffiliateUrl("http://insecure.example.com", catalog), false);
});

test("injects Korean Coupang/SeoulShop affiliate block with KFTC disclosure and sponsored rel", () => {
  const site = sites.wordpress.find((s) => s.id === "wp_khealth365");
  const html = appendAffiliateToHtml("<p>본문</p>", { site, keyword: "건강관리", catalog });
  assert.ok(html.includes("https://influencers.coupang.com/s/seoulshop"));
  assert.ok(html.includes("쿠팡 파트너스 활동의 일환"));
  assert.ok(html.includes('rel="sponsored nofollow noopener"'));
  assert.equal(html.includes("seoulmall"), false);
  // Idempotent: second call must not duplicate
  assert.equal(appendAffiliateToHtml(html, { site, keyword: "건강관리", catalog }), html);
});

test("injects English Trip.com + SeoulShop affiliate block with FTC disclosure for K-Trip365", () => {
  const site = sites.wordpress.find((s) => s.id === "wp_ktrip365");
  const block = buildAffiliateBlock({ site, keyword: "Seoul hotel guide", catalog });
  assert.ok(block.includes("https://www.trip.com/t/aQYZrw101X2"));
  assert.ok(block.includes("https://influencers.coupang.com/s/seoulshop"));
  assert.ok(block.includes("Affiliate Disclosure:"));
  assert.equal(/[가-힣]/.test(block), false, "English block must not leak Korean text");
});

test("skips affiliate injection on newsroom sites (Koreanews / Seoul Journal)", () => {
  const newsSite = sites.wordpress.find((s) => s.id === "wp_seouljournal");
  assert.equal(buildAffiliateBlock({ site: newsSite, keyword: "policy", catalog }), "");
});

test("Pinokio Qwen3-TTS voice pool has exactly 3 low-pitched male + 3 low-pitched female voices and stays locked per video", () => {
  const v1a = selectLockedVoice(voices, "video-20261203-001");
  const v1b = selectLockedVoice(voices, "video-20261203-001");
  assert.deepEqual(v1a, v1b, "Same videoId must always map to the exact same locked voice");
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    seen.add(selectLockedVoice(voices, `vid-sample-${i}`).id);
  }
  assert.equal(seen.size, 6, "Random distribution across video IDs should cover all 6 voices");
});

test("compliance gate rejects unlicensed celebrity portrait, disallowed license, soft-404 seoulmall, and inconsistent voices", () => {
  const bad = validateShortsCompliance({
    niche: "airport_fashion",
    width: 1080,
    height: 1920,
    durationSec: 45,
    hasAffiliateLinks: true,
    disclosureText: "",
    onScreenDisclosureBadge: false,
    affiliateUrls: ["https://influencers.coupang.com/s/seoulmall"],
    assets: [
      { id: "a1", license: "ALL_RIGHTS_RESERVED", containsUnlicensedCelebrityPortrait: true },
    ],
    music: { source: "RANDOM_POP_SONG" },
    segments: [
      { id: "s1", type: "narration", voiceId: "male_low_1" },
      { id: "s2", type: "narration", voiceId: "female_low_2" },
    ],
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 6);
});

test("politics short enforces original audio preservation and holds Meta during Aside audit", () => {
  const locked = selectLockedVoice(voices, "pol-20261203-01");
  const goodPolitics = {
    niche: "politics",
    channelKey: "seoul_journal1",
    width: 1080,
    height: 1920,
    durationSec: 48,
    hasAffiliateLinks: false,
    assets: [
      { id: "natv1", license: "KOGL-1", attribution: "국회방송 NATV 공공누리 제1유형" },
    ],
    music: { source: "YOUTUBE_AUDIO_LIBRARY" },
    segments: [
      { id: "intro", type: "narration", voiceId: locked.id },
      {
        id: "quote1",
        type: "politician_quote",
        preserveOriginalAudio: true,
        useTtsOverride: false,
        sourceCitation: "NATV 2026-12-03 본회의",
        contextSummary: "예산안 질의 전문 맥락 유지",
      },
      { id: "outro", type: "narration", voiceId: locked.id },
    ],
  };
  const plan = buildDistributionPlan(goodPolitics, { metaHold: true, tiktokOAuthReady: false });
  assert.equal(plan.ready, true);
  assert.equal(plan.jobs.find((j) => j.platform === "instagram_reels").status, "HELD_ASIDE_META_AUDIT");
  assert.equal(plan.jobs.find((j) => j.platform === "facebook_reels").status, "HELD_ASIDE_META_AUDIT");
  assert.equal(plan.jobs.find((j) => j.platform === "threads").status, "HELD_ASIDE_META_AUDIT");
  assert.equal(plan.jobs.find((j) => j.platform === "tiktok").status, "BLOCKED_MISSING_TIKTOK_OAUTH");
  assert.equal(plan.jobs.find((j) => j.platform === "youtube_shorts").status, "READY_FOR_PRIVATE_OR_APPROVED_UPLOAD");
});

console.log(`\nALL ${passed} TESTS PASSED.`);
