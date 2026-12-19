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
<a class="skip" href="#main">Skip to the content</a>
<header class="top">
  <a class="brand" href="/">Pond Weather community</a>
  <nav>${user ? `<a href="/account">Account</a>` : `<a href="/signin">Sign in</a>`}</nav>
</header>
<main id="main" tabindex="-1">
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
  return `<form class="votes" method="post" action="/vote" role="group" aria-label="Your vote on: ${esc(idea.title)}">
<input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="idea" value="${idea.id}">
${VOTES.map(([k, v, label]) => {
    const on = mine === v;
    return `<button name="value" value="${on ? "none" : k}" class="vote ${k}${on ? " on" : ""}" aria-pressed="${on}">${label} <span class="n">${idea[k] ?? 0}</span></button>`;
  }).join("")}
</form>`;
}

function counts(idea) {
  return `<p class="votes static">${VOTES.map(([k, , label]) => `<span>${label} ${idea[k] ?? 0}</span>`).join("")}</p>`;
}

function ideaCard(idea, user, mine, csrf) {
  const images = idea.images ? JSON.parse(idea.images) : [];
  return `<article class="idea" id="idea-${idea.id}">
<h2>${esc(idea.title)}</h2>
<p class="meta">${esc(idea.author || "A Pond Weather friend")} · ${date(idea.decided_at || idea.created_at)}</p>
<p class="text">${esc(idea.body)}</p>
${images.map(i => `<img src="${esc(i.src)}" alt="${esc(i.alt)}"${i.w ? ` width="${Number(i.w)}" height="${Number(i.h)}"` : ""} loading="lazy">`).join("")}
${user ? voteForm(idea, mine, csrf) : counts(idea) + `<p class="hint"><a href="/signin">Sign in</a> to vote.</p>`}
</article>`;
}

export function board({ ideas, user, mine, csrf, turnstileKey }) {
  const form = user
    ? `<details class="share"><summary>Share your own idea</summary><form class="new" method="post" action="/ideas">
<input type="hidden" name="csrf" value="${esc(csrf)}">
<label>Title <input name="title" required minlength="3" maxlength="80" autocomplete="off"></label>
<label>Your idea <textarea name="body" required minlength="10" maxlength="1000" rows="5"></textarea></label>
<p class="hint">Up to 1000 characters.</p>
${turnstileKey ? `<div class="cf-turnstile" data-sitekey="${esc(turnstileKey)}"></div>` : ""}
<p class="hint">By sending, you agree to the <a href="/privacy#ideas">board rules</a>. Smart Lama reads every idea before it shows here, with your name “${esc(user.name)}”. Please don't add personal details.</p>
<button class="primary">Send idea</button>
</form></details>`
    : `<p class="intro-cta"><a class="button primary" href="/signin">Sign in to share and vote</a></p>`;
  return `<section class="intro">
<h1>Ideas for Pond Weather</h1>
<p>What would make Pond Weather better for you? Share an idea, and vote good, neutral or bad on the others. Choose your vote again to remove it.</p>
</section>
${form}
<section class="ideas" aria-label="Ideas">
${ideas.length ? ideas.map(i => ideaCard(i, user, mine[i.id], csrf)).join("\n") : "<p>No ideas yet. Be the first!</p>"}
</section>`;
}

export function signin({ providers, link, csrf }) {
  const button = p => link
    ? `<form method="post" action="/auth/${p.id}/start"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="outline wide">Add ${esc(p.label)}</button></form>`
    : `<a class="button outline" href="/auth/${p.id}/start" rel="nofollow">Continue with ${esc(p.label)}</a>`;
  return `<section class="panel">
<h1>${link ? "Add another sign-in" : "Sign in"}</h1>
<p>${link ? "Connect another account, then you can sign in with either one. If that account already has votes here, they join yours (the newer vote counts)." : "Use an account you already have. No new password. The board never receives your email address."}</p>
${providers.length ? `<ul class="providers">${providers.map(p => `<li>${button(p)}</li>`).join("")}</ul>` : `<p>${link ? "All sign-ins are already connected." : "Sign-in isn't open yet. Please come back soon."}</p>`}
<p class="hint">You must be at least 13, or older if your country says so. <a href="/privacy">Privacy and board rules</a>.</p>
${link ? '<p class="back"><a href="/account">Back to your account</a></p>' : ""}
</section>`;
}

export function account({ user, linked, unlinked, csrf, welcome }) {
  return `<section class="panel">
<h1>${welcome ? "Welcome!" : "Your board account"}</h1>
${welcome ? "<p>Choose the name that shows on ideas you share. It doesn't have to be your real name.</p>" : ""}
<form method="post" action="/account/name">
<input type="hidden" name="csrf" value="${esc(csrf)}">
<label>Display name <input name="name" required minlength="2" maxlength="24" value="${esc(user.name)}" pattern="[\\p{L}\\p{M}\\p{N} ._\\-]{2,24}"></label>
<button class="primary">${welcome ? "Save and go to the ideas" : "Save name"}</button>
</form>
${welcome ? "" : `<h2>Sign-ins</h2>
<ul class="linked">${linked.map(p => `<li>${esc(p)}</li>`).join("")}</ul>
${unlinked.length ? `<p><a href="/signin">Add another sign-in</a> (${unlinked.map(esc).join(", ")})</p>` : ""}
<form method="post" action="/signout"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="outline">Sign out</button></form>
<h2>Delete your account</h2>
<form method="post" action="/account/delete">
<input type="hidden" name="csrf" value="${esc(csrf)}">
<label class="check"><input type="checkbox" name="sure" value="yes" required> Delete my account, my votes and ideas that are still waiting. Ideas already on the board stay, without my name. This can't be undone.</label>
<button class="danger">Delete my account</button>
</form>`}
<p class="back"><a href="/">Back to the ideas</a></p>
</section>`;
}

export function admin({ pending, shown, hidden, csrf }) {
  // `seen` carries the name the owner sees; approval goes through only if it is still the person's name.
  const row = (i, shownName, actions) => `<article class="idea"><h2>${esc(i.title)}</h2><p class="meta">${esc(shownName || "No name")} · ${date(i.created_at)} · #${i.id}</p><p class="text">${esc(i.body)}</p>
<form method="post" action="/admin/decide" class="row"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="idea" value="${i.id}"><input type="hidden" name="seen" value="${esc(i.user_id ? i.name : "")}">${actions}</form></article>`;
  const approve = label => `<button name="to" value="approved" class="primary">${label}</button>`;
  return `<section class="intro"><h1>Ideas waiting (${pending.length})</h1><p>Approving shows the idea with the name above.</p></section>
${pending.map(i => row(i, i.name, approve("Approve") + `<button name="to" value="rejected" class="danger">Reject</button>`)).join("") || "<p>Nothing waiting.</p>"}
<section class="intro"><h2>On the board (${shown.length})</h2></section>
${shown.map(i => row(i, i.author, `<button name="to" value="rejected" class="danger">Hide</button>`)).join("")}
<section class="intro"><h2>Rejected or hidden (${hidden.length})</h2></section>
${hidden.map(i => row(i, i.user_id ? i.name : i.author, approve("Show again"))).join("")}`;
}

export function privacy() {
  return `<section class="panel prose">
<h1>Privacy and board rules</h1>
<p>The Pond Weather community board (community.smartlama.app) is run by Smart Lama. This page says what it keeps, why, and the rules for sharing ideas.</p>

<h2 id="keeps">What the board keeps</h2>
<ul>
<li><strong>Your display name</strong>, which you choose. It shows on ideas of yours that Smart Lama has approved; an approved idea keeps the name you had when it was approved.</li>
<li><strong>A scrambled code for each sign-in</strong> you use (Google, Microsoft, Discord or Facebook), made from that account's ID with a secret key. Without the board's secret key it can't be read back as your account ID, but it lets the board recognise you next time. If you add more than one sign-in, the board knows they belong to one person.</li>
<li><strong>Your ideas and your votes</strong>, and when you joined, voted or sent an idea. Ideas Smart Lama doesn't show stay with your account until you delete it. Vote totals are public; who voted what is not shown to anyone.</li>
<li><strong>One cookie</strong> that keeps you signed in for up to 30 days. It is needed for signing in, so there is no cookie banner. No ads, no tracking, no analytics.</li>
</ul>

<h2 id="signin">Signing in</h2>
<p>To sign you in, the board asks each provider for the smallest permission it offers. Some sign-in screens say the board may receive more (Facebook: your name and profile picture; Discord: your username and avatar). The board reads only your account ID and keeps none of the rest. It never receives your email address.</p>

<h2 id="why">Why</h2>
<p>Only to run the board: sign you in, keep one vote per person, show ideas you send, and stop spam and abuse. Nothing is sold or used for advertising. For people in the EU or UK, the legal basis is providing the board you asked to use (GDPR article 6(1)(b)) and, for stopping abuse, Smart Lama's legitimate interest in keeping the board safe (article 6(1)(f)).</p>

<h2 id="others">Who else handles data</h2>
<p>Cloudflare hosts the board and its database. It processes technical data such as your IP address to deliver the pages and protect them. When you send an idea, Cloudflare Turnstile may check that you are a person. Cloudflare may process data in the United States and other countries under its data processing terms. Google, Microsoft, Discord and Facebook handle the sign-in step under their own privacy policies.</p>

<h2 id="how-long">How long</h2>
<p>Until you delete your account. Deleted data leaves the database at once, and the database's restore copies within 30 days. Cloudflare keeps short technical logs for a few days.</p>

<h2 id="ideas">Sharing ideas: the board rules</h2>
<p>Ideas show publicly with your display name once Smart Lama approves them, and they aren't confidential. Don't include personal details (yours or anyone else's), adverts, or anything you don't have the right to share. Smart Lama decides which ideas show, and may hide an idea or close an account that breaks these rules at any time. By sending an idea, you let Smart Lama show it here and use, change or build on it in Pond Weather or other Smart Lama apps, free and without having to credit you. You keep any rights you have in your own words. Smart Lama may already be working on similar ideas. To report an idea, write to the address below.</p>

<h2 id="rights">Your choices and rights</h2>
<p>On your account page you can change your name, add sign-ins, sign out, or delete your account. You can also ask for a copy of your data, a correction, removal of an idea of yours from the board, or object to its use, by writing to the address below. We may ask you to sign in to confirm it's you. You may also complain to your local data protection authority.</p>

<h2 id="delete">Delete your data</h2>
<ol>
<li>Sign in at community.smartlama.app with any of your sign-ins.</li>
<li>Open <strong>Account</strong> at the top.</li>
<li>Under <strong>Delete your account</strong>, tick the box and press <strong>Delete my account</strong>.</li>
</ol>
<p>This removes your name, sign-ins, votes and ideas that are still waiting, and can't be undone. Ideas already on the board stay, without your name, unless you ask us to remove them. If you can't sign in, write to the address below. You can also remove the board from the connected apps in your Google, Microsoft, Discord or Facebook settings.</p>

<h2 id="age">Age</h2>
<p>You must be at least 13 to sign in, or older if your country sets a higher age. If we learn that someone under that age has an account, we delete it.</p>

<h2 id="contact">Questions</h2>
<p><!--email_off--><a href="mailto:hello@smartlama.app">hello@smartlama.app</a><!--/email_off--></p>
<p class="hint">Last updated: 20 December 2026</p>
</section>`;
}

export function message(title, text) {
  return `<section class="panel"><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/">Back to the ideas</a></p></section>`;
}
