// 9:16 Shorts production, Pinokio Qwen3-TTS voice locking, rights/compliance gate,
// and multi-platform (YouTube/TikTok/FB/IG/Threads) isolated distribution planner.

const ALLOWED_LICENSES = new Set([
  "CC0",
  "CC-BY-4.0",
  "CC-BY-3.0",
  "KOGL-1",
  "EXPLICIT_WRITTEN_PERMISSION",
  "OWNED_ORIGINAL",
]);

const ALLOWED_MUSIC_SOURCES = new Set([
  "YOUTUBE_AUDIO_LIBRARY",
  "TIKTOK_COMMERCIAL_MUSIC_LIBRARY",
  "META_SOUND_COLLECTION",
  "CC0_AUDIO",
  "CC_BY_4_0_AUDIO",
]);

function hashVideoId(videoId) {
  let h = 2166136261;
  const s = String(videoId || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Selects one low-pitched voice (from 3 male + 3 female pool) deterministically for a videoId
 * and returns a locked voice profile so every narration segment in the video uses the exact same voice.
 */
export function selectLockedVoice(voiceConfig, videoId) {
  const voices = voiceConfig?.voices || [];
  const males = voices.filter((v) => v.gender === "male");
  const females = voices.filter((v) => v.gender === "female");
  if (males.length !== 3 || females.length !== 3) {
    throw new Error(`Voice pool must contain exactly 3 male and 3 female low-pitched voices (got M=${males.length}, F=${females.length}).`);
  }
  const idx = hashVideoId(videoId) % voices.length;
  const chosen = voices[idx];
  return Object.freeze({
    videoId,
    engine: voiceConfig.engine || "pinokio-qwen3-tts",
    modelType: voiceConfig.model_type || "CustomVoice",
    modelSize: voiceConfig.model_size || "1.7B",
    ...chosen,
  });
}

/**
 * Validates commercial editing rights, portrait/publicity safety, BGM licensing,
 * affiliate disclosure, and political original-audio & context preservation.
 */
export function validateShortsCompliance(spec) {
  const errors = [];

  if (!spec || typeof spec !== "object") {
    return { ok: false, errors: ["Missing shorts specification object."] };
  }

  // 1. Aspect ratio & duration (9:16, 1080x1920, <= 58s)
  if (spec.width !== 1080 || spec.height !== 1920) {
    errors.push(`Invalid resolution ${spec.width}x${spec.height}; must be 1080x1920 (9:16).`);
  }
  if (spec.durationSec < 15 || spec.durationSec > 58) {
    errors.push(`Duration ${spec.durationSec}s out of safe 9:16 Shorts bounds (15-58s).`);
  }

  // 2. Visual & media assets license check
  for (const asset of spec.assets || []) {
    if (!ALLOWED_LICENSES.has(asset.license)) {
      errors.push(`Asset '${asset.id}' uses disallowed license '${asset.license}'. Only CC0/CC-BY/KOGL-1/explicit permission allowed.`);
    }
    if ((asset.license === "CC-BY-4.0" || asset.license === "CC-BY-3.0" || asset.license === "KOGL-1") && !asset.attribution) {
      errors.push(`Asset '${asset.id}' (${asset.license}) is missing mandatory attribution.`);
    }
    if (["airport_fashion", "travel_hotel"].includes(spec.niche) && asset.containsUnlicensedCelebrityPortrait) {
      errors.push(`Asset '${asset.id}' violates portrait/publicity rights (unlicensed celebrity face in commercial shopping short).`);
    }
  }

  // 3. Music license check
  if (spec.music && !ALLOWED_MUSIC_SOURCES.has(spec.music.source)) {
    errors.push(`Music source '${spec.music.source}' is not cleared for commercial multi-platform use.`);
  }

  // 4. Affiliate disclosure check for shopping niches
  if (spec.hasAffiliateLinks) {
    if (!spec.disclosureText || !spec.onScreenDisclosureBadge) {
      errors.push("Affiliate shorts require both caption disclosureText and onScreenDisclosureBadge.");
    }
    if ((spec.affiliateUrls || []).some((u) => String(u).includes("/s/seoulmall"))) {
      errors.push("Blocked soft-404 URL '/s/seoulmall' detected; use verified '/s/seoulshop'.");
    }
  }

  // 5. Political original audio & context integrity
  if (spec.niche === "politics") {
    for (const seg of spec.segments || []) {
      if (seg.type === "politician_quote") {
        if (!seg.preserveOriginalAudio) {
          errors.push(`Political quote segment '${seg.id}' must preserve original audio.`);
        }
        if (seg.useTtsOverride) {
          errors.push(`Political quote segment '${seg.id}' must not overwrite or clone politician speech with TTS.`);
        }
        if (!seg.sourceCitation || !seg.contextSummary) {
          errors.push(`Political quote segment '${seg.id}' requires sourceCitation and contextSummary.`);
        }
      }
    }
  }

  // 6. Voice consistency within video
  const narrationVoices = new Set(
    (spec.segments || [])
      .filter((s) => s.type === "narration")
      .map((s) => s.voiceId)
      .filter(Boolean)
  );
  if (narrationVoices.size > 1) {
    errors.push(`Inconsistent narration voices within single video: ${[...narrationVoices].join(", ")}.`);
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Builds isolated per-platform distribution jobs (YouTube, TikTok, Facebook, Instagram, Threads).
 * Respects Meta hold while Aside audits Meta accounts so no Meta mutation occurs.
 */
export function buildDistributionPlan(spec, { metaHold = true, tiktokOAuthReady = false } = {}) {
  const compliance = validateShortsCompliance(spec);
  if (!compliance.ok) {
    return { ready: false, compliance, jobs: [] };
  }

  const jobs = [
    {
      platform: "youtube_shorts",
      isolatedQueue: `yt:${spec.channelKey}`,
      status: "READY_FOR_PRIVATE_OR_APPROVED_UPLOAD",
      linkPlacement: "description_and_pinned_comment",
      disclosure: spec.disclosureText || "",
    },
    {
      platform: "tiktok",
      isolatedQueue: `tt:${spec.channelKey}`,
      status: tiktokOAuthReady ? "READY_FOR_DRAFT_UPLOAD" : "BLOCKED_MISSING_TIKTOK_OAUTH",
      linkPlacement: "profile_bio_link",
      commercialMusicRequired: true,
    },
    {
      platform: "instagram_reels",
      isolatedQueue: `ig:${spec.channelKey}`,
      status: metaHold ? "HELD_ASIDE_META_AUDIT" : "READY_AFTER_OAUTH_RECONNECT",
      linkPlacement: "bio_or_story_sticker_only",
    },
    {
      platform: "facebook_reels",
      isolatedQueue: `fb:${spec.channelKey}`,
      status: metaHold ? "HELD_ASIDE_META_AUDIT" : "READY_AFTER_OAUTH_RECONNECT",
      linkPlacement: "first_comment_or_caption",
    },
    {
      platform: "threads",
      isolatedQueue: `th:${spec.channelKey}`,
      status: metaHold ? "HELD_ASIDE_META_AUDIT" : "READY_AFTER_OAUTH_RECONNECT",
      linkPlacement: "post_body_link_card",
    },
  ];

  return { ready: true, compliance, jobs };
}
