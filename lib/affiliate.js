// Verified affiliate link & multi-language disclosure injection for new posts.
// Enforces live-verified URLs only, blocks soft-404 legacy/unready slugs (e.g. seoulmall),
// prevents duplicate insertion via stable HTML marker, and matches site language (ko/en/ja).

const MARKER = "<!-- london-affiliate-block:v1 -->";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function stableHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function isAllowedAffiliateUrl(url, catalog) {
  if (!url || typeof url !== "string") return false;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const blocked = (catalog.blocked_urls || []).map((b) => b.url.replace(/\/+$/, "").toLowerCase());
  if (blocked.includes(url.replace(/\/+$/, "").toLowerCase())) return false;
  return true;
}

export function resolveSiteCategory(site, catalog) {
  const key = site?.keywordsFrom || site?.id || "";
  return (catalog.site_category_map && catalog.site_category_map[key]) || "general";
}

export function pickRotatingProducts(catalog, category, seedKey, count = 2) {
  const pool = (catalog.verified_products || []).filter((p) => {
    if (!isAllowedAffiliateUrl(p.url, catalog)) return false;
    if (category === "beauty") return p.category === "K-Beauty";
    return true;
  });
  if (!pool.length) return [];
  const start = stableHash(String(seedKey || "london")) % pool.length;
  const out = [];
  for (let i = 0; i < Math.min(count, pool.length); i++) {
    out.push(pool[(start + i) % pool.length]);
  }
  return out;
}

export function isSensitiveTopic(site, keyword, catalog) {
  const category = resolveSiteCategory(site, catalog);
  if (category === "news_no_affiliate" || category === "sensitive_no_product_affiliate") return true;
  const kw = String(keyword || "").toLowerCase();
  const patterns = catalog.sensitive_keyword_patterns || [];
  return patterns.some((p) => kw.includes(String(p).toLowerCase()));
}

export function buildAffiliateBlock({ site, keyword, catalog }) {
  if (!catalog || !site) return "";
  if (isSensitiveTopic(site, keyword, catalog)) return "";
  const category = resolveSiteCategory(site, catalog);

  const lang = ["ko", "en", "ja"].includes(site.lang) ? site.lang : "en";
  const disclosureSet = catalog.disclosures?.[lang] || catalog.disclosures.en;
  const isTravel = category === "travel";
  const disclosure = isTravel ? disclosureSet.travel : disclosureSet.coupang;

  const links = [];
  if (isTravel) {
    for (const key of ["trip_hotel", "trip_tour"]) {
      const g = catalog.generic_links?.[key];
      if (g && isAllowedAffiliateUrl(g.url, catalog)) {
        links.push({ label: g.cta?.[lang] || g.cta.en, url: g.url });
      }
    }
  } else {
    // Planner directive TASK-20261203-PLANNER-001: 2-3 relevant verified products + 1 SeoulShop CTA
    const products = pickRotatingProducts(catalog, category, `${site.id}:${keyword}`, 2);
    for (const p of products) {
      links.push({ label: lang === "ko" ? p.title_ko : p.title_en, url: p.url });
    }
  }

  // Primary storefront CTA (1 CTA: verified seoulshop)
  if (catalog.storefront && isAllowedAffiliateUrl(catalog.storefront.url, catalog)) {
    const label =
      lang === "ko"
        ? "서울샵(SeoulShop) 추천 컬렉션 바로가기"
        : lang === "ja"
          ? "SeoulShop（ソウルショップ）おすすめコレクションを見る"
          : "Explore Curated Korea Picks on SeoulShop";
    links.push({ label, url: catalog.storefront.url });
  }

  if (!links.length) return "";

  const heading =
    lang === "ko"
      ? isTravel
        ? "추천 숙소 · 여행 쇼핑 링크"
        : "관련 서울샵 · 쿠팡 추천 링크"
      : lang === "ja"
        ? "関連おすすめショッピング・予約リンク"
        : isTravel
          ? "Recommended Korea Hotels & Travel Links"
          : "Curated SeoulShop & Coupang Picks";

  const listItems = links
    .map(
      (l) =>
        `<li><a href="${esc(l.url)}" target="_blank" rel="sponsored nofollow noopener">${esc(l.label)}</a></li>`
    )
    .join("");

  return [
    MARKER,
    `<section class="london-affiliate-box" data-affiliate-lang="${esc(lang)}" style="margin:24px 0;padding:16px;border:1px solid #dcdcde;border-radius:8px;background:#f9fafb;">`,
    `<h3>${esc(heading)}</h3>`,
    `<ul>${listItems}</ul>`,
    `<p style="font-size:12px;color:#555;margin:10px 0 0;">${esc(disclosure)}</p>`,
    `</section>`,
  ].join("\n");
}

export function appendAffiliateToHtml(html, opts) {
  const base = String(html || "");
  if (base.includes(MARKER)) return base;
  const block = buildAffiliateBlock(opts);
  if (!block) return base;
  return `${base}\n${block}`;
}
