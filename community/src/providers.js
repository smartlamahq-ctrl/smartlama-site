// Sign-in providers (OAuth 2.0 / OpenID Connect). The provider's account ID and, when the provider says it is verified,
// the email address are used; both are hashed before storage and the address itself is never kept (owner, 20 December
// 2026, 20:37 and 20:39: the same verified email opens the same account).
// Codes are exchanged server to server over TLS, so an ID token from the token endpoint is trusted without a signature
// check (OpenID Connect Core 3.1.3.7); its audience is still checked.

// Discord asks API clients to name themselves.
const UA = "SmartLamaCommunity (https://community.smartlama.app, 1)";
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const jwtPayload = token => JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));

export const PROVIDERS = {
  google: {
    label: "Google",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "openid email",
    pkce: true,
    async subject(tokens, env) {
      const p = jwtPayload(tokens.id_token);
      if (p.aud !== env.GOOGLE_CLIENT_ID) throw new Error("Google: wrong audience");
      if (!(p.exp * 1000 > Date.now())) throw new Error("Google: expired token");
      if (!["https://accounts.google.com", "accounts.google.com"].includes(p.iss)) throw new Error("Google: wrong issuer");
      // Google vouches for an address only for Gmail accounts or Google Workspace domains (hd); other addresses on a
      // Google account are not used.
      const gmail = /@(gmail|googlemail)\.com$/i.test(String(p.email || ""));
      return { id: String(p.sub), email: p.email_verified === true && (gmail || p.hd) ? p.email : null };
    },
  },
  microsoft: {
    label: "Microsoft",
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scope: "openid email",
    pkce: true,
    async subject(tokens, env) {
      const p = jwtPayload(tokens.id_token);
      if (p.aud !== env.MICROSOFT_CLIENT_ID) throw new Error("Microsoft: wrong audience");
      if (p.iss !== "https://login.microsoftonline.com/" + p.tid + "/v2.0" || !/^[0-9a-f-]{36}$/.test(String(p.tid))) throw new Error("Microsoft: wrong issuer");
      if (!(p.exp * 1000 > Date.now())) throw new Error("Microsoft: expired token");
      // sub is unique per app; tid keeps tenants apart. Only personal Microsoft accounts (the consumer tenant) have an
      // email Microsoft has checked; a work or school directory can set any address, so those emails are not used.
      const personal = p.tid === "9188040d-6c67-4c5b-b112-36a304b66dad";
      return { id: String(p.tid) + ":" + String(p.sub), email: personal ? p.email : null };
    },
  },
  discord: {
    label: "Discord",
    authorize: "https://discord.com/oauth2/authorize",
    token: "https://discord.com/api/oauth2/token",
    scope: "identify email",
    pkce: true,
    async subject(tokens) {
      const r = await fetch("https://discord.com/api/users/@me", { headers: { Authorization: "Bearer " + tokens.access_token, "User-Agent": UA } });
      if (!r.ok) throw new Error("Discord: profile " + r.status);
      const u = await r.json();
      return { id: String(u.id), email: u.verified === true ? u.email : null };
    },
  },
  facebook: {
    label: "Facebook",
    authorize: env => "https://www.facebook.com/" + env.FACEBOOK_API_VERSION + "/dialog/oauth",
    token: env => "https://graph.facebook.com/" + env.FACEBOOK_API_VERSION + "/oauth/access_token",
    scope: "public_profile,email",
    pkce: false,
    async subject(tokens, env) {
      // appsecret_proof ties the call to this app's secret.
      const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.FACEBOOK_CLIENT_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const proof = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(tokens.access_token)))].map(b => b.toString(16).padStart(2, "0")).join("");
      const u = new URL("https://graph.facebook.com/" + env.FACEBOOK_API_VERSION + "/me");
      u.search = new URLSearchParams({ fields: "id,email", access_token: tokens.access_token, appsecret_proof: proof });
      const r = await fetch(u);
      if (!r.ok) throw new Error("Facebook: profile " + r.status);
      const me = await r.json();
      return { id: String(me.id), email: me.email || null };   // Facebook only returns a confirmed address
    },
  },
};

const idOf = (name, env) => env[name.toUpperCase() + "_CLIENT_ID"];
const secretOf = (name, env) => env[name.toUpperCase() + "_CLIENT_SECRET"];
const at = (v, env) => (typeof v === "function" ? v(env) : v);

// Providers with both a client ID and a secret set.
export const enabledProviders = env => Object.keys(PROVIDERS).filter(n => idOf(n, env) && secretOf(n, env) && (n !== "facebook" || /^v\d+\.\d+$/.test(env.FACEBOOK_API_VERSION || "")));

// One spelling per address: trimmed and lower-cased; anything that doesn't look like an address is dropped.
// Gmail ignores dots and anything after "+" in the name part, so those spellings are one inbox and one code.
export const normalEmail = e => {
  let v = typeof e === "string" ? e.trim().toLowerCase() : "";
  if (!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254)) return null;
  const [local, domain] = [v.slice(0, v.lastIndexOf("@")), v.slice(v.lastIndexOf("@") + 1)];
  if (domain === "gmail.com" || domain === "googlemail.com") v = local.split("+")[0].replace(/\./g, "") + "@gmail.com";
  return v;
};

export function randomToken(bytes = 32) { return b64url(crypto.getRandomValues(new Uint8Array(bytes))); }

export async function authorizeUrl(name, env, state, verifier) {
  const p = PROVIDERS[name];
  const u = new URL(at(p.authorize, env));
  const q = { client_id: idOf(name, env), redirect_uri: env.SITE_ORIGIN + "/auth/" + name + "/callback", response_type: "code", scope: p.scope, state };
  if (p.pkce) Object.assign(q, { code_challenge: b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))), code_challenge_method: "S256" });
  if (name === "google" || name === "microsoft") q.prompt = "select_account";
  u.search = new URLSearchParams(q);
  return u.toString();
}

// Exchanges the code and returns { id, email }: the provider's account ID and a verified email address or null (neither
// hashed yet; the caller hashes both at once and keeps neither as text).
export async function accountId(name, env, code, verifier) {
  const p = PROVIDERS[name];
  const form = { client_id: idOf(name, env), client_secret: secretOf(name, env), code, grant_type: "authorization_code", redirect_uri: env.SITE_ORIGIN + "/auth/" + name + "/callback" };
  if (p.pkce) form.code_verifier = verifier;
  const r = await fetch(at(p.token, env), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": UA }, body: new URLSearchParams(form) });
  if (!r.ok) throw new Error(p.label + ": token " + r.status);
  const tokens = await r.json();
  const { id, email } = await p.subject(tokens, env);
  if (!id || id === "undefined") throw new Error(p.label + ": no account ID");
  return { id, email: normalEmail(email) };
}
