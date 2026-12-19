// Server-rendered pages. Every value from people or the database goes through esc().

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const VOTES = [["good", 1, "Good"], ["neutral", 0, "Neutral"], ["bad", -1, "Bad"]];
const date = ms => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function page({ title, user, body, notice, turnstile }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Pond Weather community</title>
<meta name="description" content="Ideas for Pond Weather: share yours and vote on others.">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css?v=1">
${turnstile ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ""}
</head>
<body>
<header class="top">
  <a class="brand" href="/">Pond Weather community</a>
  <nav>${user ? `<a href="/account">${esc(user.name)}</a>` : `<a href="/signin">Sign in</a>`}</nav>
</header>
<main id="main">
${notice ? `<p class="notice" role="status">${esc(notice)}</p>` : ""}
${body}
</main>
<footer class="foot">
  <a href="https://smartlama.app/">Smart Lama</a> · <a href="https://pond-weather.smartlama.app/">Open Pond Weather</a> · <a href="/privacy">Privacy</a>
</footer>
</body>
</html>`;
}

function voteForm(idea, mine, csrf) {
  return `<form class="votes" method="post" action="/vote" aria-label="Your vote">
<input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="idea" value="${idea.id}">
${VOTES.map(([k, v, label]) => {
    const on = mine === v;
    return `<button name="value" value="${on ? "none" : k}" class="vote ${k}${on ? " on" : ""}" aria-pressed="${on}">${label} <span class="n">${idea[k] ?? 0}</span></button>`;
  }).join("")}
</form>`;
}

function counts(idea) {
  return `<p class="votes static">${VOTES.map(([k, , label]) => `<span class="vote ${k}">${label} <span class="n">${idea[k] ?? 0}</span></span>`).join("")}</p>`;
}

function ideaCard(idea, user, mine, csrf) {
  const images = idea.images ? JSON.parse(idea.images) : [];
  return `<article class="idea" id="idea-${idea.id}">
<h2>${esc(idea.title)}</h2>
<p class="meta">${esc(idea.author || "A Pond Weather friend")} · ${date(idea.decided_at || idea.created_at)}</p>
<p class="text">${esc(idea.body)}</p>
${images.map(i => `<img src="${esc(i.src)}" alt="${esc(i.alt)}" loading="lazy">`).join("")}
${user ? voteForm(idea, mine, csrf) : counts(idea) + `<p class="hint"><a href="/signin">Sign in</a> to vote.</p>`}
</article>`;
}

export function board({ ideas, user, mine, csrf, turnstileKey }) {
  const form = user
    ? `<form class="new" method="post" action="/ideas">
<h2>Share an idea</h2>
<input type="hidden" name="csrf" value="${esc(csrf)}">
<label>Title <input name="title" required maxlength="80" autocomplete="off"></label>
<label>Your idea <textarea name="body" required maxlength="1000" rows="5"></textarea></label>
${turnstileKey ? `<div class="cf-turnstile" data-sitekey="${esc(turnstileKey)}"></div>` : ""}
<p class="hint">Smart Lama reads every idea before it shows here, with your name “${esc(user.name)}”. Please don't add personal details.</p>
<button class="primary">Send idea</button>
</form>`
    : `<p class="intro-cta"><a class="button primary" href="/signin">Sign in to share and vote</a></p>`;
  return `<section class="intro">
<h1>Ideas for Pond Weather</h1>
<p>What would make Pond Weather better for you? Share an idea, and vote good, neutral or bad on the others. Tap your vote again to take it back.</p>
</section>
${form}
<section class="ideas" aria-label="Ideas">
${ideas.length ? ideas.map(i => ideaCard(i, user, mine[i.id], csrf)).join("\n") : "<p>No ideas yet. Be the first!</p>"}
</section>`;
}

export function signin({ providers, link }) {
  return `<section class="panel">
<h1>${link ? "Add another sign-in" : "Sign in"}</h1>
<p>${link ? "Connect another account to your board account. Your votes stay one set." : "Use an account you already have. No new password. The board never sees or keeps your email address."}</p>
${providers.length ? `<ul class="providers">${providers.map(p => `<li><a class="button outline" href="/auth/${p.id}/start${link ? "?link=1" : ""}" rel="nofollow">Continue with ${esc(p.label)}</a></li>`).join("")}</ul>` : "<p>Sign-in isn't open yet. Please come back soon.</p>"}
<p class="hint">You must be at least 13, or older if your country says so. <a href="/privacy">What the board keeps</a>.</p>
</section>`;
}

export function account({ user, linked, unlinked, csrf, welcome }) {
  return `<section class="panel">
<h1>${welcome ? "Welcome!" : "Your board account"}</h1>
${welcome ? "<p>Choose the name that shows on ideas you share. It doesn't have to be your real name.</p>" : ""}
<form method="post" action="/account/name">
<input type="hidden" name="csrf" value="${esc(csrf)}">
<label>Display name <input name="name" required minlength="2" maxlength="24" value="${esc(user.name)}" pattern="[\\p{L}\\p{N} ._\\-]{2,24}"></label>
<button class="primary">Save name</button>
</form>
<h2>Sign-ins</h2>
<ul class="linked">${linked.map(p => `<li>${esc(p)}</li>`).join("")}</ul>
${unlinked.length ? `<p><a href="/signin?link=1">Add another sign-in</a> (${unlinked.map(esc).join(", ")})</p>` : ""}
<form method="post" action="/signout"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="outline">Sign out</button></form>
<h2>Delete your account</h2>
<form method="post" action="/account/delete">
<input type="hidden" name="csrf" value="${esc(csrf)}">
<label class="check"><input type="checkbox" name="sure" value="yes" required> Delete my account, my votes and ideas that are still waiting. Ideas already on the board stay, without my name.</label>
<button class="danger">Delete my account</button>
</form>
</section>`;
}

export function admin({ pending, shown, csrf }) {
  const row = (i, actions) => `<article class="idea"><h2>${esc(i.title)}</h2><p class="meta">${esc(i.name || i.author || "")} · ${date(i.created_at)} · #${i.id}</p><p class="text">${esc(i.body)}</p>
<form method="post" action="/admin/decide" class="row"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="idea" value="${i.id}">${actions}</form></article>`;
  return `<section class="intro"><h1>Ideas waiting (${pending.length})</h1></section>
${pending.map(i => row(i, `<button name="to" value="approved" class="primary">Approve</button><button name="to" value="rejected" class="danger">Reject</button>`)).join("") || "<p>Nothing waiting.</p>"}
<section class="intro"><h2>On the board</h2></section>
${shown.map(i => row(i, `<button name="to" value="rejected" class="danger">Hide</button>`)).join("")}`;
}

export function privacy() {
  return `<section class="panel prose">
<h1>What the board keeps</h1>
<p>The Pond Weather community board is run by Smart Lama. It keeps as little as it can:</p>
<ul>
<li><strong>Your display name</strong>, which you choose. It shows on ideas of yours that Smart Lama has approved.</li>
<li><strong>A scrambled code for each sign-in</strong> you use (Google, Microsoft, Discord or Facebook). It is made from that account's ID with a secret key, so it can't be turned back into your account. The board never asks for or keeps your email address, real name or picture.</li>
<li><strong>Your ideas and your votes.</strong> Ideas you send are read by Smart Lama before they show. Vote totals are public; who voted what is not.</li>
<li><strong>One cookie</strong> that keeps you signed in for up to 30 days. No ads, no tracking, no analytics.</li>
</ul>
<p>When you sign in, the provider you choose (Google, Microsoft, Discord or Facebook) handles that step under its own privacy policy. The board runs on Cloudflare.</p>
<p><strong>Your choices:</strong> change your name, add or use any of your sign-ins, sign out, or delete your account at any time from your account page. Deleting removes your name, sign-ins, votes and ideas that are still waiting. Ideas already on the board stay, without your name.</p>
<p>You must be at least 13 to sign in, or older if your country sets a higher age.</p>
<p>Questions: <!--email_off--><a href="mailto:hello@smartlama.app">hello@smartlama.app</a><!--/email_off--></p>
</section>`;
}

export function message(title, text) {
  return `<section class="panel"><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/">Back to the ideas</a></p></section>`;
}
