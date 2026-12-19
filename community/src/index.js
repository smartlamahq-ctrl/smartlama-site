// Pond Weather community board (SL-006): one thread of ideas, sign-in with Google, Microsoft, Discord or Facebook,
// votes good / neutral / bad, ideas shown only after the owner approves them.
import { PROVIDERS, enabledProviders, randomToken, authorizeUrl, accountId } from "./providers.js";
import * as V from "./views.js";

const DAY = 86400000, SESSION_DAYS = 30, STATE_MINUTES = 10;
const COOKIE = "__Host-board";
const VOTE = { good: 1, neutral: 0, bad: -1 };
const NAME_RE = /^[\p{L}\p{N} ._-]{2,24}$/u;

const SECURITY = {
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'self'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000",
  "Cache-Control": "no-store",
};

const html = (body, status = 200, headers = {}) => new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...SECURITY, ...headers } });
const redirect = (to, headers = {}) => new Response(null, { status: 303, headers: { Location: to, ...SECURITY, ...headers } });
const now = () => Date.now();

async function hmac(env, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.HASH_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, "0")).join("");
}

const cookieValue = req => (req.headers.get("Cookie") || "").split(/;\s*/).find(c => c.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1) || null;
const setCookie = (v, maxAge) => `${COOKIE}=${v}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

async function currentUser(req, env) {
  const raw = cookieValue(req);
  if (!raw || !/^[A-Za-z0-9_-]{20,100}$/.test(raw)) return null;
  const token = await hmac(env, "session:" + raw);
  const u = await env.DB.prepare("SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?").bind(token, now()).first();
  if (!u) return null;
  u.csrf = (await hmac(env, "csrf:" + raw)).slice(0, 32);
  u.admin = String(env.ADMIN_USER_IDS || "").split(",").map(s => s.trim()).filter(Boolean).includes(String(u.id));
  return u;
}

async function startSession(env, userId) {
  const raw = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").bind(await hmac(env, "session:" + raw), userId, now() + SESSION_DAYS * DAY).run();
  return setCookie(raw, SESSION_DAYS * 86400);
}

// A POST must come from this site's own pages: the Origin header and the form's token must match.
async function checkPost(req, env, user) {
  // Browsers send the page's origin, or "null" in a few privacy modes; then Sec-Fetch-Site (set by the browser) decides.
  const origin = req.headers.get("Origin");
  const sameSite = origin === env.SITE_ORIGIN || (origin === "null" && req.headers.get("Sec-Fetch-Site") === "same-origin");
  if (!sameSite) return false;
  if (!user) return true;
  const form = await req.clone().formData();
  return form.get("csrf") === user.csrf;
}

async function turnstileOk(env, form, req) {
  if (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET) return true;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: form.get("cf-turnstile-response") || "", remoteip: req.headers.get("CF-Connecting-IP") || "" }),
  });
  return r.ok && (await r.json()).success === true;
}

// Moves everything of user `from` into user `into` (linking a sign-in that already had its own board account).
async function mergeUsers(env, from, into) {
  if (from === into) return;
  await env.DB.batch([
    env.DB.prepare("UPDATE identities SET user_id = ? WHERE user_id = ?").bind(into, from),
    // Where both voted on the same idea, the newer vote wins.
    env.DB.prepare(`INSERT INTO votes (user_id, idea_id, value, updated_at) SELECT ?, idea_id, value, updated_at FROM votes WHERE user_id = ?
      ON CONFLICT (user_id, idea_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at WHERE excluded.updated_at > votes.updated_at`).bind(into, from),
    env.DB.prepare("DELETE FROM votes WHERE user_id = ?").bind(from),
    env.DB.prepare("UPDATE ideas SET user_id = ? WHERE user_id = ?").bind(into, from),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(from),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(from),
  ]);
}

async function boardPage(req, env, user, notice) {
  const ideas = (await env.DB.prepare(`SELECT i.id, i.title, i.body, i.author, i.images, i.created_at, i.decided_at,
      SUM(v.value = 1) AS good, SUM(v.value = 0) AS neutral, SUM(v.value = -1) AS bad
    FROM ideas i LEFT JOIN votes v ON v.idea_id = i.id WHERE i.status = 'approved'
    GROUP BY i.id ORDER BY (COALESCE(SUM(v.value = 1), 0) - COALESCE(SUM(v.value = -1), 0)) DESC, i.decided_at DESC LIMIT 200`).all()).results;
  const mine = {};
  if (user) for (const r of (await env.DB.prepare("SELECT idea_id, value FROM votes WHERE user_id = ?").bind(user.id).all()).results) mine[r.idea_id] = r.value;
  const turnstileKey = env.TURNSTILE_SECRET ? env.TURNSTILE_SITE_KEY : "";
  return html(V.page({ title: "Ideas", user, notice, turnstile: !!(user && turnstileKey), body: V.board({ ideas, user, mine, csrf: user?.csrf, turnstileKey }) }));
}

const NOTICES = { sent: "Thanks! Smart Lama will read your idea before it shows here.", busy: "You have sent a lot of ideas recently. Please wait a day and try again.", deleted: "Your account is deleted.", linked: "That sign-in is now part of your account.", "signed-out": "You are signed out.", failed: "Sign-in didn't work. Please try again.", check: "Please try again: the check that you are a person didn't pass." };

async function handle(req, env) {
  const url = new URL(req.url), path = url.pathname, method = req.method;
  const user = await currentUser(req, env);
  const notice = NOTICES[url.searchParams.get("n")] || "";

  if (method === "POST" && !(await checkPost(req, env, user))) return html(V.page({ title: "Not allowed", user, body: V.message("Not allowed", "Please go back and try again.") }), 403);

  if (path === "/" && method === "GET") return boardPage(req, env, user, notice);

  if (path === "/privacy" && method === "GET") return html(V.page({ title: "Privacy", user, body: V.privacy() }));

  if (path === "/signin" && method === "GET") {
    const link = url.searchParams.get("link") === "1" && user;
    const have = user ? (await env.DB.prepare("SELECT provider FROM identities WHERE user_id = ?").bind(user.id).all()).results.map(r => r.provider) : [];
    const providers = enabledProviders(env).filter(p => !link || !have.includes(p)).map(id => ({ id, label: PROVIDERS[id].label }));
    if (env.DEV_LOGIN === "1" && url.hostname === "localhost") providers.push({ id: "dev", label: "test account (local only)" });
    return html(V.page({ title: "Sign in", user, notice, body: V.signin({ providers, link }) }));
  }

  if (path === "/auth/dev/start" && method === "GET" && env.DEV_LOGIN === "1" && url.hostname === "localhost")
    return redirect("/auth/dev/callback?as=tester" + (url.searchParams.get("link") === "1" ? "&link=1" : ""));

  const start = path.match(/^\/auth\/(google|microsoft|discord|facebook)\/start$/);
  if (start && method === "GET") {
    const name = start[1];
    if (!enabledProviders(env).includes(name)) return redirect("/signin");
    const state = randomToken(24), verifier = randomToken(48);
    const linkUser = url.searchParams.get("link") === "1" && user ? user.id : null;
    await env.DB.batch([
      env.DB.prepare("DELETE FROM oauth_states WHERE expires_at < ?").bind(now()),
      env.DB.prepare("INSERT INTO oauth_states (state, provider, verifier, link_user, expires_at) VALUES (?, ?, ?, ?, ?)").bind(state, name, verifier, linkUser, now() + STATE_MINUTES * 60000),
    ]);
    return redirect(await authorizeUrl(name, env, state, verifier));
  }

  const back = path.match(/^\/auth\/(google|microsoft|discord|facebook|dev)\/callback$/);
  if (back && method === "GET") {
    const name = back[1];
    let id, linkUser = null;
    try {
      if (name === "dev") {
        if (env.DEV_LOGIN !== "1" || url.hostname !== "localhost") return redirect("/signin");
        id = String(url.searchParams.get("as") || "tester");
        linkUser = url.searchParams.get("link") === "1" && user ? user.id : null;
      } else {
        if (url.searchParams.get("error")) return redirect("/?n=failed");
        const state = url.searchParams.get("state") || "";
        const row = await env.DB.prepare("DELETE FROM oauth_states WHERE state = ? RETURNING provider, verifier, link_user, expires_at").bind(state).first();
        if (!row || row.provider !== name || row.expires_at < now()) return redirect("/?n=failed");
        id = await accountId(name, env, url.searchParams.get("code") || "", row.verifier);
        linkUser = row.link_user;
        // Linking only into the account that is still signed in here.
        if (linkUser && (!user || user.id !== linkUser)) linkUser = null;
      }
    } catch (e) {
      console.log("sign-in failed", name, String(e?.message || e));
      return redirect("/?n=failed");
    }
    const subject = await hmac(env, name + ":" + id);
    const found = await env.DB.prepare("SELECT user_id FROM identities WHERE provider = ? AND subject = ?").bind(name, subject).first();
    if (linkUser) {
      if (found) await mergeUsers(env, found.user_id, linkUser);
      else await env.DB.prepare("INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?, ?, ?, ?)").bind(name, subject, linkUser, now()).run();
      return redirect("/account?n=linked");
    }
    if (found) return redirect("/", { "Set-Cookie": await startSession(env, found.user_id) });
    const created = await env.DB.prepare("INSERT INTO users (name, created_at) VALUES (?, ?) RETURNING id").bind("Pond friend " + (1000 + Math.floor(Math.random() * 9000)), now()).first();
    await env.DB.prepare("INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?, ?, ?, ?)").bind(name, subject, created.id, now()).run();
    return redirect("/account?welcome=1", { "Set-Cookie": await startSession(env, created.id) });
  }

  // Everything below needs a signed-in person.
  const SIGNED_IN = ["/account", "/account/name", "/account/delete", "/signout", "/vote", "/ideas", "/admin", "/admin/decide"];
  if (!user && SIGNED_IN.includes(path)) return redirect("/signin");
  if (!user) return html(V.page({ title: "Not found", user, body: V.message("Not found", "That page isn't here.") }), 404);

  if (path === "/account" && method === "GET") {
    const linked = (await env.DB.prepare("SELECT provider FROM identities WHERE user_id = ? ORDER BY created_at").bind(user.id).all()).results.map(r => r.provider);
    const unlinked = enabledProviders(env).filter(p => !linked.includes(p)).map(p => PROVIDERS[p].label);
    return html(V.page({ title: "Your account", user, notice, body: V.account({ user, linked: linked.map(p => PROVIDERS[p]?.label || p), unlinked, csrf: user.csrf, welcome: url.searchParams.get("welcome") === "1" }) }));
  }

  if (path === "/account/name" && method === "POST") {
    const name = String((await req.formData()).get("name") || "").trim().replace(/\s+/g, " ");
    if (!NAME_RE.test(name)) return html(V.page({ title: "Name", user, body: V.message("Please choose another name", "2 to 24 letters, numbers, spaces, dots, dashes or underscores.") }), 400);
    await env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, user.id).run();
    return redirect("/");
  }

  if (path === "/signout" && method === "POST") {
    await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(await hmac(env, "session:" + cookieValue(req))).run();
    return redirect("/?n=signed-out", { "Set-Cookie": setCookie("", 0) });
  }

  if (path === "/account/delete" && method === "POST") {
    if ((await req.formData()).get("sure") !== "yes") return redirect("/account");
    await env.DB.batch([
      env.DB.prepare("UPDATE ideas SET user_id = NULL, author = NULL WHERE user_id = ? AND status = 'approved'").bind(user.id),
      env.DB.prepare("DELETE FROM ideas WHERE user_id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM votes WHERE user_id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM identities WHERE user_id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
      env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id),
    ]);
    return redirect("/?n=deleted", { "Set-Cookie": setCookie("", 0) });
  }

  if (path === "/vote" && method === "POST") {
    const form = await req.formData();
    const idea = Number(form.get("idea")), value = String(form.get("value") || "");
    const ok = await env.DB.prepare("SELECT 1 FROM ideas WHERE id = ? AND status = 'approved'").bind(idea).first();
    if (ok) {
      if (value === "none") await env.DB.prepare("DELETE FROM votes WHERE user_id = ? AND idea_id = ?").bind(user.id, idea).run();
      else if (value in VOTE) await env.DB.prepare("INSERT INTO votes (user_id, idea_id, value, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, idea_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(user.id, idea, VOTE[value], now()).run();
    }
    return redirect("/#idea-" + (ok ? idea : ""));
  }

  if (path === "/ideas" && method === "POST") {
    const form = await req.formData();
    const title = String(form.get("title") || "").trim().replace(/\s+/g, " ").slice(0, 80);
    const body = String(form.get("body") || "").trim().replace(/\r\n/g, "\n").slice(0, 1000);
    if (title.length < 3 || body.length < 10) return html(V.page({ title: "Idea", user, body: V.message("A little more, please", "Give your idea a title and a few words.") }), 400);
    if (!(await turnstileOk(env, form, req))) return redirect("/?n=check");
    const recent = await env.DB.prepare("SELECT SUM(created_at > ?) AS day, SUM(status = 'pending') AS waiting FROM ideas WHERE user_id = ?").bind(now() - DAY, user.id).first();
    if ((recent?.day || 0) >= 5 || (recent?.waiting || 0) >= 3) return redirect("/?n=busy");
    await env.DB.prepare("INSERT INTO ideas (user_id, title, body, status, created_at) VALUES (?, ?, ?, 'pending', ?)").bind(user.id, title, body, now()).run();
    return redirect("/?n=sent");
  }

  if (path === "/admin" && method === "GET" && user.admin) {
    const pending = (await env.DB.prepare("SELECT i.*, u.name FROM ideas i LEFT JOIN users u ON u.id = i.user_id WHERE i.status = 'pending' ORDER BY i.created_at").all()).results;
    const shown = (await env.DB.prepare("SELECT i.*, u.name FROM ideas i LEFT JOIN users u ON u.id = i.user_id WHERE i.status = 'approved' ORDER BY i.decided_at DESC LIMIT 100").all()).results;
    return html(V.page({ title: "Ideas waiting", user, body: V.admin({ pending, shown, csrf: user.csrf }) }));
  }

  if (path === "/admin/decide" && method === "POST" && user.admin) {
    const form = await req.formData();
    const idea = Number(form.get("idea")), to = String(form.get("to"));
    if (to === "approved") await env.DB.prepare("UPDATE ideas SET status = 'approved', decided_at = ?, author = COALESCE(author, (SELECT name FROM users WHERE id = ideas.user_id)) WHERE id = ? AND status = 'pending'").bind(now(), idea).run();
    else if (to === "rejected") await env.DB.prepare("UPDATE ideas SET status = 'rejected', decided_at = ? WHERE id = ?").bind(now(), idea).run();
    return redirect("/admin");
  }

  return html(V.page({ title: "Not found", user, body: V.message("Not found", "That page isn't here.") }), 404);
}

export default {
  async fetch(req, env) {
    if (!env.HASH_KEY || env.HASH_KEY.length < 32) return new Response("The board is not set up yet.", { status: 503, headers: SECURITY });
    try {
      return await handle(req, env);
    } catch (e) {
      console.log("error", String(e?.stack || e));
      return html(V.page({ title: "Error", user: null, body: V.message("Something went wrong", "Please try again in a moment.") }), 500);
    }
  },
};
