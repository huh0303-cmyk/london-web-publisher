import * as blogger from "./lib/blogger.js";
import * as wp from "./lib/wp.js";
import { generatePost } from "./lib/claude.js";
import { generateImage } from "./lib/image.js";
import { PRESETS } from "./lib/presets.js";
import { appendAffiliateToHtml } from "./lib/affiliate.js";

const $ = (id) => document.getElementById(id);
const APP_IDS = ["london-web-publisher", "london-web-blogspot"];
const SETTING_FIELDS = ["workerName", "googleClientId", "claudeKey", "claudeModel", "claudeEffort",
  "imageProvider", "openaiKey", "geminiKey", "imageSize"];
const SECRET_FIELDS = ["claudeKey", "openaiKey", "geminiKey"];

let settings = {};            // 설정 (wp: { [사이트id]: { user, pass } } 포함)
let DATA = { wordpress: [], blogspot: [], keywords: {}, affiliateCatalog: null };
let session = null;           // 블로그스팟 구글 로그인 { token, expiresAt }
let selected = [];            // 고른 주제 (순서 유지)
let stopRequested = false;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- 브라우저 저장소 (이 PC의 브라우저에만 저장됩니다) ----------
const store = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem("london-web:" + key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  },
  set(key, value) {
    try {
      localStorage.setItem("london-web:" + key, JSON.stringify(value));
      return true;
    } catch {
      toast("브라우저 저장이 막혀 있습니다. 시크릿 모드가 아닌지 확인하세요.");
      return false;
    }
  },
};

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 2400);
}

function log(msg, cls = "") {
  const li = document.createElement("li");
  li.className = cls;
  li.innerHTML = `[${new Date().toLocaleTimeString()}] ${msg}`;
  $("log").appendChild(li);
  $("log").scrollTop = $("log").scrollHeight;
}

// ---------- 사이트 목록 (data/sites.json, data/keywords.json, data/affiliate-catalog.json) ----------
async function loadData() {
  const [sites, keywords, affiliateCatalog] = await Promise.all([
    fetch("data/sites.json").then((r) => r.json()),
    fetch("data/keywords.json").then((r) => r.json()),
    fetch("data/affiliate-catalog.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  DATA = { wordpress: sites.wordpress, blogspot: sites.blogspot, keywords, affiliateCatalog };
}

const wpSiteById = (id) => DATA.wordpress.find((s) => s.id === id);
const wpCreds = (id) => (settings.wp || {})[id] || null;
const hostName = (url) => String(url).replace(/^https?:\/\//, "").replace(/\/$/, "");

// 워드프레스 사이트 한 곳의 접속 정보 (비밀번호가 없으면 null)
function wpSiteConn(id) {
  const s = wpSiteById(id);
  const c = wpCreds(id);
  if (!s || !c || !c.user || !c.pass) return null;
  return { id, name: s.name, url: s.url, username: c.user, appPassword: c.pass };
}

const platform = () => $("platform").value;
const currentTarget = () => {
  const list = platform() === "wp" ? DATA.wordpress : DATA.blogspot;
  return list.find((t) => t.id === $("target").value) || null;
};
// 주제 목록의 출처 사이트 (워드프레스는 자기 자신, 블로그스팟은 연결된 워드프레스)
const keywordSource = (t) => (platform() === "wp" ? t.id : t.keywordsFrom);

// ---------- 불러오기 / 저장 ----------
function load() {
  settings = store.get("settings", {});
  SETTING_FIELDS.forEach((f) => { if (settings[f] != null) $(f).value = settings[f]; });
  $("redirectUri").textContent = blogger.redirectUri();

  $("preset").innerHTML = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join("");
  $("imageHost").innerHTML = `<option value="">선택 안 함</option>` +
    DATA.wordpress.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("");
  $("imageHost").value = settings.imageHost || "";
  $("wpSite").innerHTML = DATA.wordpress.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} — ${esc(hostName(s.url))}</option>`).join("");
  fillWpForm();
  renderWpStatus();

  const pick = store.get("lastPick", {});
  $("platform").value = pick.platform === "blogspot" ? "blogspot" : "wp";
  if (pick.preset && PRESETS[pick.preset]) $("preset").value = pick.preset;
  $("tone").value = PRESETS[$("preset").value].tone;
  if (pick.imageCount != null) $("imageCount").value = pick.imageCount;
  if (pick.intervalMin) $("intervalMin").value = pick.intervalMin;
  if (pick.intervalMax) $("intervalMax").value = pick.intervalMax;

  session = store.get("session", null);
  setLoggedIn(!!(session && session.expiresAt > Date.now()));
  fillTargets(pick.target);
  renderHistory();
}

function saveSettings() {
  SETTING_FIELDS.forEach((f) => { settings[f] = $(f).value.trim(); });
  settings.imageHost = $("imageHost").value;
  if (store.set("settings", settings)) toast("저장했습니다");
}

// ---------- 워드프레스 사이트 비밀번호 ----------
function fillWpForm() {
  const c = wpCreds($("wpSite").value) || {};
  $("wpUser").value = c.user || "";
  $("wpPass").value = c.pass || "";
}

function renderWpStatus() {
  $("wpStatus").innerHTML = DATA.wordpress.map((s) => {
    const ok = wpSiteConn(s.id);
    return `<span class="wpchip ${ok ? "on" : ""}">${ok ? "✔ " : ""}${esc(s.name)}</span>`;
  }).join("");
}

$("wpSite").addEventListener("change", fillWpForm);
$("wpSave").addEventListener("click", () => {
  const id = $("wpSite").value;
  const user = $("wpUser").value.trim();
  const pass = $("wpPass").value.trim();
  if (!user || !pass) return alert("워드프레스 아이디와 응용 프로그램 비밀번호를 모두 입력하세요.");
  settings.wp = { ...(settings.wp || {}), [id]: { user, pass } };
  if (store.set("settings", settings)) {
    renderWpStatus();
    toast(`${wpSiteById(id).name} 저장했습니다`);
  }
});

// ---------- 구글 로그인 (블로그스팟용) ----------
function setLoggedIn(ok) {
  $("loginState").textContent = ok ? "로그인됨" : "로그인 필요";
  $("loginState").className = ok ? "ok-text" : "hint";
}

// interactive=true 일 때만 로그인 팝업을 띄웁니다 (버튼 클릭 중에만 팝업이 막히지 않습니다)
async function ensureSignedIn(interactive = false) {
  if (session && session.expiresAt > Date.now() + 60_000) return session.token;
  if (!interactive) throw new Error("구글 로그인이 만료되었습니다. 위의 '구글 로그인' 버튼을 다시 눌러 주세요.");
  if (!settings.googleClientId) throw new Error("설정 탭에서 구글 OAuth 클라이언트 ID를 입력하세요.");
  session = await blogger.signIn(settings.googleClientId);
  store.set("session", session);
  setLoggedIn(true);
  return session.token;
}

$("loginBtn").addEventListener("click", async () => {
  try {
    await ensureSignedIn(true);
    toast("구글 로그인했습니다");
  } catch (e) { alert(e.message); }
});

// ---------- 발행 대상 / 주제 목록 ----------
function fillTargets(selectId) {
  const list = platform() === "wp" ? DATA.wordpress : DATA.blogspot;
  $("target").innerHTML = list.map((t) =>
    `<option value="${esc(t.id)}">${esc(t.name)} — ${esc(hostName(t.url))}</option>`).join("");
  if (selectId && list.some((t) => t.id === selectId)) $("target").value = selectId;
  $("blogspotBox").hidden = platform() !== "blogspot";
  selected = [];
  renderKeywords();
}

function renderKeywords() {
  const t = currentTarget();
  const src = t ? (DATA.keywords[keywordSource(t)] || []) : [];
  const cats = [...new Set(src.map((k) => k.cat).filter(Boolean))].sort();
  const prevCat = $("kwCat").value;
  $("kwCat").innerHTML = `<option value="">전체 주제 (${src.length})</option>` +
    cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  if (cats.includes(prevCat)) $("kwCat").value = prevCat;

  const cat = $("kwCat").value;
  const shown = src.filter((k) => !cat || k.cat === cat);
  $("kwList").innerHTML = shown.length
    ? shown.map((k) => `<label class="kwitem"><input type="checkbox" value="${esc(k.kw)}" ${selected.includes(k.kw) ? "checked" : ""} /> <span>${esc(k.kw)}</span></label>`).join("")
    : `<p class="hint">이 사이트에 등록된 주제가 없습니다. 아래 '직접 추가'를 이용하세요.</p>`;
  updateKwCount();
}

function updateKwCount() {
  const extra = parseExtraKeywords();
  $("kwCount").textContent = `선택 ${selected.length + extra.length}개`;
}

function parseExtraKeywords() {
  return $("kwExtra").value.split(",").map((s) => s.trim()).filter(Boolean);
}

function getKeywords() {
  const all = [...selected];
  for (const k of parseExtraKeywords()) if (!all.includes(k)) all.push(k);
  return all;
}

$("kwList").addEventListener("change", (e) => {
  if (e.target.type !== "checkbox") return;
  const kw = e.target.value;
  selected = e.target.checked ? [...selected.filter((k) => k !== kw), kw] : selected.filter((k) => k !== kw);
  updateKwCount();
});
$("kwCat").addEventListener("change", renderKeywords);
$("kwExtra").addEventListener("input", updateKwCount);
$("kwAll").addEventListener("click", () => {
  const t = currentTarget();
  const src = t ? (DATA.keywords[keywordSource(t)] || []) : [];
  const cat = $("kwCat").value;
  for (const k of src) if ((!cat || k.cat === cat) && !selected.includes(k.kw)) selected.push(k.kw);
  renderKeywords();
});
$("kwNone").addEventListener("click", () => { selected = []; renderKeywords(); });

$("target").addEventListener("change", () => { selected = []; renderKeywords(); });
$("platform").addEventListener("change", () => fillTargets());

// ---------- 탭 ----------
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab, .panel").forEach((el) => el.classList.remove("active"));
    btn.classList.add("active");
    $(btn.dataset.tab).classList.add("active");
    if (btn.dataset.tab === "history") renderHistory();
  });
});
$("status").addEventListener("change", () => ($("intervalWrap").hidden = $("status").value !== "schedule"));
$("preset").addEventListener("change", () => { $("tone").value = PRESETS[$("preset").value].tone; });
$("saveSettings").addEventListener("click", saveSettings);
$("stopBtn").addEventListener("click", () => { stopRequested = true; log("현재 글을 마치고 멈춥니다…"); });

// ---------- 이미지 ----------
// 이미지 한 장 생성 → 워드프레스 미디어에 업로드 → { id, url, alt }
async function makeImage(site, post, idx) {
  const { prompt, alt } = post.image_prompts[idx];
  const blob = await generateImage(settings, prompt);
  const media = await wp.uploadImage(site, blob, `${post.slug || "post"}-${idx + 1}-${Date.now()}.png`, alt);
  return { id: media.id, url: media.url, alt };
}

// 본문의 [[IMAGE_n]] 자리에 이미지 넣기 + 검증된 제휴 링크·언어별 광고 고지 자동 추가
function buildHtml(post, images, { target, keyword } = {}) {
  let html = post.content_html;
  images.forEach((img, idx) => {
    const marker = `[[IMAGE_${idx + 1}]]`;
    const fig = img
      ? `<div class="separator" style="clear:both;text-align:center;"><img src="${img.url}" alt="${esc(img.alt)}" style="max-width:100%;height:auto;" /></div>`
      : "";
    if (html.includes(marker)) html = html.split(marker).join(fig);
    else if (fig) html += fig;
  });
  html = html.replace(/\[\[IMAGE_\d+\]\]/g, "");
  return appendAffiliateToHtml(html, { site: target, keyword, catalog: DATA.affiliateCatalog });
}

// ---------- 검토 카드 ----------
// 사용자가 '이대로 발행' 또는 '건너뛰기'를 누를 때까지 기다립니다.
function review(item) {
  return new Promise((resolve) => {
    const card = document.createElement("div");
    card.className = "review";
    card.innerHTML = `
      <h3>${esc(item.post.title)}</h3>
      <p class="hint">주제: ${esc(item.keyword)} · 태그: ${esc((item.post.tags || []).join(", "))}</p>
      <div class="thumbs">
        ${item.images.map((img, i) => `
          <figure>
            ${img ? `<img src="${esc(img.url)}" alt="${esc(img.alt)}" />` : `<div class="noimg">이미지 없음</div>`}
            <figcaption>이미지 ${i + 1}</figcaption>
            <button class="ghost regen" data-idx="${i}">이 이미지 다시 만들기</button>
          </figure>`).join("")}
      </div>
      <details><summary>글 미리보기</summary><div class="preview">${item.post.content_html}</div></details>
      <div class="actions">
        <button class="primary go">이대로 발행</button>
        <button class="ghost skip">건너뛰기</button>
      </div>`;
    $("reviews").prepend(card);
    card.scrollIntoView({ behavior: "smooth", block: "center" });

    const finish = (decision) => { card.remove(); resolve(decision); };
    card.querySelector(".go").addEventListener("click", () => finish("publish"));
    card.querySelector(".skip").addEventListener("click", () => finish("skip"));

    card.querySelectorAll(".regen").forEach((btn) => btn.addEventListener("click", async () => {
      const i = Number(btn.dataset.idx);
      btn.disabled = true; btn.textContent = "다시 만드는 중…";
      try {
        item.images[i] = await makeImage(item.imageSite, item.post, i);
        const figure = btn.parentElement;
        let img = figure.querySelector("img");
        if (!img) {
          img = document.createElement("img");
          figure.prepend(img);
        }
        img.src = item.images[i].url;
        img.alt = item.images[i].alt;
        figure.querySelector(".noimg")?.remove();
        toast(`이미지 ${i + 1}을 새로 만들었습니다`);
      } catch (e) {
        alert(`이미지 다시 만들기 실패: ${e.message}`);
      } finally {
        btn.disabled = false; btn.textContent = "이 이미지 다시 만들기";
      }
    }));
  });
}

// ---------- 딸깍 ----------
$("runBtn").addEventListener("click", run);

async function run() {
  const plat = platform();
  const target = currentTarget();
  const keywords = getKeywords();
  const imageCount = Math.max(0, Math.min(6, parseInt($("imageCount").value, 10) || 0));
  const publishMode = $("status").value;
  const gapMin = Math.max(1, parseFloat($("intervalMin").value) || 15);
  const gapMax = Math.max(gapMin, parseFloat($("intervalMax").value) || 20);
  const reviewMode = $("reviewMode").checked;
  const imgKey = settings.imageProvider === "gemini" ? settings.geminiKey : settings.openaiKey;

  if (!target) return alert("발행할 사이트를 고르세요.");
  if (!settings.claudeKey) return alert("설정 탭에서 Claude API 키를 입력하세요.");
  if (!keywords.length) return alert("주제를 하나 이상 고르세요.");

  // 발행 대상 확인
  if (plat === "wp" && !wpSiteConn(target.id))
    return alert(`설정 탭의 '워드프레스 사이트 비밀번호'에서 '${target.name}'의 아이디와 응용 프로그램 비밀번호를 먼저 저장하세요.`);
  if (plat === "blogspot" && (!session || session.expiresAt < Date.now()))
    return alert("먼저 위의 '구글 로그인' 버튼을 눌러 주세요.");

  // 이미지를 올릴 워드프레스 사이트
  const imageSite = plat === "wp" ? wpSiteConn(target.id) : (settings.imageHost ? wpSiteConn(settings.imageHost) : null);
  if (imageCount > 0 && (!imgKey || !imageSite))
    return alert("이미지를 만들려면 이미지 AI 키와 '블로그스팟용 이미지 보관 사이트'(비밀번호 저장 완료)가 필요합니다. 이미지 수를 0으로 하면 없이 발행됩니다.");

  if (!reviewMode && publishMode === "publish" && keywords.length > 1 &&
      !confirm(`${keywords.length}편을 '${target.name}'에 바로 공개 발행합니다. 확인 없이 진행할까요?`)) return;

  store.set("lastPick", { platform: plat, target: target.id, preset: $("preset").value, imageCount, intervalMin: gapMin, intervalMax: gapMax });
  $("runBtn").disabled = true; $("stopBtn").disabled = false; stopRequested = false;
  $("log").innerHTML = "";
  $("reviews").innerHTML = "";
  let done = 0;
  let nextAt = Date.now(); // 예약 시각은 이 시각부터 편마다 무작위 간격만큼 뒤로 밀립니다

  for (let i = 0; i < keywords.length; i++) {
    if (stopRequested) break;
    const keyword = keywords[i];
    log(`<b>(${i + 1}/${keywords.length}) "${esc(keyword)}"</b> 시작`);
    try {
      const item = await prepare({ plat, target, keyword, imageCount, imageSite });
      if (item.skipped) { log(`건너뜀: ${esc(item.reason)}`, "err"); continue; }

      if (reviewMode) {
        log("검토 화면에서 확인해 주세요 (이미지는 다시 만들 수 있어요)");
        const decision = await review(item);
        if (decision === "skip") { log("건너뛰었습니다"); continue; }
      }

      let scheduleAt = null;
      if (publishMode === "schedule") {
        nextAt += randomGapMs(gapMin, gapMax);
        scheduleAt = new Date(nextAt);
      }
      const r = await publishItem({ plat, target, item, publishMode, scheduleAt });
      done++;
      log(`완료 → <a href="${esc(r.link)}" target="_blank">${esc(r.title)}</a>${r.editUrl ? ` · <a href="${esc(r.editUrl)}" target="_blank">편집 화면</a>` : ""}`, "ok");
      addHistory({ site: target.name, title: r.title, link: r.link, status: r.status });
    } catch (e) {
      log(`실패: ${esc(e.message)}`, "err");
      addHistory({ site: target.name, title: `(실패) ${keyword}`, link: "", status: "error" });
    }
  }

  log(`끝 — ${done}/${keywords.length}편 발행`, done ? "ok" : "err");
  $("runBtn").disabled = false; $("stopBtn").disabled = true;
}

// 최소~최대 시간 사이의 무작위 간격 (밀리초). 분 단위로 반올림해 정각 간격이 나오지 않게 합니다.
function randomGapMs(minH, maxH) {
  const hours = minH + Math.random() * (maxH - minH);
  return Math.round(hours * 60) * 60000;
}

// 1단계: 글과 이미지를 만든다 (아직 발행하지 않음)
async function prepare({ plat, target, keyword, imageCount, imageSite }) {
  const token = plat === "blogspot" ? await ensureSignedIn(false) : null;

  log("Claude가 글을 쓰는 중… (1~2분 걸릴 수 있어요)");
  const { post } = await generatePost(settings, {
    keyword,
    category: "",
    imageCount,
    preset: $("preset").value,
    tone: $("tone").value,
    length: $("length").value,
    extra: $("extra").value.trim(),
    lang: target.lang || "ko",
  });
  log(`글 완성: ${esc(post.title)}`);

  // 같은 제목 중복 방지
  if (plat === "blogspot") {
    if (await blogger.titleExists(token, target.blogId, post.title))
      return { skipped: true, reason: "같은 제목의 글이 이미 있습니다. 다른 주제를 고르세요." };
  } else if (store.get("history", []).some((h) => h.site === target.name && h.title === post.title && h.status !== "error")) {
    return { skipped: true, reason: "같은 제목의 글을 이미 이 사이트에 발행했습니다." };
  }

  const images = [];
  for (let n = 0; n < post.image_prompts.length; n++) {
    log(`이미지 ${n + 1}/${post.image_prompts.length} 만드는 중…`);
    try {
      images.push(await makeImage(imageSite, post, n));
    } catch (e) {
      log(`이미지 ${n + 1} 실패: ${esc(e.message)} (검토 화면에서 다시 만들 수 있어요)`, "err");
      images.push(null);
    }
  }
  return { keyword, post, images, imageSite };
}

// 2단계: 확인이 끝난 글을 발행한다
async function publishItem({ plat, target, item, publishMode, scheduleAt }) {
  if (plat === "blogspot") {
    const token = await ensureSignedIn(false);
    log("블로그스팟에 등록 중…");
    const created = await blogger.createPost(token, target.blogId, {
      title: item.post.title,
      content: buildHtml(item.post, item.images, { target, keyword: item.keyword }),
      labels: item.post.tags || [],
      publishMode,
      scheduleAt,
    });
    const editUrl = `https://www.blogger.com/blog/post/edit/${target.blogId}/${created.id}`;
    return { title: item.post.title, link: created.url || editUrl, editUrl, status: { draft: "draft", publish: "published", schedule: "scheduled" }[publishMode] };
  }

  // 워드프레스
  const site = wpSiteConn(target.id);
  log("워드프레스에 등록 중…");
  const tags = await wp.ensureTags(site, item.post.tags || []);
  const featured = item.images.find((i) => i && i.id);
  const body = {
    title: item.post.title,
    slug: item.post.slug || undefined,
    excerpt: item.post.excerpt || "",
    content: buildHtml(item.post, item.images, { target, keyword: item.keyword }),
    tags,
    featured_media: featured ? featured.id : 0,
  };
  if (publishMode === "publish") body.status = "publish";
  else if (publishMode === "schedule" && scheduleAt) {
    body.status = "future";
    body.date_gmt = scheduleAt.toISOString().replace(/\.\d{3}Z$/, "");
  } else body.status = "draft";

  const created = await wp.createPost(site, body);
  return {
    title: item.post.title,
    link: created.link,
    editUrl: `${site.url.replace(/\/+$/, "")}/wp-admin/post.php?post=${created.id}&action=edit`,
    status: { draft: "draft", publish: "published", schedule: "scheduled" }[publishMode],
  };
}

// ---------- 기록 ----------
function addHistory(entry) {
  const history = store.get("history", []);
  history.unshift({ time: Date.now(), worker: settings.workerName || "", ...entry });
  store.set("history", history.slice(0, 500));
}

function renderHistory() {
  const history = store.get("history", []);
  const label = { draft: "임시글", published: "발행", scheduled: "예약", error: "실패" };
  $("historyBody").innerHTML = history.map((h) => `
    <tr><td>${new Date(h.time).toLocaleString()}</td><td>${esc(h.site)}</td>
    <td>${h.link ? `<a href="${esc(h.link)}" target="_blank">${esc(h.title)}</a>` : esc(h.title)}</td>
    <td>${label[h.status] || esc(h.status)}</td><td>${esc(h.worker)}</td></tr>`).join("")
    || `<tr><td colspan="5">아직 기록이 없습니다.</td></tr>`;
}

$("clearHistory").addEventListener("click", () => {
  if (confirm("발행 기록을 모두 지울까요? (이미 올라간 글은 지워지지 않습니다)")) {
    store.set("history", []);
    renderHistory();
  }
});

// ---------- 설정 내보내기/가져오기 ----------
$("exportSettings").addEventListener("click", () => {
  const withKeys = $("exportWithKeys").checked;
  const out = { ...settings };
  if (!withKeys) {
    SECRET_FIELDS.forEach((f) => delete out[f]);
    delete out.wp;
  }
  delete out.workerName;
  const blob = new Blob([JSON.stringify({ app: APP_IDS[0], settings: out }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "london-publisher-settings.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$("importSettings").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!APP_IDS.includes(data.app)) throw new Error("이 발행기의 설정 파일이 아닙니다.");
    settings = { ...settings, ...data.settings };
    store.set("settings", settings);
    load();
    toast("설정을 가져왔습니다.");
  } catch (err) { alert(err.message); }
  e.target.value = "";
});

// ---------- 시작 ----------
if (location.protocol === "file:") $("fileWarn").hidden = false;

loadData().then(load).catch((err) => {
  alert("사이트 목록을 불러오지 못했습니다. 인터넷 주소(https://…)로 열었는지 확인하세요.\n" + err.message);
});
