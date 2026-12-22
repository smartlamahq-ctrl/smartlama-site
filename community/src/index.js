// Pond Weather community board (SL-006): one thread of ideas, sign-in with Google, Microsoft, Discord or Facebook,
// votes good / neutral / bad, ideas shown only after the owner approves them.
import { PROVIDERS, enabledProviders, randomToken, authorizeUrl, accountId, normalEmail } from "./providers.js";
import * as V from "./views.js";

const DAY = 86400000, SESSION_DAYS = 30, STATE_MINUTES = 10;
const COOKIE = "__Host-board", STATE_COOKIE = "__Host-oauth";
const VOTE = { good: 1, neutral: 0, bad: -1 };
const NAME_RE = /^[\p{L}\p{M}\p{N} ._-]{2,24}$/u;
// Staff titles too, so no one looks like they speak for the board (SL-006 close-out, 20 December 2026).
const RESERVED = ["smartlama", "admin", "pondweather", "moderator", "owner", "mod", "support", "official", "staff", "helpdesk"];
const MAX_WAITING = 3, MAX_PER_DAY = 5;
// Look-alike letters (Cyrillic, Greek) folded to Latin, for reserved words and for telling names apart.
const fold = t => t.normalize("NFKC").toLowerCase().replace(/[аα]/g, "a").replace(/[еε]/g, "e").replace(/[оο]/g, "o").replace(/[рρ]/g, "p").replace(/[сς]/g, "c").replace(/[іι]/g, "i").replace(/[мμ]/g, "m").replace(/[тτ]/g, "t").replace(/[ѕ]/g, "s")
  .replace(/[кκ]/g, "k").replace(/[хχ]/g, "x").replace(/[уυ]/g, "y").replace(/[ν]/g, "v").replace(/[ј]/g, "j").replace(/[һ]/g, "h").replace(/[ԁ]/g, "d").replace(/[ӏ]/g, "l");
// One display name per person (owner, 20 December 2026, 20:53): "Dana", "dana", "D.ana" and "Dána" are the same name.
// Only Latin, Greek and Cyrillic accents are dropped: in scripts like Hindi or Japanese the marks are part of the letters.
// New accounts, and names the owner resets, get a random starter name.
const starterName = () => "Pond friend " + (1000 + Math.floor(Math.random() * 9000));
const nameKey = t => fold(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").replace(/[\s._-]+/g, "");

const SECURITY = {
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; media-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000",
  "Cache-Control": "no-store",
};

const html = (body, status = 200, headers = {}) => new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...SECURITY, ...headers } });
const redirect = (to, cookies = []) => {
  const h = new Headers({ Location: to, ...SECURITY });
  for (const c of cookies) h.append("Set-Cookie", c);
  return new Response(null, { status: 303, headers: h });
};
const now = () => Date.now();
const intOf = v => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
// Text from people: no control or invisible formatting characters (direction overrides and the like); line breaks kept.
// Zero-width joiners and direction marks stay: emoji, Persian, Indic and mixed Hebrew or Arabic text need them.
const clean = (s, max) => String(s || "").replace(/\r\n?/g, "\n").replace(/[\u202A-\u202E\u2066-\u2069\u200B\u2060\uFEFF\u00AD]|(?!\n)\p{Cc}/gu, "").trim().slice(0, max);

async function hmac(env, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.HASH_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, "0")).join("");
}

const readCookie = (req, name) => (req.headers.get("Cookie") || "").split(/;\s*/).find(c => c.startsWith(name + "="))?.slice(name.length + 1) || null;
const cookie = (name, v, maxAge) => `${name}=${v}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

// The owner page is open to the sign-ins listed in ADMIN_SUBJECTS ("provider:subject hash", comma-separated), never to a
// user number, which the database could later give to someone else.
async function currentUser(req, env) {
  const raw = readCookie(req, COOKIE);
  if (!raw || !/^[A-Za-z0-9_-]{20,100}$/.test(raw)) return null;
  const u = await env.DB.prepare("SELECT u.id, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?").bind(await hmac(env, "session:" + raw), now()).first();
  if (!u) return null;
  u.csrf = (await hmac(env, "csrf:" + raw)).slice(0, 32);
  const admins = String(env.ADMIN_SUBJECTS || "").split(",").map(s => s.trim()).filter(Boolean);
  u.admin = false;
  if (admins.length) {
    const mine = (await env.DB.prepare("SELECT provider || ':' || subject AS k FROM identities WHERE user_id = ?").bind(u.id).all()).results.map(r => r.k);
    u.admin = mine.some(k => admins.includes(k));
  }
  return u;
}

async function startSession(env, req, userId) {
  const raw = randomToken(), old = readCookie(req, COOKIE);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now()),
    env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(old ? await hmac(env, "session:" + old) : ""),
    env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").bind(await hmac(env, "session:" + raw), userId, now() + SESSION_DAYS * DAY),
  ]);
  return cookie(COOKIE, raw, SESSION_DAYS * 86400);
}

// A POST must come from this site's own pages: the Origin header and, when signed in, the form's token must match.
async function checkPost(req, env, user) {
  const origin = req.headers.get("Origin");
  const sameSite = origin === env.SITE_ORIGIN || (origin === "null" && req.headers.get("Sec-Fetch-Site") === "same-origin");
  if (!sameSite) return false;
  if (!user) return true;
  try { return (await req.clone().formData()).get("csrf") === user.csrf; } catch { return false; }
}

// Free Workers rate limiting (binding LIMIT): per person when signed in, else per address. On the live site a missing
// binding refuses rather than letting everything through.
async function limited(env, req, kind, user) {
  if (!env.LIMIT) {
    if (String(env.SITE_ORIGIN).startsWith("https:")) { console.error("LIMIT binding missing"); return true; }
    return false;
  }
  const who = user ? "u" + user.id : "ip" + (req.headers.get("CF-Connecting-IP") || "?");
  const { success } = await env.LIMIT.limit({ key: kind + ":" + who });
  return !success;
}

async function turnstileOk(env, form, req) {
  if (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET) return true;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: form.get("cf-turnstile-response") || "", remoteip: req.headers.get("CF-Connecting-IP") || "" }),
  });
  return r.ok && (await r.json()).success === true;
}

// Deleting an account: name, sign-ins, sessions, votes and ideas not on the board go; ideas on the board stay, nameless.
const deleteAccount = (env, id) => [
  env.DB.prepare("UPDATE ideas SET user_id = NULL, author = NULL WHERE user_id = ? AND status = 'approved'").bind(id),
  env.DB.prepare("DELETE FROM ideas WHERE user_id = ?").bind(id),
  env.DB.prepare("DELETE FROM votes WHERE user_id = ?").bind(id),
  env.DB.prepare("DELETE FROM identities WHERE user_id = ?").bind(id),
  env.DB.prepare("DELETE FROM emails WHERE user_id = ?").bind(id),
  env.DB.prepare("DELETE FROM names WHERE user_id = ?").bind(id),
  env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id),
  env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id),
];

// Moves everything of user `from` into user `into` (linking a sign-in that already had its own board account).
async function mergeUsers(env, from, into) {
  if (from === into) return;
  await env.DB.batch([
    env.DB.prepare("UPDATE identities SET user_id = ? WHERE user_id = ?").bind(into, from),
    env.DB.prepare("UPDATE emails SET user_id = ? WHERE user_id = ?").bind(into, from),
    // Where both voted on the same idea, the newer vote wins.
    env.DB.prepare(`INSERT INTO votes (user_id, idea_id, value, updated_at) SELECT ?, idea_id, value, updated_at FROM votes WHERE user_id = ?
      ON CONFLICT (user_id, idea_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at WHERE excluded.updated_at > votes.updated_at`).bind(into, from),
    env.DB.prepare("DELETE FROM votes WHERE user_id = ?").bind(from),
    env.DB.prepare("UPDATE ideas SET user_id = ? WHERE user_id = ?").bind(into, from),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(from),
    env.DB.prepare("DELETE FROM names WHERE user_id = ?").bind(from),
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

const NOTICES = {
  name: "Your name is saved.",
  sent: "Thanks! Smart Lama will read your idea before it shows here.",
  "busy-waiting": "You already have 3 ideas waiting to be read. Please wait until Smart Lama has read them.",
  "busy-day": "You have sent 5 ideas today. Please try again tomorrow.",
  deleted: "Your account is deleted.",
  joined: "You're signed in to your existing account: this sign-in has the same verified email, so it now opens it.",
  linked: "That sign-in is now part of your account. If it had its own board account, its votes and ideas are now in this one.",
  "signed-out": "You are signed out.",
  failed: "Sign-in didn't work. Please try again.",
  check: "Please try again: the check that you are a person didn't pass.",
  slow: "That was a lot at once. Please wait a minute and try again.",
  changed: "The person changed their name after you opened this page. Please check the idea again.",
  closed: "This account was closed for breaking the community rules, so it can't sign in.",
  "account-closed": "The account is closed.",
  "name-busy": "No free starter name was found. Please try again.",
  "name-reset": "The name is reset to a starter name, also on that person's ideas on the board.",
};
// The test sign-in: local runs only (DEV_LOGIN in .dev.vars, which is never uploaded), never on an https site.
const devLogin = (env, url) => env.DEV_LOGIN === "1" && url.hostname === "localhost" && !String(env.SITE_ORIGIN).startsWith("https:");
const notFound = user => html(V.page({ title: "Not found", user, body: V.message("Not found", "That page isn't here.") }), 404);

async function handle(req, env) {
  const url = new URL(req.url), path = url.pathname, method = req.method;
  const user = await currentUser(req, env);
  const n = url.searchParams.get("n"), notice = n && Object.hasOwn(NOTICES, n) ? NOTICES[n] : "";

  if (method === "POST") {
    if (!(await checkPost(req, env, user))) return html(V.page({ title: "Not allowed", user, body: V.message("Not allowed", "Please go back and try again.") }), 403);
    if (await limited(env, req, "post", user)) return redirect("/?n=slow");
  }

  if (path === "/" && method === "GET") return boardPage(req, env, user, notice);
  if (path === "/privacy" && method === "GET") return html(V.page({ title: "Privacy", user, body: V.privacy() }));
  if (path === "/rules" && method === "GET") return html(V.page({ title: "Community rules", user, body: V.rules() }));

  // Signed out, this page signs in. Signed in, it adds another sign-in (a POST with the form token).
  if (path === "/signin" && method === "GET") {
    const have = user ? (await env.DB.prepare("SELECT provider FROM identities WHERE user_id = ?").bind(user.id).all()).results.map(r => r.provider) : [];
    const providers = enabledProviders(env).filter(p => !have.includes(p)).map(id => ({ id, label: PROVIDERS[id].label }));
    if (devLogin(env, url)) providers.push({ id: "dev", label: "test account (local only)" });
    return html(V.page({ title: user ? "Add another sign-in" : "Sign in", user, notice, body: V.signin({ providers, link: !!user, csrf: user?.csrf }) }));
  }

  if (path === "/auth/dev/start" && devLogin(env, url))
    return redirect("/auth/dev/callback?as=" + (method === "POST" && user ? "tester-link&link=1" : "tester"));

  const start = path.match(/^\/auth\/(google|microsoft|discord|facebook)\/start$/);
  if (start && (method === "GET" || method === "POST")) {
    const name = start[1];
    if (!enabledProviders(env).includes(name)) return redirect("/signin");
    if (await limited(env, req, "start", user)) return redirect("/?n=slow");
    const state = randomToken(24), verifier = randomToken(48);
    const linkUser = method === "POST" && user ? user.id : null;
    await env.DB.batch([
      env.DB.prepare("DELETE FROM oauth_states WHERE expires_at < ?").bind(now()),
      env.DB.prepare("INSERT INTO oauth_states (state, provider, verifier, link_user, expires_at) VALUES (?, ?, ?, ?, ?)").bind(state, name, verifier, linkUser, now() + STATE_MINUTES * 60000),
    ]);
    // The state is also kept in this browser, so a sign-in link someone else started can't finish here.
    return redirect(await authorizeUrl(name, env, state, verifier), [cookie(STATE_COOKIE, state, STATE_MINUTES * 60)]);
  }

  const back = path.match(/^\/auth\/(google|microsoft|discord|facebook|dev)\/callback$/);
  if (back && method === "GET") {
    const name = back[1], clearState = cookie(STATE_COOKIE, "", 0);
    let id, email = null, linkUser = null;
    try {
      if (name === "dev") {
        if (!devLogin(env, url)) return notFound(user);
        id = String(url.searchParams.get("as") || "tester");
        email = normalEmail(url.searchParams.get("email"));
        linkUser = url.searchParams.get("link") === "1" && user ? user.id : null;
      } else {
        if (url.searchParams.get("error")) return redirect("/?n=failed", [clearState]);
        const state = url.searchParams.get("state") || "";
        if (!state || readCookie(req, STATE_COOKIE) !== state) return redirect("/?n=failed", [clearState]);
        const row = await env.DB.prepare("DELETE FROM oauth_states WHERE state = ? RETURNING provider, verifier, link_user, expires_at").bind(state).first();
        if (!row || row.provider !== name || row.expires_at < now()) return redirect("/?n=failed", [clearState]);
        ({ id, email } = await accountId(name, env, url.searchParams.get("code") || "", row.verifier));
        linkUser = row.link_user;
        // Linking only into the account that is still signed in here.
        if (linkUser && (!user || user.id !== linkUser)) linkUser = null;
      }
    } catch (e) {
      // A malformed provider reply can quote its own text in a parse error, so only our own messages are logged.
      console.log("sign-in failed", name, e instanceof SyntaxError ? "malformed reply" : String(e?.message || e));
      return redirect("/?n=failed", [clearState]);
    }
    const subject = await hmac(env, name + ":" + id);
    // Only this keyed code of a verified address is kept; the address itself goes no further than this line.
    const code = email ? await hmac(env, "email:" + email) : null;
    email = null;
    if (await env.DB.prepare("SELECT 1 FROM closed_signins WHERE provider = ? AND subject = ?").bind(name, subject).first()
      || (code && await env.DB.prepare("SELECT 1 FROM closed_emails WHERE code = ?").bind(code).first()))
      return redirect("/?n=closed", [clearState]);
    const findOwner = () => env.DB.prepare("SELECT user_id FROM identities WHERE provider = ? AND subject = ?").bind(name, subject).first();
    const emailOwner = async () => code ? (await env.DB.prepare("SELECT user_id FROM emails WHERE code = ?").bind(code).first())?.user_id ?? null : null;
    // Records the email code for an account; an older account with the same code takes this one in, or this one takes in a
    // newer one, so one verified email always ends up with one account. Returns the account that remains.
    let merged = false;
    const claim = async userId => {
      if (!code) return userId;
      // Insert first, then read: of two sign-ins at the same moment, both see the one account that holds the code.
      await env.DB.prepare("INSERT OR IGNORE INTO emails (code, user_id, created_at) VALUES (?, ?, ?)").bind(code, userId, now()).run();
      const other = await emailOwner();
      if (other && other !== userId) {
        const [keep, drop] = other < userId ? [other, userId] : [userId, other];
        await mergeUsers(env, drop, keep);
        merged = true;
        userId = keep;
      }
      return userId;
    };
    let found = await findOwner();
    if (linkUser) {
      if (found) await mergeUsers(env, found.user_id, linkUser);
      else await env.DB.prepare("INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?, ?, ?, ?)").bind(name, subject, linkUser, now()).run();
      const kept = await claim(linkUser);
      return redirect("/account?n=linked", [clearState, ...(kept !== linkUser ? [await startSession(env, req, kept)] : [])]);
    }
    if (!found) {
      const same = await emailOwner();
      if (same) {
        // A new sign-in with the verified email of an existing account opens that account.
        try { await env.DB.prepare("INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?, ?, ?, ?)").bind(name, subject, same, now()).run(); } catch (e) { /* the other callback added it */ }
        found = await findOwner();
        if (!found) return redirect("/?n=failed", [clearState]);
        return redirect("/?n=joined", [clearState, await startSession(env, req, await claim(found.user_id))]);
      }
      // One transaction: the new person, their sign-in and their name, or none of it (two callbacks at once can't make two
      // accounts). A random starter name that is already taken is tried again with another number.
      for (let i = 0; i < 6 && !(await findOwner()); i++) {
        const starter = starterName();
        try {
          await env.DB.batch([
            env.DB.prepare("INSERT INTO users (name, created_at) VALUES (?, ?)").bind(starter, now()),
            // last_insert_rowid() is the new user's id only right after the users row; the sign-in then finds it by name.
            env.DB.prepare("INSERT INTO names (key, user_id) VALUES (?, last_insert_rowid())").bind(nameKey(starter)),
            env.DB.prepare("INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?, ?, (SELECT user_id FROM names WHERE key = ?), ?)").bind(name, subject, nameKey(starter), now()),
          ]);
        } catch (e) {
          // The other callback made it, or the starter name was taken; anything else is a real error.
          if (!/UNIQUE constraint failed/i.test(String(e?.message || e))) throw e;
        }
      }
      found = await findOwner();
      if (!found) return redirect("/?n=failed", [clearState]);
      const kept = await claim(found.user_id);
      if (merged) return redirect("/?n=joined", [clearState, await startSession(env, req, kept)]);
      return redirect("/account?welcome=1", [clearState, await startSession(env, req, found.user_id)]);
    }
    const kept = await claim(found.user_id);
    return redirect(merged ? "/?n=joined" : "/", [clearState, await startSession(env, req, kept)]);
  }

  // Everything below needs a signed-in person.
  const SIGNED_IN = ["/account", "/account/name", "/account/delete", "/signout", "/vote", "/ideas", "/admin", "/admin/decide", "/admin/close", "/admin/rename"];
  if (!SIGNED_IN.includes(path)) return notFound(user);
  if (!user) return redirect("/signin");

  if (path === "/account" && method === "GET") {
    const linked = (await env.DB.prepare("SELECT provider FROM identities WHERE user_id = ? ORDER BY created_at").bind(user.id).all()).results.map(r => r.provider);
    const unlinked = enabledProviders(env).filter(p => !linked.includes(p)).map(p => PROVIDERS[p].label);
    const ideas = (await env.DB.prepare("SELECT title, status, reason FROM ideas WHERE user_id = ? ORDER BY created_at DESC LIMIT 50").bind(user.id).all()).results;
    // Only the owner gets the dashboard, and only counts.
    const week = now() - 7 * DAY;
    const dash = user.admin ? await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM ideas WHERE status = 'pending') AS pending,
      (SELECT COUNT(*) FROM ideas WHERE status = 'approved') AS shown,
      (SELECT COUNT(*) FROM ideas WHERE status = 'rejected') AS hidden,
      (SELECT COUNT(*) FROM users) AS people,
      (SELECT COUNT(*) FROM users WHERE created_at > ?1) AS peopleWeek,
      (SELECT COUNT(*) FROM votes) AS votes,
      (SELECT COUNT(*) FROM votes WHERE updated_at > ?1) AS votesWeek`).bind(week).first() : null;
    return html(V.page({ title: "Your account", user, notice, body: V.account({ ideas, dash, user, linked: linked.map(p => PROVIDERS[p]?.label || (p === "dev" ? "Test account" : p)), unlinked, csrf: user.csrf, welcome: url.searchParams.get("welcome") === "1" }) }));
  }

  if (path === "/account/name" && method === "POST") {
    const name = clean((await req.formData()).get("name"), 40).replace(/\s+/g, " ");
    // Reserved as the whole name or a whole word, after folding look-alike letters.
    const words = fold(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean), joined = words.join("");
    // "admin" in the name, in any spelling, is only for the owner's accounts (owner, 20 December 2026, 20:41): accents,
    // look-alike letters, digits for letters, "rn" for "m", spelled out with spaces or dots, or written in Russian,
    // Ukrainian, Hebrew or Arabic. Each word is checked on its own (so "Ahmad Mina" is fine), runs of 1-2 letter pieces
    // together (so "a d m i n" isn't). A word that contains it, like "badminton", is refused too.
    const ADMIN_WORDS = ["админ", "адмін", "אדמין", "אדמן", "ادمن", "أدمن", "إدمن", "ادمين", "أدمين", "مدير"];
    const squash = t => t.normalize("NFD").replace(/\p{M}/gu, "").replace(/[ɑα@4]/g, "a").replace(/[ıιl|!1]/g, "i").replace(/[ԁ]/g, "d")
      .replace(/[ηп]/g, "n").replace(/0/g, "o").replace(/3/g, "e").replace(/5/g, "s").replace(/7/g, "t").replace(/rn/g, "m").replace(/[^a-z]/g, "");
    const pieces = fold(name).split(/[\s._-]+/).filter(Boolean).map(squash);
    const runs = []; let run = "";
    for (const p of pieces) { if (p.length <= 2) run += p; else { if (run) runs.push(run); run = ""; } }
    if (run) runs.push(run);
    const plain = name.normalize("NFKC").toLowerCase().replace(/[\s._-]+/g, "");
    const adminLike = [...pieces, ...runs].some(p => p.includes("admin")) || ADMIN_WORDS.some(w => plain.includes(w));
    if (!NAME_RE.test(name) || nameKey(name).length < 2 || (adminLike && !user.admin)
      || RESERVED.some(r => !(r === "admin" && user.admin) && (joined === r || words.includes(r) || joined.startsWith(r) && r === "smartlama")))
      return html(V.page({ title: "Name", user, body: V.message("Please choose another name", "2 to 24 letters, numbers, spaces, dots, dashes or underscores. Not the name of the site or a staff title like \u201cadmin\u201d, \u201csupport\u201d or \u201cmoderator\u201d.") }), 400);
    try {
      // Freed and taken in one transaction; a name someone else holds makes the whole change fail.
      await env.DB.batch([
        env.DB.prepare("DELETE FROM names WHERE user_id = ?").bind(user.id),
        env.DB.prepare("INSERT INTO names (key, user_id) VALUES (?, ?)").bind(nameKey(name), user.id),
        env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, user.id),
      ]);
    } catch (e) {
      if (!/UNIQUE constraint failed/i.test(String(e?.message || e))) throw e;
      return html(V.page({ title: "Name", user, body: V.message("That name is taken", "Someone on the board already uses this name or one written almost the same way. Please choose another.") + '<p><a href="/account">Choose another name</a></p>' }), 409);
    }
    return redirect("/?n=name");
  }

  if (path === "/signout" && method === "POST") {
    await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(await hmac(env, "session:" + readCookie(req, COOKIE))).run();
    return redirect("/?n=signed-out", [cookie(COOKIE, "", 0)]);
  }

  if (path === "/account/delete" && method === "POST") {
    if ((await req.formData()).get("sure") !== "yes") return redirect("/account");
    await env.DB.batch(deleteAccount(env, user.id));
    return redirect("/?n=deleted", [cookie(COOKIE, "", 0)]);
  }

  if (path === "/vote" && method === "POST") {
    const form = await req.formData();
    const idea = intOf(form.get("idea")), value = String(form.get("value") || "");
    const ok = idea && (await env.DB.prepare("SELECT 1 FROM ideas WHERE id = ? AND status = 'approved'").bind(idea).first());
    if (ok) {
      if (value === "none") await env.DB.prepare("DELETE FROM votes WHERE user_id = ? AND idea_id = ?").bind(user.id, idea).run();
      else if (Object.hasOwn(VOTE, value))
        await env.DB.prepare(`INSERT INTO votes (user_id, idea_id, value, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT (user_id, idea_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at WHERE votes.value <> excluded.value`).bind(user.id, idea, VOTE[value], now()).run();
    }
    return redirect("/" + (ok ? "#idea-" + idea : ""));
  }

  if (path === "/ideas" && method === "POST") {
    const form = await req.formData();
    const title = clean(form.get("title"), 80).replace(/\s+/g, " ");
    const body = clean(form.get("body"), 1000);
    if (title.length < 3 || body.length < 10) return html(V.page({ title: "Idea", user, body: V.message("A little more, please", "Give your idea a title of at least 3 characters and at least 10 characters of text.") }), 400);
    if (!(await turnstileOk(env, form, req))) return redirect("/?n=check");
    // One statement, so ideas sent at the same moment can't get past the limits.
    const t = now();
    const r = await env.DB.prepare(`INSERT INTO ideas (user_id, title, body, status, created_at)
      SELECT ?, ?, ?, 'pending', ? WHERE (SELECT COUNT(*) FROM ideas WHERE user_id = ? AND status = 'pending') < ?
        AND (SELECT COUNT(*) FROM ideas WHERE user_id = ? AND created_at > ?) < ?`)
      .bind(user.id, title, body, t, user.id, MAX_WAITING, user.id, t - DAY, MAX_PER_DAY).run();
    if (!r.meta.changes) {
      const w = await env.DB.prepare("SELECT COUNT(*) AS n FROM ideas WHERE user_id = ? AND status = 'pending'").bind(user.id).first();
      return redirect(w.n >= MAX_WAITING ? "/?n=busy-waiting" : "/?n=busy-day");
    }
    return redirect("/?n=sent");
  }

  if (!user.admin) return notFound(user);

  if (path === "/admin" && method === "GET") {
    const list = status => env.DB.prepare(`SELECT i.*, u.name FROM ideas i LEFT JOIN users u ON u.id = i.user_id WHERE i.status = ?
      ORDER BY COALESCE(i.decided_at, i.created_at) DESC LIMIT 100`).bind(status).all().then(r => r.results);
    const [pending, shown, hidden] = await Promise.all([list("pending"), list("approved"), list("rejected")]);
    return html(V.page({ title: "Ideas waiting", user, notice, body: V.admin({ pending, shown, hidden, csrf: user.csrf, me: user.id }) }));
  }

  if (path === "/admin/decide" && method === "POST") {
    const form = await req.formData();
    const idea = intOf(form.get("idea")), seen = String(form.get("seen") ?? "");
    const to = form.get("approve") ? "approved" : form.get("to") === "rejected" ? "rejected" : "";
    const why = String(form.get("why") || "");
    if (!idea) return redirect("/admin");
    if (to === "approved") {
      // The name goes public only as the owner saw it on the page.
      const r = await env.DB.prepare(`UPDATE ideas SET status = 'approved', decided_at = ?, reason = NULL, author = CASE WHEN user_id IS NULL THEN author ELSE ? END
        WHERE id = ? AND status IN ('pending', 'rejected') AND (user_id IS NULL OR (SELECT name FROM users WHERE id = ideas.user_id) = ?)`).bind(now(), seen, idea, seen).run();
      if (!r.meta.changes) {
        const now_ = await env.DB.prepare("SELECT status FROM ideas WHERE id = ?").bind(idea).first();
        return redirect(now_?.status === "approved" ? "/admin" : "/admin?n=changed");
      }
    } else if (to === "rejected" && Object.hasOwn(V.REASONS, why))
      await env.DB.prepare("UPDATE ideas SET status = 'rejected', reason = ?, decided_at = ? WHERE id = ?").bind(why, now(), idea).run();
    return redirect("/admin");
  }

  // Closing an account for breaking the community rules: its sign-in codes are kept so it can't sign up again, then
  // the account is deleted as if the person had deleted it. The owner can't close their own account here.
  if (path === "/admin/close" && method === "POST") {
    const form = await req.formData();
    const idea = intOf(form.get("idea"));
    const row = idea && form.get("sure") === "yes" && (await env.DB.prepare("SELECT user_id FROM ideas WHERE id = ?").bind(idea).first());
    if (!row?.user_id || row.user_id === user.id) return redirect("/admin");
    const done = await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO closed_signins (provider, subject, closed_at) SELECT provider, subject, ? FROM identities WHERE user_id = ?").bind(now(), row.user_id),
      env.DB.prepare("INSERT OR IGNORE INTO closed_emails (code, closed_at) SELECT code, ? FROM emails WHERE user_id = ?").bind(now(), row.user_id),
      ...deleteAccount(env, row.user_id),
    ]);
    return redirect(done.at(-1).meta.changes ? "/admin?n=account-closed" : "/admin?n=changed");
  }

  // Resetting a name that breaks the community rules: the person gets a random starter name, which also replaces the
  // name on their ideas already on the board. They can choose a new name on their account page.
  if (path === "/admin/rename" && method === "POST") {
    const idea = intOf((await req.formData()).get("idea"));
    const row = idea && (await env.DB.prepare("SELECT user_id FROM ideas WHERE id = ?").bind(idea).first());
    if (!row?.user_id || row.user_id === user.id) return redirect("/admin");
    for (let i = 0; i < 6; i++) {
      const starter = starterName();
      try {
        await env.DB.batch([
          env.DB.prepare("DELETE FROM names WHERE user_id = ?").bind(row.user_id),
          env.DB.prepare("INSERT INTO names (key, user_id) VALUES (?, ?)").bind(nameKey(starter), row.user_id),
          env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(starter, row.user_id),
          env.DB.prepare("UPDATE ideas SET author = ? WHERE user_id = ? AND status = 'approved'").bind(starter, row.user_id),
        ]);
        return redirect("/admin?n=name-reset");
      } catch (e) {
        // The starter name was taken: try another number.
        if (!/UNIQUE constraint failed/i.test(String(e?.message || e))) throw e;
      }
    }
    return redirect("/admin?n=name-busy");
  }

  return notFound(user);
}

// Clips are served in parts (HTTP Range), which Safari on iPhone needs to play a video. The static asset server
// answers a Range request with the whole file, so requests for /images/*.mp4 come here first (wrangler.jsonc).
async function clip(req, env) {
  const url = new URL(req.url);
  if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const file = await env.ASSETS.fetch(new Request(url.origin + url.pathname));
  if (!file.ok) return file;
  const all = new Uint8Array(await file.arrayBuffer()), size = all.length, etag = file.headers.get("ETag");
  const headers = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff", ...(etag ? { ETag: etag } : {}) };
  const whole = () => new Response(req.method === "HEAD" ? null : all, { headers: { ...headers, "Content-Length": String(size) } });
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("Range") || "");
  const ifRange = req.headers.get("If-Range");
  // No usable single range, a backwards range, or an If-Range that no longer matches: the whole file (RFC 9110).
  if (!m || (m[1] === "" && m[2] === "") || (m[1] !== "" && m[2] !== "" && Number(m[2]) < Number(m[1])) || (ifRange && ifRange !== etag)) return whole();
  let start, end;
  if (m[1] === "") { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || start > end) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
  return new Response(req.method === "HEAD" ? null : all.subarray(start, end + 1), { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
}

export default {
  async fetch(req, env) {
    if (/^\/images\/[\w.-]+\.mp4$/.test(new URL(req.url).pathname)) {
      try { return await clip(req, env); } catch (e) { console.log("clip error", String(e?.message || e)); return new Response("Please try again in a moment.", { status: 500, headers: SECURITY }); }
    }
    if (!env.HASH_KEY || env.HASH_KEY.length < 32) return new Response("The board is not set up yet.", { status: 503, headers: SECURITY });
    try {
      return await handle(req, env);
    } catch (e) {
      console.log("error", String(e?.stack || e));
      return html(V.page({ title: "Error", user: null, body: V.message("Something went wrong", "Please try again in a moment.") }), 500);
    }
  },
};
