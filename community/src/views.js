// Server-rendered pages. Every value from people or the database goes through esc().

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const VOTES = [["good", 1, "Good"], ["neutral", 0, "Neutral"], ["bad", -1, "Bad"]];
export const REASONS = { rules: "It didn't fit the community rules.", duplicate: "A similar idea is already on the board.", topic: "It isn't about Pond Weather." };
// The suggestion box: an email to Smart Lama, for people who'd rather not sign in or have something that isn't an idea for
// the board. The subject starts with "Suggestion box" so these mails are easy to find. Addresses are wrapped in email_off:
// Cloudflare's email obfuscation would otherwise add a script that the page's security headers block.
const CONTACT = "hello@smartlama.app";
const SUGGEST = `mailto:${CONTACT}?subject=${encodeURIComponent("Suggestion box: a ribbit from the pond")}&amp;body=${encodeURIComponent("Hi Smart Lama,\n\nMy suggestion:\n\n")}`;
const mail = (href, text, cls = "") => `<!--email_off--><a${cls ? ` class="${cls}"` : ""} href="${href}">${text}</a><!--/email_off-->`;
const date = ms => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function page({ title, user, body, notice, turnstile }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title === "Ideas" ? "" : esc(title) + " · "}Pond Weather ideas</title>
<meta name="description" content="Ideas for Pond Weather: share yours and vote on others.">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Smart Lama">
<meta property="og:title" content="Pond Weather ideas">
<meta property="og:description" content="Ideas for Pond Weather: share yours and vote on others.">
<meta property="og:url" content="https://community.smartlama.app/">
<meta property="og:image" content="https://smartlama.app/images/share-1200x630.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A llama in glasses working on a laptop beside a mountain lake, with the Smart Lama logo">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css?v=7">
${turnstile ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ""}
${body.includes("<video ") ? '<script src="/clip.js?v=1" defer></script>' : ""}
</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
<header class="top">
  <a class="home" href="https://smartlama.app/" aria-label="Smart Lama home"><img src="/images/avatar-96.webp" width="40" height="40" alt="">Smart Lama</a>
  <nav>${user ? `<a href="/account">Account</a>` : `<a href="/signin">Sign in</a>`}</nav>
</header>
<p class="suggest">${mail(SUGGEST, '<span class="box" aria-hidden="true">📮</span> <strong>Suggestion box</strong><span class="more">: drop us a note by email, no sign-in needed</span>')}</p>
<main id="main" tabindex="-1">
<p class="board"><a class="brand" href="/">Pond Weather ideas</a></p>
${notice ? `<p class="notice" role="status">${esc(notice)}</p>` : ""}
${body}
</main>
<footer class="foot">
  <p><a href="https://smartlama.app/">Smart Lama</a> · <a href="https://pond-weather.smartlama.app/">Open Pond Weather</a> · <a href="/rules">Community rules</a> · <a href="/privacy">Community privacy</a></p>
  <p>Contact: ${mail("mailto:" + CONTACT, CONTACT)}</p>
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

// An idea's pictures: still images, or a short clip that plays only when the person presses play (no autoplay, no sound).
const size = i => i.w ? ` width="${Number(i.w)}" height="${Number(i.h)}"` : "";
const media = i => i.video
  ? `<div class="clip"><video controls muted playsinline loop preload="none" poster="${esc(i.poster)}"${size(i)} aria-label="${esc(i.alt)}"><source src="${esc(i.video)}" type="video/mp4"></video></div>`
  : `<img src="${esc(i.src)}" alt="${esc(i.alt)}"${size(i)} loading="lazy">`;

function ideaCard(idea, user, mine, csrf) {
  const images = idea.images ? JSON.parse(idea.images) : [];
  return `<article class="idea" id="idea-${idea.id}">
<h2>${esc(idea.title)}</h2>
<p class="meta">${esc(idea.author || "A Pond Weather friend")} · ${date(idea.decided_at || idea.created_at)}</p>
<p class="text">${esc(idea.body)}</p>
${images.map(media).join("")}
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
<p class="hint">By sending, you agree to the <a href="/rules">community rules</a>. Smart Lama reads every idea before it shows here, with your name “${esc(user.name)}”. Please don't add personal details.</p>
<button class="primary">Send idea</button>
</form></details>`
    : `<p class="intro-cta"><a class="button primary" href="/signin">Sign in to share and vote</a></p>`;
  return `<section class="intro">
<h1>What would make Pond Weather better?</h1>
<p>Share an idea, and vote good, neutral or bad on the others. Choose your vote again to remove it.</p>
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
<p>${link ? "Connect another account, then you can sign in with either one. If that account already has votes here, they join yours (the newer vote counts)." : "Use an account you already have. No new password. If your accounts share a verified email, they open the same board account. The board never stores your email address."}</p>
${providers.length ? `<ul class="providers">${providers.map(p => `<li>${button(p)}</li>`).join("")}</ul>` : `<p>${link ? "All sign-ins are already connected." : "Sign-in isn't open yet. Please come back soon."}</p>`}
<p class="hint">By signing in, you agree to the <a href="/privacy">Privacy notice</a> and the <a href="/rules">Community rules</a>. You must be at least 13, or older if your country says so.</p>
${link ? '<p class="back"><a href="/account">Back to your account</a></p>' : '<p class="back"><a href="/">Back to the ideas</a></p>'}
</section>`;
}

function myIdeas(ideas) {
  if (!ideas.length) return "";
  const state = i => i.status === "approved" ? "On the board" : i.status === "pending" ? "Waiting for Smart Lama to read it" : "Not shown. " + (REASONS[i.reason] || "");
  return `<h2>Your ideas</h2><ul class="mine">${ideas.map(i => `<li><strong>${esc(i.title)}</strong><br><span class="hint">${esc(state(i))}</span></li>`).join("")}</ul>`;
}

// The owner's dashboard on their own account page: counts only, nothing about any one person.
function dashboard(d) {
  const n = v => Number(v) || 0;
  return `<section class="dash" aria-labelledby="dash-h">
<h2 id="dash-h">Admin dashboard</h2>
<dl>
<div><dt>Ideas waiting</dt><dd>${n(d.pending)}</dd></div>
<div><dt>Ideas</dt><dd>${n(d.shown)} shown · ${n(d.hidden)} not shown</dd></div>
<div><dt>People</dt><dd>${n(d.people)} · ${n(d.peopleWeek)} new this week</dd></div>
<div><dt>Votes</dt><dd>${n(d.votes)} · ${n(d.votesWeek)} this week</dd></div>
</dl>
<p><a class="button primary" href="/admin">Review ideas</a></p>
</section>`;
}

export function account({ user, linked, unlinked, csrf, welcome, ideas = [], dash = null }) {
  return `<section class="panel">
<h1>${welcome ? "Welcome!" : "Your board account"}</h1>
${!welcome && dash ? dashboard(dash) : ""}
${welcome ? "<p>Choose the name that shows on ideas you share. It doesn't have to be your real name.</p>" : ""}
<form method="post" action="/account/name">
<input type="hidden" name="csrf" value="${esc(csrf)}">
<label>Display name <input name="name" required minlength="2" maxlength="24" value="${esc(user.name)}" pattern="[\\p{L}\\p{M}\\p{N} ._\\-]{2,24}" aria-describedby="name-hint"></label>
<p class="hint" id="name-hint">Each name is used by one person only. Keep it friendly, and not someone else's name.</p>
<button class="primary">${welcome ? "Save and go to the ideas" : "Save name"}</button>
</form>
${welcome ? "" : `${myIdeas(ideas)}
<h2>Sign-ins</h2>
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

export function admin({ pending, shown, hidden, csrf, me }) {
  // `seen` carries the name the owner sees; approval goes through only if it is still the person's name.
  const row = (i, shownName, actions) => `<article class="idea"><h2>${esc(i.title)}</h2><p class="meta">${esc(shownName || "No name")} · ${date(i.created_at)} · #${i.id}</p><p class="text">${esc(i.body)}</p>
<form method="post" action="/admin/decide" class="row"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="idea" value="${i.id}"><input type="hidden" name="seen" value="${esc(i.user_id ? i.name : "")}">${actions}</form>${rename(i)}${close(i)}</article>`;
  // Reset a name that breaks the rules (not shown for the owner's own ideas).
  const rename = i => i.user_id && i.user_id !== me ? `<form method="post" action="/admin/rename" class="row close"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="idea" value="${i.id}">
<span class="hint">Name breaks the rules?</span><button class="outline">Reset name<span class="sr-only"> of ${esc(i.name)}</span></button></form>` : "";
  const close = i => i.user_id ? `<form method="post" action="/admin/close" class="row close"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="idea" value="${i.id}">
<label class="check"><input type="checkbox" name="sure" value="yes" required> Close this person's account (they can't sign up again)</label><button class="danger">Close account</button></form>` : "";
  // The person sees the reason on their account page.
  const reject = label => `<button name="why" value="rules" class="danger">${label}: rules</button><button name="why" value="duplicate" class="danger">${label}: already suggested</button><button name="why" value="topic" class="danger">${label}: off topic</button><input type="hidden" name="to" value="rejected">`;
  const approve = label => `<button name="approve" value="1" class="primary">${label}</button>`;
  return `<section class="intro"><h1>Ideas waiting (${pending.length})</h1><p>Approving shows the idea with the name above.</p></section>
${pending.map(i => row(i, i.name, approve("Approve") + reject("Reject"))).join("") || "<p>Nothing waiting.</p>"}
<section class="intro"><h2>On the board (${shown.length})</h2></section>
${shown.map(i => row(i, i.author, reject("Hide"))).join("")}
<section class="intro"><h2>Rejected or hidden (${hidden.length})</h2></section>
${hidden.map(i => row(i, i.user_id ? i.name : i.author, approve("Show again"))).join("")}`;
}

export function privacy() {
  return `<section class="panel prose">
<h1>Privacy</h1>
<p>The Pond Weather community board (community.smartlama.app) is run by Smart Lama, the name under which one individual publishes free apps. Smart Lama is the data controller (the one who decides how your data is used); contact: ${mail("mailto:" + CONTACT, CONTACT)}. You can read the board without an account; signing in is only needed to vote or send ideas. This page says what the board keeps and why.</p>

<h2 id="keeps">What the board keeps</h2>
<ul>
<li><strong>Your display name</strong>, which you choose. It shows on ideas of yours that Smart Lama has approved; an approved idea keeps the name you had when it was approved, except when Smart Lama resets a name that breaks the community rules: then a starter name replaces it on your approved ideas too.</li>
<li><strong>A scrambled code for each sign-in</strong> you use (Google or Discord), made from that account's ID with a secret key. Without the board's secret key it can't be read back as your account ID, but it lets the board recognise you next time. If you add more than one sign-in, the board knows they belong to one person.</li>
<li><strong>A scrambled code of your email address</strong>, made the same way with the secret key. It lets Google and Discord sign-ins with the same verified email open one account. The address itself is never stored.</li>
<li><strong>Your ideas and your votes</strong>, and when you joined, voted or sent an idea. Ideas Smart Lama doesn't show stay with your account until you delete it. Vote totals are public; who voted what is not shown to anyone.</li>
<li><strong>One cookie</strong> that keeps you signed in for up to 30 days. It is needed for signing in, so there is no cookie banner. No ads, no tracking, no analytics.</li>
</ul>

<h2 id="signin">Signing in</h2>
<p>To sign you in, the board asks each service for your account ID and your email address. The Discord sign-in screen says the board may also receive your username and avatar; the board keeps none of that. It uses the email only to make its scrambled code, and joins accounts only when the service says the email is verified. It never stores or shows your email address.</p>

<h2 id="why">Why</h2>
<p>To run the board: sign you in, keep one vote per person, show ideas you send, and stop spam and abuse; and to read and answer mail you send us and consider the ideas in it. Nothing is sold or used for advertising, and no automated decisions with legal or similarly significant effects are made about you. Where data-protection law such as the GDPR applies to you, the legal basis is providing the board you asked to use (article 6(1)(b)) and, for stopping abuse and for your mail, Smart Lama's legitimate interest in keeping the board safe, answering you and improving its apps (article 6(1)(f)).</p>

<h2 id="others">Who else handles data</h2>
<p>Cloudflare hosts the board and its database. It processes technical data such as your IP address to deliver the pages and protect them. Cloudflare may process data in the United States and other countries under its data processing terms. Google and Discord handle the sign-in step under their own privacy policies.</p>

<h2 id="how-long">How long</h2>
<p>Account data: until you delete your account. Deleted data leaves the database at once, and the database's restore copies within 30 days. Codes of accounts closed for breaking the rules are kept so they can't sign up again. Cloudflare keeps short technical logs for a few days. Mail: 12 months after the last message, then we delete it, or sooner if you ask; mail about a data-protection request or an abuse report up to 3 years (see Writing to us).</p>

<h2 id="ideas">Sharing ideas</h2>
<p>Ideas show publicly with your display name once Smart Lama approves them. What you may post, and how Smart Lama may use your ideas, is in the <a href="/rules">Community rules</a>. If we close an account for breaking the community rules, we keep its scrambled sign-in and email codes so it can't sign up again.</p>

<h2 id="rights">Your choices and rights</h2>
<p>On your account page you can change your name, add sign-ins, sign out, or delete your account. You can also ask for a copy of your data, a correction, removal of an idea of yours from the board, or object to uses based on our legitimate interest, by writing to the address below. We may ask you to sign in to confirm it's you. You may also complain to your local data protection authority.</p>

<h2 id="delete">Delete your data</h2>
<ol>
<li>Sign in at community.smartlama.app with any of your sign-ins.</li>
<li>Open <strong>Account</strong> at the top.</li>
<li>Under <strong>Delete your account</strong>, tick the box and press <strong>Delete my account</strong>.</li>
</ol>
<p>This removes your name, sign-ins, votes and ideas that are still waiting, and can't be undone. Ideas already on the board stay, without your name, unless you ask us to remove them. If you can't sign in, write to the address below. You can also remove the board from the connected apps in your Google or Discord settings.</p>

<h2 id="age">Age</h2>
<p>You must be at least 13 to sign in, or older if your country sets a higher age. If we learn that someone under that age has an account, we delete it.</p>

<h2 id="mail">Writing to us</h2>
<p>Mail to the suggestion box or to the address below is forwarded by Cloudflare Email Routing to a Gmail inbox that Smart Lama reads. Google runs Gmail and handles the mail under its own privacy policy, as a separate controller. We use your email address only to answer you, and your message to answer you and to consider the ideas in it. We keep your mail for 12 months after the last message, then delete it; you can ask us to delete it sooner (we keep only a short note that you asked). If your idea becomes part of an app, the idea may stay without your address. Mail about a data-protection request or an abuse report may be kept for up to 3 years in case of a dispute. Cloudflare and Google may process mail in the United States and other countries under their own terms and safeguards. Your mail isn't added to the board, and ideas you send by mail are treated as described in the <a href="/rules#ideas">Community rules</a>.</p>

<h2 id="contact">Questions</h2>
<p>${mail("mailto:" + CONTACT, CONTACT)}</p>
<p class="hint">Last updated: 20 December 2026</p>
<p class="back"><a href="/">Back to the ideas</a></p>
</section>`;
}

export function rules() {
  return `<section class="panel prose">
<h1>Community rules</h1>
<p><strong>Be cool, be kind.</strong> Everyone can read the board. Sign in to share ideas and vote.</p>
<ol>
<li><strong>Be kind.</strong> No insults, bullying, hate or threats.</li>
<li><strong>Keep it clean.</strong> No swearing, adult content, or anything violent or illegal.</li>
<li><strong>Stay on topic.</strong> Ideas for Pond Weather. No ads, spam or selling.</li>
<li><strong>Keep it private.</strong> No personal details, yours or anyone else's.</li>
<li><strong>Share only what's yours</strong> to share.</li>
<li><strong>One person, one voice.</strong> Don't use extra accounts to vote more.</li>
<li><strong>Pick a fair name.</strong> Your display name follows these rules too: nothing rude, no one else's name, nothing that looks like Smart Lama staff, and no personal details like a phone number.</li>
</ol>
<h2 id="broken">If a rule is broken</h2>
<p>Smart Lama reads every idea before it shows. We may remove posts that break these rules. If a name breaks them, we may replace it with a starter name, also on your ideas; you can then choose a new one. If you think we got something wrong, write to us. For serious or repeated cases we close the account, and it can't sign up again. To report something: ${mail("mailto:" + CONTACT, CONTACT)}</p>
<h2 id="ideas">Your ideas</h2>
<p>Sharing an idea is a gift to Pond Weather. It isn't confidential, and Smart Lama may use it, change it or build it into Pond Weather or other Smart Lama apps, without payment or credit. We may already be working on something similar. The same goes for ideas you send to the suggestion box.</p>
<p class="hint">Last updated: 20 December 2026 · <a href="/privacy">Privacy</a></p>
<p class="back"><a href="/">Back to the ideas</a></p>
</section>`;
}

export function message(title, text) {
  return `<section class="panel"><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/">Back to the ideas</a></p></section>`;
}
