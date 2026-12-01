import * as blogger from "./lib/blogger.js";
import * as wp from "./lib/wp.js";
import { generatePost } from "./lib/claude.js";
import { generateImage } from "./lib/image.js";
import { PRESETS } from "./lib/presets.js";

const $ = (id) => document.getElementById(id);
const APP_ID = "london-web-blogspot";
const SETTING_FIELDS = ["workerName", "googleClientId", "claudeKey", "claudeModel", "claudeEffort",
  "imageProvider", "openaiKey", "geminiKey", "imageSize"];
const SECRET_FIELDS = ["claudeKey", "openaiKey", "geminiKey"];

let settings = {};
let blogs = [];
let session = null; // { token, expiresAt }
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

// ---------- 불러오기 / 저장 ----------
function load() {
  settings = store.get("settings", {});
  SETTING_FIELDS.forEach((f) => { if (settings[f] != null) $(f).value = settings[f]; });
  $("hostUrl").value = settings.hostUrl || "";
  $("hostUser").value = settings.hostUser || "";
  $("hostPass").value = settings.hostPass || "";
  $("redirectUri").textContent = blogger.redirectUri();

  $("preset").innerHTML = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join("");
  const pick = store.get("lastPick", {});
  if (pick.preset && PRESETS[pick.preset]) $("preset").value = pick.preset;
  $("tone").value = PRESETS[$("preset").value].tone;
  if (pick.imageCount != null) $("imageCount").value = pick.imageCount;

  session = store.get("session", null);
  if (session && session.expiresAt > Date.now()) {
    setLoggedIn(true);
    loadBlogs(pick.blogId);
  } else {
    setLoggedIn(false);
  }
  renderHistory();
}

function saveSettings() {
  SETTING_FIELDS.forEach((f) => { settings[f] = $(f).value.trim(); });
  settings.hostUrl = $("hostUrl").value.trim().replace(/\/+$/, "");
  settings.hostUser = $("hostUser").value.trim();
  settings.hostPass = $("hostPass").value.trim();
  if (store.set("settings", settings)) toast("저장했습니다");
}

// ---------- 구글 로그인 ----------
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
    await loadBlogs();
    toast("로그인했습니다");
  } catch (e) { alert(e.message); }
});

async function loadBlogs(selectId) {
  const sel = $("blogSelect");
  try {
    const token = await ensureSignedIn(false);
    blogs = await blogger.listBlogs(token);
    sel.innerHTML = blogs.length
      ? blogs.map((b) => `<option value="${esc(b.id)}">${esc(b.name)} (${esc(b.url)})</option>`).join("")
      : `<option value="">이 계정에 블로그가 없습니다</option>`;
    if (selectId && blogs.some((b) => b.id === selectId)) sel.value = selectId;
  } catch (e) {
    sel.innerHTML = `<option value="">불러오기 실패</option>`;
    log(`블로그 목록 실패: ${esc(e.message)}`, "err");
  }
}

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
const hostSite = () => ({ url: settings.hostUrl, username: settings.hostUser, appPassword: settings.hostPass });

// 이미지 한 장 생성 → 워드프레스 미디어에 업로드 → 공개 주소 반환
async function makeImage(post, idx) {
  const { prompt, alt } = post.image_prompts[idx];
  const blob = await generateImage(settings, prompt);
  const media = await wp.uploadImage(hostSite(), blob, `${post.slug || "post"}-${idx + 1}-${Date.now()}.png`, alt);
  return { url: media.url, alt };
}

// 본문의 [[IMAGE_n]] 자리에 이미지 넣기 (이미지가 없으면 자리만 비움)
function buildHtml(post, images) {
  let html = post.content_html;
  images.forEach((img, idx) => {
    const marker = `[[IMAGE_${idx + 1}]]`;
    const fig = img
      ? `<div class="separator" style="clear:both;text-align:center;"><img src="${img.url}" alt="${esc(img.alt)}" style="max-width:100%;height:auto;" /></div>`
      : "";
    if (html.includes(marker)) html = html.split(marker).join(fig);
    else if (fig) html += fig;
  });
  return html.replace(/\[\[IMAGE_\d+\]\]/g, "");
}

// ---------- 검토 카드 ----------
// 사용자가 '이대로 발행' 또는 '건너뛰기'를 누를 때까지 기다립니다.
function review(item) {
  return new Promise((resolve) => {
    const card = document.createElement("div");
    card.className = "review";
    card.innerHTML = `
      <h3>${esc(item.post.title)}</h3>
      <p class="hint">키워드: ${esc(item.keyword)} · 태그: ${esc((item.post.tags || []).join(", "))}</p>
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
        item.images[i] = await makeImage(item.post, i);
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
  const blogId = $("blogSelect").value;
  const blog = blogs.find((b) => b.id === blogId);
  const keywords = $("keywords").value.split("\n").map((k) => k.trim()).filter(Boolean);
  const imageCount = Math.max(0, Math.min(6, parseInt($("imageCount").value, 10) || 0));
  const publishMode = $("status").value;
  const intervalH = Math.max(1, parseInt($("interval").value, 10) || 1);
  const reviewMode = $("reviewMode").checked;
  const hasHost = settings.hostUrl && settings.hostUser && settings.hostPass;
  const imgKey = settings.imageProvider === "gemini" ? settings.geminiKey : settings.openaiKey;

  if (!blog) return alert("블로그를 선택하세요. (먼저 구글 로그인)");
  if (!settings.claudeKey) return alert("설정 탭에서 Claude API 키를 입력하세요.");
  if (!keywords.length) return alert("주제 키워드를 입력하세요.");
  if (imageCount > 0 && (!imgKey || !hasHost))
    return alert("이미지를 넣으려면 이미지 제공자 키와 이미지 호스트(워드프레스) 정보가 필요합니다. 이미지 수를 0으로 하면 없이 발행됩니다.");
  if (!reviewMode && publishMode === "publish" && keywords.length > 1 &&
      !confirm(`${keywords.length}편을 '${blog.name}'에 바로 공개 발행합니다. 확인 없이 진행할까요?`)) return;

  store.set("lastPick", { blogId, preset: $("preset").value, imageCount });
  $("runBtn").disabled = true; $("stopBtn").disabled = false; stopRequested = false;
  $("log").innerHTML = "";
  $("reviews").innerHTML = "";
  let done = 0;

  for (let i = 0; i < keywords.length; i++) {
    if (stopRequested) break;
    const keyword = keywords[i];
    log(`<b>(${i + 1}/${keywords.length}) "${esc(keyword)}"</b> 시작`);
    try {
      const item = await prepare({ blog, keyword, imageCount });
      if (item.skipped) { log(`건너뜀: ${esc(item.reason)}`, "err"); continue; }

      if (reviewMode) {
        log("검토 화면에서 확인해 주세요 (이미지는 다시 만들 수 있어요)");
        const decision = await review(item);
        if (decision === "skip") { log("건너뛰었습니다"); continue; }
      }

      const scheduleAt = publishMode === "schedule" ? new Date(Date.now() + (done + 1) * intervalH * 3600e3) : null;
      const r = await publishItem({ blog, item, publishMode, scheduleAt });
      done++;
      log(`완료 → <a href="${esc(r.link)}" target="_blank">${esc(r.title)}</a>${r.editUrl ? ` · <a href="${esc(r.editUrl)}" target="_blank">편집 화면(검색 설명 입력)</a>` : ""}`, "ok");
      addHistory({ blog: blog.name, title: r.title, link: r.link, status: r.status });
    } catch (e) {
      log(`실패: ${esc(e.message)}`, "err");
      addHistory({ blog: blog.name, title: `(실패) ${keyword}`, link: "", status: "error" });
    }
  }

  log(`끝 — ${done}/${keywords.length}편 발행`, done ? "ok" : "err");
  $("runBtn").disabled = false; $("stopBtn").disabled = true;
}

// 1단계: 글과 이미지를 만든다 (아직 발행하지 않음)
async function prepare({ blog, keyword, imageCount }) {
  const token = await ensureSignedIn(false);

  log("Claude가 글을 쓰는 중… (1~2분 걸릴 수 있어요)");
  const { post } = await generatePost(settings, {
    keyword,
    category: "",
    imageCount,
    preset: $("preset").value,
    tone: $("tone").value,
    length: $("length").value,
    extra: $("extra").value.trim(),
  });
  log(`글 완성: ${esc(post.title)}`);

  if (await blogger.titleExists(token, blog.id, post.title)) {
    return { skipped: true, reason: "같은 제목의 글이 이미 있습니다. 키워드를 바꿔 다시 시도하세요." };
  }

  const images = [];
  for (let n = 0; n < post.image_prompts.length; n++) {
    log(`이미지 ${n + 1}/${post.image_prompts.length} 만드는 중…`);
    try {
      images.push(await makeImage(post, n));
    } catch (e) {
      log(`이미지 ${n + 1} 실패: ${esc(e.message)} (검토 화면에서 다시 만들 수 있어요)`, "err");
      images.push(null);
    }
  }
  return { keyword, post, images };
}

// 2단계: 확인이 끝난 글을 블로그스팟에 올린다
async function publishItem({ blog, item, publishMode, scheduleAt }) {
  const token = await ensureSignedIn(false);
  log("블로그스팟에 등록 중…");
  const created = await blogger.createPost(token, blog.id, {
    title: item.post.title,
    content: buildHtml(item.post, item.images),
    labels: item.post.tags || [],
    publishMode,
    scheduleAt,
  });

  const statusLabel = { draft: "draft", publish: "published", schedule: "scheduled" }[publishMode];
  const editUrl = `https://www.blogger.com/blog/post/edit/${blog.id}/${created.id}`;
  return { title: item.post.title, link: created.url || editUrl, editUrl, status: statusLabel };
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
    <tr><td>${new Date(h.time).toLocaleString()}</td><td>${esc(h.blog)}</td>
    <td>${h.link ? `<a href="${esc(h.link)}" target="_blank">${esc(h.title)}</a>` : esc(h.title)}</td>
    <td>${label[h.status] || esc(h.status)}</td><td>${esc(h.worker)}</td></tr>`).join("")
    || `<tr><td colspan="5">아직 기록이 없습니다.</td></tr>`;
}

$("clearHistory").addEventListener("click", () => {
  if (confirm("발행 기록을 모두 지울까요? (블로그스팟 글은 지워지지 않습니다)")) {
    store.set("history", []);
    renderHistory();
  }
});

// ---------- 설정 내보내기/가져오기 ----------
$("exportSettings").addEventListener("click", () => {
  const out = { ...settings };
  if (!$("exportWithKeys").checked) SECRET_FIELDS.forEach((f) => delete out[f]);
  delete out.workerName;
  delete out.hostPass; // 워드프레스 비밀번호는 내보내지 않음
  const blob = new Blob([JSON.stringify({ app: APP_ID, settings: out }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "london-blogspot-settings.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$("importSettings").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== APP_ID) throw new Error("이 발행기의 설정 파일이 아닙니다.");
    settings = { ...settings, ...data.settings };
    store.set("settings", settings);
    load();
    toast("설정을 가져왔습니다. 워드프레스 비밀번호는 다시 입력하세요.");
  } catch (err) { alert(err.message); }
  e.target.value = "";
});

// 파일로 직접 열면 구글 로그인이 안 되므로 안내
if (location.protocol === "file:") $("fileWarn").hidden = false;

load();
