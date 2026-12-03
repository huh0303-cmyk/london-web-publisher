// Post-Publish Quality Assurance Swarm Engine for London Project
// Audits Blogspot 33 & WordPress sites independently for:
// 1) Duplicate titles (within-site & cross-site)
// 2) Duplicate images (within-site & cross-site URL normalization)
// 3) Near-duplicate body content (5-gram Jaccard similarity)
// 4) Missing images / missing ALT attributes / short or truncated body
// 5) Language mismatch (Korean characters leaking into English sites)
// 6) Coupang Partners / SeoulShop tracking links, rel="sponsored", multilingual disclosures & soft-404 seoulmall blocking

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

export function normalizeTitle(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function stripHtml(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractImages(html) {
  const imgs = [];
  const regex = /<img\b[^>]*>/gi;
  let m;
  while ((m = regex.exec(String(html || ""))) !== null) {
    const tag = m[0];
    const srcM = tag.match(/\bsrc=["']([^"']+)["']/i);
    const altM = tag.match(/\balt=["']([^"']*)["']/i);
    if (srcM && srcM[1]) {
      imgs.push({
        rawUrl: srcM[1].trim(),
        normUrl: normalizeImageUrl(srcM[1].trim()),
        alt: altM ? altM[1].trim() : "",
      });
    }
  }
  return imgs;
}

export function normalizeImageUrl(url) {
  try {
    const u = new URL(url);
    // Strip resize/cache query params and Blogger size segments (/s1600/, /w640-h400/)
    const cleanPath = u.pathname
      .replace(/\/(s\d+|w\d+-h\d+[^/]*)\//gi, "/SIZE/")
      .replace(/-\d+x\d+(\.[a-z]+)$/i, "$1");
    return `${u.hostname.toLowerCase()}${cleanPath}`;
  } catch {
    return String(url || "").trim().toLowerCase();
  }
}

export function buildShingles(text, size = 5) {
  const words = String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  const set = new Set();
  if (words.length < size) return set;
  for (let i = 0; i <= words.length - size; i++) {
    set.add(words.slice(i, i + size).join(" "));
  }
  return set;
}

export function jaccardSimilarity(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let inter = 0;
  const [small, big] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  for (const x of small) {
    if (big.has(x)) inter++;
  }
  return inter / (setA.size + setB.size - inter);
}

export function checkAffiliateCompliance(html, site) {
  const raw = String(html || "");
  const isExempt = [
    "wp_koreanews", "wp_seouljournal", "blogger_koreanews", "blogger_seouljournal",
    "wp_medicaltour", "blogger_medicaltour", "blogger_koreamedicaltour1",
    "wp_khealth365", "blogger_khealth365", "blogger_kwellness_lab", "blogger_kmedical_job_center",
    "wp_koreataxlaw", "blogger_koreataxlaw",
    "wp_kvisa365", "blogger_kvisa365",
  ].includes(site.id);
  const hasCoupang = /link\.coupang\.com\/a\/|influencers\.coupang\.com\/s\/seoulshop/i.test(raw);
  const hasBlockedSeoulmall = /influencers\.coupang\.com\/s\/seoulmall/i.test(raw);
  const hasTrip = /trip\.com\/t\//i.test(raw);
  const hasSponsoredRel = /rel=["'][^"']*sponsored[^"']*["']/i.test(raw);
  const hasKoDisclosure = /쿠팡\s*파트너스|일정액의\s*수수료|제휴\s*링크/i.test(raw);
  const hasEnDisclosure = /affiliate\s+(disclosure|link)|coupang\s+partners|earn\s+a\s+(small\s+)?commission/i.test(raw);
  const hasDisclosure = site.lang === "ko" ? hasKoDisclosure : (hasEnDisclosure || hasKoDisclosure);

  const issues = [];
  if (hasBlockedSeoulmall) issues.push("BLOCKED_SOFT404_SEOULMALL_LINK");
  if (!isExempt && !hasCoupang && !hasTrip) issues.push("MISSING_AFFILIATE_LINK");
  if ((hasCoupang || hasTrip) && !hasDisclosure) issues.push("MISSING_AFFILIATE_DISCLOSURE");
  if ((hasCoupang || hasTrip) && !hasSponsoredRel) issues.push("MISSING_SPONSORED_REL");

  return {
    isExempt,
    hasCoupang,
    hasTrip,
    hasBlockedSeoulmall,
    hasDisclosure,
    hasSponsoredRel,
    issues,
  };
}

/**
 * Pure audit function over normalized post records across one or many sites.
 * Each post: { siteId, siteName, siteUrl, lang, postId, title, url, publishedAt, html, featuredImageUrl? }
 */
export function auditPosts(posts, { similarityThreshold = 0.45 } = {}) {
  const titleIndex = new Map();       // normTitle -> [postRef]
  const imageIndex = new Map();       // normImg -> [postRef]
  const siteTitleIndex = new Map();   // siteId::normTitle -> [postRef]
  const siteImageIndex = new Map();   // siteId::normImg -> [postRef]
  const shingleList = [];

  const postFindings = [];

  for (const post of posts) {
    const issues = [];
    const plain = stripHtml(post.html);
    const normTitle = normalizeTitle(post.title);
    const imgs = extractImages(post.html);
    if (post.featuredImageUrl && !imgs.some((i) => i.normUrl === normalizeImageUrl(post.featuredImageUrl))) {
      imgs.unshift({ rawUrl: post.featuredImageUrl, normUrl: normalizeImageUrl(post.featuredImageUrl), alt: "featured" });
    }

    // 1. Missing image / missing alt
    if (imgs.length === 0) {
      issues.push("MISSING_IMAGE");
    } else if (imgs.some((i) => !i.alt)) {
      issues.push("MISSING_IMAGE_ALT");
    }

    // 2. Body length
    if (plain.length < 600) {
      issues.push(`SHORT_CONTENT(${plain.length})`);
    }

    // 3. Language mismatch (Korean chars inside English editorial body/title, stripping affiliate section separately)
    if (post.lang === "en") {
      const editorialHtml = String(post.html || "").replace(
        /<(section|div)[^>]*(affiliate|coupang|partners|seoulmall|seoulshop)[^>]*>[\s\S]*?<\/\1>/gi,
        " "
      );
      const editorialPlain = stripHtml(editorialHtml);
      const koEditorial = (post.title + " " + editorialPlain).match(/[가-힣]{2,}/g) || [];
      const koAll = (post.title + " " + plain).match(/[가-힣]{2,}/g) || [];
      if (koEditorial.length >= 3) {
        issues.push(`LANGUAGE_MISMATCH_KO_IN_EN(${koEditorial.length})`);
      } else if (koAll.length >= 3) {
        issues.push(`AFFILIATE_KO_LEAK_IN_EN(${koAll.length})`);
      }
    }

    // 4. Duplicate title tracking
    if (normTitle) {
      const sk = `${post.siteId}::${normTitle}`;
      if (siteTitleIndex.has(sk)) {
        issues.push("DUPLICATE_TITLE_WITHIN_SITE");
      } else {
        siteTitleIndex.set(sk, []);
      }
      siteTitleIndex.get(sk).push(post.url);

      if (titleIndex.has(normTitle) && titleIndex.get(normTitle).some((p) => p.siteId !== post.siteId)) {
        issues.push("DUPLICATE_TITLE_CROSS_SITE");
      }
      if (!titleIndex.has(normTitle)) titleIndex.set(normTitle, []);
      titleIndex.get(normTitle).push({ siteId: post.siteId, url: post.url });
    }

    // 5. Duplicate image tracking (skip tiny icons / coupang product thumbnails from cross-site dup penalty)
    const contentImgs = imgs.filter((i) => !/coupangcdn\.com|ads-partners|favicon|emoji|s\.w\.org/i.test(i.rawUrl));
    const seenInPost = new Set();
    for (const img of contentImgs) {
      if (seenInPost.has(img.normUrl)) {
        issues.push("DUPLICATE_IMAGE_WITHIN_POST");
        continue;
      }
      seenInPost.add(img.normUrl);

      const sik = `${post.siteId}::${img.normUrl}`;
      if (siteImageIndex.has(sik)) {
        issues.push("DUPLICATE_IMAGE_WITHIN_SITE");
      } else {
        siteImageIndex.set(sik, []);
      }
      siteImageIndex.get(sik).push(post.url);

      if (imageIndex.has(img.normUrl) && imageIndex.get(img.normUrl).some((p) => p.siteId !== post.siteId)) {
        issues.push("DUPLICATE_IMAGE_CROSS_SITE");
      }
      if (!imageIndex.has(img.normUrl)) imageIndex.set(img.normUrl, []);
      imageIndex.get(img.normUrl).push({ siteId: post.siteId, url: post.url });
    }

    // 6. Near-duplicate body similarity
    const shingles = buildShingles(plain, 5);
    for (const prev of shingleList) {
      const sim = jaccardSimilarity(shingles, prev.shingles);
      if (sim >= similarityThreshold) {
        issues.push(
          prev.siteId === post.siteId
            ? `NEAR_DUPLICATE_BODY_WITHIN_SITE(${(sim * 100).toFixed(0)}%)`
            : `NEAR_DUPLICATE_BODY_CROSS_SITE(${(sim * 100).toFixed(0)}%:${prev.siteId})`
        );
        break;
      }
    }
    shingleList.push({ siteId: post.siteId, url: post.url, shingles });

    // 7. Affiliate & disclosure check
    const aff = checkAffiliateCompliance(post.html, { id: post.siteId, lang: post.lang });
    issues.push(...aff.issues);

    postFindings.push({
      siteId: post.siteId,
      siteName: post.siteName,
      lang: post.lang,
      title: post.title,
      url: post.url,
      publishedAt: post.publishedAt,
      charCount: plain.length,
      imageCount: contentImgs.length,
      affiliate: {
        hasCoupang: aff.hasCoupang,
        hasTrip: aff.hasTrip,
        hasDisclosure: aff.hasDisclosure,
        hasBlockedSeoulmall: aff.hasBlockedSeoulmall,
      },
      issues: [...new Set(issues)],
    });
  }

  const counts = {};
  for (const f of postFindings) {
    for (const iss of f.issues) {
      const key = iss.replace(/\(.*\)$/, "");
      counts[key] = (counts[key] || 0) + 1;
    }
  }

  return {
    totalPostsChecked: postFindings.length,
    cleanPosts: postFindings.filter((f) => f.issues.length === 0).length,
    flaggedPosts: postFindings.filter((f) => f.issues.length > 0).length,
    issueCounts: counts,
    findings: postFindings,
  };
}

async function fetchJson(url, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "LondonProject-QA-Swarm/1.0" },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function runLiveAudit({ platform = "all", perSite = 3 } = {}) {
  const sitesData = JSON.parse(fs.readFileSync(path.join(ROOT, "data/sites.json"), "utf8"));
  const targets = [];
  if (platform === "all" || platform === "blogspot") {
    targets.push(...sitesData.blogspot.map((s) => ({ ...s, platform: "blogspot" })));
  }
  if (platform === "all" || platform === "wordpress") {
    targets.push(...sitesData.wordpress.map((s) => ({ ...s, platform: "wordpress" })));
  }

  const posts = [];
  const siteErrors = [];

  // Isolated per-site fetch so one site's SSL/DNS/timeout never stops the rest
  await Promise.all(
    targets.map(async (site) => {
      try {
        if (site.platform === "blogspot") {
          const feedUrl = `${site.url.replace(/\/+$/, "")}/feeds/posts/default?max-results=${perSite}&alt=json`;
          const data = await fetchJson(feedUrl);
          const entries = data?.feed?.entry || [];
          for (const e of entries) {
            const altLink = (e.link || []).find((l) => l.rel === "alternate")?.href || site.url;
            posts.push({
              siteId: site.id,
              siteName: site.name,
              siteUrl: site.url,
              platform: "blogspot",
              lang: site.lang || "en",
              postId: e.id?.$t || altLink,
              title: e.title?.$t || "",
              url: altLink,
              publishedAt: e.published?.$t || "",
              html: e.content?.$t || e.summary?.$t || "",
            });
          }
        } else {
          const baseApi = `${site.url.replace(/\/+$/, "")}/wp-json/wp/v2/posts?per_page=${perSite}`;
          let arr;
          try {
            arr = await fetchJson(`${baseApi}&_embed=wp:featuredmedia`);
          } catch (embedErr) {
            // Fallback when WP theme/plugin throws HTTP 500 on _embed
            arr = await fetchJson(`${baseApi}&_fields=id,date,link,title,content,featured_media`);
          }
          for (const p of arr || []) {
            const feat = p?._embedded?.["wp:featuredmedia"]?.[0]?.source_url || "";
            posts.push({
              siteId: site.id,
              siteName: site.name,
              siteUrl: site.url,
              platform: "wordpress",
              lang: site.lang || "en",
              postId: String(p.id),
              title: stripHtml(p.title?.rendered || ""),
              url: p.link || site.url,
              publishedAt: p.date || "",
              html: p.content?.rendered || "",
              featuredImageUrl: feat,
            });
          }
        }
      } catch (err) {
        siteErrors.push({
          platform: site.platform,
          siteId: site.id,
          siteUrl: site.url,
          error: err?.cause?.code || err?.message || String(err),
        });
      }
    })
  );

  const report = auditPosts(posts);
  return {
    auditedAt: new Date().toISOString(),
    platform,
    perSite,
    targetsCount: targets.length,
    reachableSites: targets.length - siteErrors.length,
    unreachableSites: siteErrors,
    ...report,
  };
}

// CLI entrypoint
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const platArg = args.find((a) => a.startsWith("--platform="))?.split("=")[1] || "all";
  const perSite = Number(args.find((a) => a.startsWith("--per-site="))?.split("=")[1] || 3);
  const outPath = args.find((a) => a.startsWith("--out="))?.split("=")[1] || "";

  runLiveAudit({ platform: platArg, perSite })
    .then((res) => {
      if (outPath) {
        fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
        fs.writeFileSync(path.resolve(outPath), JSON.stringify(res, null, 2), "utf8");
      }
      console.log(
        JSON.stringify(
          {
            auditedAt: res.auditedAt,
            platform: res.platform,
            targetsCount: res.targetsCount,
            reachableSites: res.reachableSites,
            unreachableCount: res.unreachableSites.length,
            totalPostsChecked: res.totalPostsChecked,
            cleanPosts: res.cleanPosts,
            flaggedPosts: res.flaggedPosts,
            issueCounts: res.issueCounts,
            unreachableSites: res.unreachableSites,
          },
          null,
          2
        )
      );
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
