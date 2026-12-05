// 워드프레스 REST API (응용 프로그램 비밀번호 인증)

function b64utf8(str) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(str)));
}

function base(site) {
  return site.url.replace(/\/+$/, "") + "/wp-json/wp/v2";
}

function authHeader(site) {
  const pw = site.appPassword.replace(/\s+/g, "");
  return "Basic " + b64utf8(`${site.username}:${pw}`);
}

async function wpFetch(site, path, opts = {}) {
  const res = await fetch(base(site) + path, {
    ...opts,
    headers: { Authorization: authHeader(site), ...(opts.headers || {}) },
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const err = new Error(`WP ${res.status}: ${data?.message || text.slice(0, 200)}`);
    err.data = data;
    throw err;
  }
  return data;
}

export async function testConnection(site) {
  const me = await wpFetch(site, "/users/me?context=edit");
  return me.name || me.slug;
}

export async function getCategories(site) {
  const all = [];
  for (let page = 1; page <= 5; page++) {
    const list = await wpFetch(site, `/categories?per_page=100&page=${page}&_fields=id,name,parent,count`);
    all.push(...list);
    if (list.length < 100) break;
  }
  return all;
}

export async function ensureTags(site, names) {
  const ids = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    try {
      const t = await wpFetch(site, "/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      ids.push(t.id);
    } catch (e) {
      const existing = e.data?.data?.term_id;
      if (existing) ids.push(existing);
    }
  }
  return ids;
}

export async function uploadImage(site, blob, filename, altText) {
  const media = await wpFetch(site, "/media", {
    method: "POST",
    headers: {
      "Content-Type": blob.type || "image/png",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
    },
    body: blob,
  });
  if (altText) {
    await wpFetch(site, `/media/${media.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ alt_text: altText, caption: "" }),
    });
  }
  return { id: media.id, url: media.source_url };
}

export async function createPost(site, post) {
  const created = await wpFetch(site, '/posts', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(post),
  });
  if (!created?.id) throw new Error('WordPress 게시 ID를 받지 못했습니다. 기존 글을 확인하세요.');
  try {
    const saved = await wpFetch(site, '/posts/' + created.id + '?context=edit');
    if (String(saved.id) !== String(created.id) || saved.status !== post.status)
      throw new Error('WordPress 요청 상태와 저장 상태가 다릅니다. 기존 글을 확인하세요.');
    return saved;
  } catch (error) {
    error.postId = created.id;
    error.editUrl = site.url.replace(/\/+$/, '') + '/wp-admin/post.php?post=' + created.id + '&action=edit';
    throw error;
  }
}
