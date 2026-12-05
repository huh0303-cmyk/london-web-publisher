// Blogger(블로그스팟) API v3 — 구글 로그인 팝업(OAuth 암묵적 흐름)으로 토큰을 받아 글을 올립니다.

const SCOPE = "https://www.googleapis.com/auth/blogger";
const API = "https://www.googleapis.com/blogger/v3";

// 이 페이지의 리디렉션 주소 (구글 클라우드에 똑같이 등록해야 합니다)
export function redirectUri() {
  return new URL("oauth.html", location.href).href;
}

// 구글 로그인 팝업 → 액세스 토큰 (약 1시간 유효)
// 반드시 사용자의 클릭 이벤트 안에서 호출해야 팝업이 막히지 않습니다.
export function signIn(clientId) {
  const url =
    "https://accounts.google.com/o/oauth2/v2/auth" +
    `?client_id=${encodeURIComponent(clientId)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri())}` +
    `&response_type=token&scope=${encodeURIComponent(SCOPE)}&prompt=select_account`;

  return new Promise((resolve, reject) => {
    const popup = window.open(url, "google-login", "width=520,height=680");
    if (!popup) {
      reject(new Error("팝업이 막혔습니다. 주소창의 팝업 차단을 해제하고 다시 눌러 주세요."));
      return;
    }

    let timer = null;
    let finished = false;

    const cleanup = () => {
      finished = true;
      window.removeEventListener("message", onMessage);
      if (timer) clearInterval(timer);
    };

    const onMessage = (e) => {
      if (e.origin !== location.origin || !e.data || e.data.type !== "blogger-oauth") return;
      cleanup();
      if (!e.data.token) {
        reject(new Error("구글 로그인에 실패했습니다. 클라이언트 ID와 테스트 사용자 등록, 리디렉션 주소를 확인하세요."));
        return;
      }
      resolve({ token: e.data.token, expiresAt: Date.now() + Number(e.data.expiresIn || 3600) * 1000 });
    };

    window.addEventListener("message", onMessage);
    timer = setInterval(() => {
      if (popup.closed && !finished) {
        cleanup();
        reject(new Error("로그인 창이 닫혔습니다. 다시 시도해 주세요."));
      }
    }, 500);
  });
}

async function api(token, path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) },
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = data?.error?.message || text.slice(0, 200);
    const err = new Error(`Blogger ${res.status}: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function listBlogs(token) {
  const data = await api(token, "/users/self/blogs");
  return (data.items || []).map((b) => ({ id: b.id, name: b.name, url: b.url }));
}

// 같은 제목의 글이 이미 있으면 true (중복 발행 방지)
export async function titleExists(token, blogId, title) {
  const key = (s) => s.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
  const target = key(title);
  const data = await api(token, `/blogs/${blogId}/posts?maxResults=50&status=live&status=draft&status=scheduled&fetchBodies=false`);
  return (data.items || []).some((p) => key(p.title || "") === target);
}

// Create first, then verify the actual API state. Scheduling requires posts.publish.
export async function createPost(token, blogId, { title, content, labels, publishMode, scheduleAt }) {
  if (!['draft', 'publish', 'schedule'].includes(publishMode)) throw new Error('발행 모드를 확인하세요.');
  if (publishMode === 'schedule' && (!(scheduleAt instanceof Date) || !Number.isFinite(scheduleAt.getTime()) || scheduleAt.getTime() <= Date.now()))
    throw new Error('예약 시각은 미래여야 합니다. 글을 등록하지 않았습니다.');
  const body = { kind: 'blogger#post', title, content, labels: labels || [] };
  const created = await api(token, '/blogs/' + blogId + '/posts?isDraft=' + (publishMode !== 'publish'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!created?.id) throw new Error('Blogger 게시 ID를 받지 못했습니다. 재실행 전에 글 목록을 확인하세요.');
  const path = '/blogs/' + blogId + '/posts/' + created.id;
  try {
    if (publishMode === 'schedule') {
      await api(token, path + '/publish?publishDate=' + encodeURIComponent(scheduleAt.toISOString()), { method: 'POST' });
    }
    const verified = await api(token, path);
    const expected = { draft: 'DRAFT', publish: 'LIVE', schedule: 'SCHEDULED' }[publishMode];
    if (String(verified?.id) !== String(created.id) || String(verified?.blog?.id) !== String(blogId) || verified.status !== expected)
      throw new Error('요청한 발행 상태와 저장된 상태가 다릅니다. 재등록 전에 기존 글을 확인하세요.');
    if (publishMode === 'publish' && !/^https:\/\//.test(verified.url || ''))
      throw new Error('공개 URL을 확인하지 못했습니다. 기존 글을 확인하세요.');
    return verified;
  } catch (error) {
    error.postId = created.id;
    error.editUrl = 'https://www.blogger.com/blog/post/edit/' + blogId + '/' + created.id;
    throw error;
  }
}
