"""Local smoke test of the community board (SL-006).

Needs `wrangler dev` running on http://localhost:8787 with a fresh local database (schema.sql, then seed.sql) and
community/.dev.vars written by test/devvars.py (the test person "alice" is the owner; a fake Google client).
DEV_LOGIN enables a test sign-in on localhost only; it is never set on the live board.
Usage: python3 community/test/smoke.py
"""
import http.client
import re
import sys
import urllib.parse

HOST, PORT, ORIGIN = "localhost", 8787, "http://localhost:8787"
fails = []


class Person:
    def __init__(self):
        self.cookie = None

    def req(self, method, path, form=None, origin=ORIGIN, csrf=True):
        c = http.client.HTTPConnection(HOST, PORT, timeout=10)
        headers = {}
        if self.cookie:
            headers["Cookie"] = self.cookie
        body = None
        if form is not None:
            if csrf and self.cookie and "csrf" not in form:
                form = {**form, "csrf": self.csrf()}
            body = urllib.parse.urlencode(form)
            headers["Content-Type"] = "application/x-www-form-urlencoded"
            if origin:
                headers["Origin"] = origin
        c.request(method, path, body=body, headers=headers)
        r = c.getresponse()
        text = r.read().decode(errors="replace")
        for sc in r.msg.get_all("Set-Cookie") or []:
            v = sc.split(";")[0]
            if v.startswith("__Host-board="):
                self.cookie = None if v.endswith("=") else v
        return r.status, r.getheader("Location"), text

    def csrf(self):
        _, _, t = self.req("GET", "/account")
        m = re.search(r'name="csrf" value="([^"]+)"', t)
        return m.group(1) if m else ""

    def signin(self, who, link=False, email=None):
        return self.req("GET", f"/auth/dev/callback?as={who}" + ("&link=1" if link else "") + (f"&email={urllib.parse.quote(email)}" if email else ""))


def has(t, label, n):
    """A vote count in either view: buttons (signed in) or plain text (signed out)."""
    return re.search(label + r' (<span class="n">)?' + str(n) + '<', t) is not None


def check(name, ok):
    print(("ok   " if ok else "FAIL ") + name)
    if not ok:
        fails.append(name)


anon = Person()
s, _, t = anon.req("GET", "/")
check("board shows the moon idea to everyone", s == 200 and "Moon phases on the night weather icon" in t and '<a href="/signin">Sign in</a> to vote.' in t)
s, loc, _ = anon.req("GET", "/account")
check("account needs sign-in", s == 303 and loc == "/signin")
s, _, t = anon.req("GET", "/auth/dev/start")
check("test sign-in only on localhost (here: allowed)", s == 303)

alice = Person()
s, loc, _ = alice.signin("alice")
check("new person goes to welcome", s == 303 and loc == "/account?welcome=1" and alice.cookie)
s, loc, _ = alice.req("POST", "/account/name", {"name": "Alice <b>"})
check("bad name refused", s == 400)
s, loc, _ = alice.req("POST", "/account/name", {"name": "Alice A"})
check("name saved", s == 303)
_, _, t = alice.req("GET", "/")
idea = re.search(r'id="idea-(\d+)"', t).group(1)
check("signed-in board shows vote buttons", 'name="value" value="good"' in t)

s, _, _ = alice.req("POST", "/vote", {"idea": idea, "value": "good"}, origin=None)
check("POST without Origin refused", s == 403)
s, _, _ = alice.req("POST", "/vote", {"idea": idea, "value": "good"}, origin="https://evil.example")
check("POST from another site refused", s == 403)
s, _, _ = alice.req("POST", "/vote", {"idea": idea, "value": "good", "csrf": "wrong"})
check("POST with a wrong form token refused", s == 403)

alice.req("POST", "/vote", {"idea": idea, "value": "good"})
_, _, t = alice.req("GET", "/")
check("vote good counted", re.search(r'class="vote good on"[^>]*>Good <span class="n">1<', t) is not None)
alice.req("POST", "/vote", {"idea": idea, "value": "bad"})
_, _, t = alice.req("GET", "/")
check("vote changed to bad", 'class="vote bad on" aria-pressed="true">Bad <span class="n">1<' in t and 'Good <span class="n">0<' in t)
alice.req("POST", "/vote", {"idea": idea, "value": "none"})
_, _, t = alice.req("GET", "/")
check("vote removed", 'aria-pressed="true"' not in t)

s, loc, _ = alice.req("POST", "/ideas", {"title": "<script>alert(1)</script> Rain sounds", "body": "Play a soft rain sound when it rains."})
check("idea sent", s == 303 and loc == "/?n=sent")
_, _, t = anon.req("GET", "/")
check("pending idea not on the board", "Rain sounds" not in t)
_, _, t = alice.req("GET", "/admin")
check("owner sees the waiting idea, escaped", "&lt;script&gt;alert(1)&lt;/script&gt; Rain sounds" in t and "<script>alert" not in t)
new_id = re.findall(r'name="idea" value="(\d+)"', t)[0]
alice.req("POST", "/admin/decide", {"idea": new_id, "approve": "1", "seen": "Alice A"})
_, _, t = anon.req("GET", "/")
check("approved idea shows with the author's name", "Rain sounds" in t and "Alice A" in t)

bob = Person()
bob.signin("bob")
s, _, t = bob.req("GET", "/admin")
check("admin page hidden from others", s == 404)
bob.req("POST", "/vote", {"idea": idea, "value": "good"})
alice.req("POST", "/vote", {"idea": idea, "value": "neutral"})
_, _, t = anon.req("GET", "/")
check("two people, two votes", has(t, "Good", 1) and has(t, "Neutral", 1))

s, loc, _ = alice.signin("bob", link=True)  # what the POST to /auth/dev/start leads to
check("linking an account that has its own votes merges them", s == 303 and loc == "/account?n=linked")
_, _, t = anon.req("GET", "/")
first = t.split('id="idea-' + idea + '"')[1].split("</article>")[0]
check("after merging: one vote, the newer one (neutral)", has(first, "Neutral", 1) and has(first, "Good", 0))
s, loc, _ = bob.req("GET", "/account")
check("the merged account's old session ends", s == 303 and loc == "/signin")

for i in range(3):
    alice.req("POST", "/ideas", {"title": f"Idea {i}", "body": "Something nice to have in the app."})
s, loc, _ = alice.req("POST", "/ideas", {"title": "One more", "body": "Something nice to have in the app."})
check("at most 3 waiting ideas", loc == "/?n=busy-waiting")

s, loc, _ = alice.req("POST", "/account/delete", {"sure": "yes"})
check("account deleted", s == 303 and loc == "/?n=deleted" and alice.cookie is None)
_, _, t = anon.req("GET", "/")
check("deleted person's approved idea stays without the name", "Rain sounds" in t and "Alice A" not in t)
check("deleted person's votes gone", has(t.split('id="idea-' + idea + '"')[1].split("</article>")[0], "Neutral", 0))


# --- a visible way back to the main page (SL-011) ---
for path in ("/", "/rules", "/privacy", "/signin"):
    _, _, t = anon.req("GET", path)
    check("the header links home and the page links to the ideas: " + path,
          'class="home" href="https://smartlama.app/"' in t and (path == "/" or "Back to the ideas" in t))
s, _, _ = anon.req("GET", "/images/avatar-96.webp")
check("the header picture is served", s == 200)

# --- the clip's play and pause button (SL-012) ---
r = http.client.HTTPConnection(HOST, PORT, timeout=10); r.request("GET", "/"); res = r.getresponse(); home = res.read().decode()
check("the board loads its clip script, and the security rule allows only our own and Turnstile",
      '<script src="/clip.js?v=1" defer></script>' in home
      and "script-src 'self' https://challenges.cloudflare.com;" in res.getheader("Content-Security-Policy", ""))
r = http.client.HTTPConnection(HOST, PORT, timeout=10); r.request("GET", "/clip.js"); res = r.getresponse(); res.read()
check("the clip script is served as a script", res.status == 200 and "javascript" in res.getheader("Content-Type", ""))
_, _, t = anon.req("GET", "/rules")
check("pages without a clip load no script of ours", "clip.js" not in t)

# --- protections added after review ---
s, _, _ = anon.req("GET", "/images/moon-phases.png")
check("the idea's pictures are served", s == 200)

carol = Person()
c = http.client.HTTPConnection(HOST, PORT, timeout=10); c.request("GET", "/auth/google/start"); r = c.getresponse(); r.read()
loc, sc = r.getheader("Location") or "", (r.msg.get_all("Set-Cookie") or [""])[0]
q = urllib.parse.parse_qs(urllib.parse.urlparse(loc).query)
check("Google sign-in starts at Google with PKCE, state and the exact callback",
      loc.startswith("https://accounts.google.com/o/oauth2/v2/auth?") and q.get("code_challenge_method") == ["S256"] and q.get("scope") == ["openid email"]
      and q.get("redirect_uri") == [ORIGIN + "/auth/google/callback"] and q.get("state"))
check("the sign-in state is also kept in this browser", sc.startswith("__Host-oauth=" + q["state"][0]) and "HttpOnly" in sc)
s, loc2, _ = carol.req("GET", "/auth/google/callback?state=" + q["state"][0] + "&code=x")
check("a sign-in link finished in another browser is refused", loc2 == "/?n=failed" and carol.cookie is None)

c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=10); c.request("GET", "/auth/dev/callback?as=mallory"); r = c.getresponse(); r.read()
check("test sign-in refused on any address but localhost", r.status == 404)

dan = Person(); dan.signin("dan"); dan.req("POST", "/account/name", {"name": "Dan"})
s, _, _ = dan.req("POST", "/account/name", {"name": "Smart Lama"})
check("the site's own name is reserved", s == 400)
s, _, _ = dan.req("POST", "/vote", {"idea": "toString", "value": "toString"})
check("odd form values are ignored, not an error", s == 303)
dan.req("POST", "/ideas", {"title": "Wind \u202ehint", "body": "Show the wind as a little arrow."})
owner = Person(); owner.signin("alice")
_, _, t = owner.req("GET", "/admin")
check("control characters are removed from ideas", "Wind hint" in t and "\u202e" not in t)
dan_idea = re.search(r'name="idea" value="(\d+)"><input type="hidden" name="seen" value="Dan"', t).group(1)
dan.req("POST", "/account/name", {"name": "Dan Changed"})
s, loc, _ = owner.req("POST", "/admin/decide", {"idea": dan_idea, "approve": "1", "seen": "Dan"})
check("approval refused when the name changed after the owner looked", loc == "/admin?n=changed")
_, _, t = anon.req("GET", "/")
check("so the unchecked name is not public", "Dan Changed" not in t)
owner.req("POST", "/admin/decide", {"idea": dan_idea, "to": "rejected", "why": "duplicate"})
_, _, t = dan.req("GET", "/account")
check("the person sees why their idea isn't shown", "Wind hint" in t and "Not shown. A similar idea is already on the board." in t)
owner.req("POST", "/admin/decide", {"idea": dan_idea, "to": "rejected", "why": "toString"})
_, _, t = dan.req("GET", "/account")
check("only the three reasons are accepted", "A similar idea is already on the board." in t)

eve = Person(); eve.signin("eve")
s, _, _ = eve.req("GET", "/admin")
check("owner page needs an owner sign-in, not a number", s == 404)


# --- community rules and closing accounts ---
s, _, t = anon.req("GET", "/rules")
check("community rules page", s == 200 and "Be cool, be kind." in t and "without payment or credit" in t)
_, _, t = anon.req("GET", "/signin")
check("sign-in page says signing in means agreeing to both", 'agree to the <a href="/privacy">Privacy notice</a> and the <a href="/rules">Community rules</a>' in t)
frank = Person(); frank.signin("frank"); frank.req("POST", "/account/name", {"name": "Frank"})
frank.req("POST", "/ideas", {"title": "Rude words", "body": "Something that breaks the rules."})
owner = Person(); owner.signin("alice")
_, _, t = owner.req("GET", "/admin")
fid = re.search(r'<input type="hidden" name="idea" value="(\d+)"><input type="hidden" name="seen" value="Frank">', t).group(1)
s, _, _ = eve.req("POST", "/admin/close", {"idea": fid, "sure": "yes"})
check("only the owner can close accounts", s == 404)
s, _, _ = owner.req("POST", "/admin/close", {"idea": fid, "sure": "yes", "csrf": "wrong"})
check("closing needs the form token", s == 403)
s, loc, _ = owner.req("POST", "/admin/close", {"idea": fid})
check("closing needs the tick box", loc == "/admin")
s, loc, _ = owner.req("POST", "/admin/close", {"idea": fid, "sure": "yes"})
check("owner closes the account", loc == "/admin?n=account-closed")
_, _, t = owner.req("GET", "/admin?n=account-closed")
check("the owner sees that it is closed", "The account is closed." in t)
owner.req("POST", "/ideas", {"title": "Owner idea", "body": "An idea from the owner account."})
_, _, t = owner.req("GET", "/admin")
oid = re.search(r'name="idea" value="(\d+)"><input type="hidden" name="seen" value="[^"]*">', t.split("Owner idea")[1]).group(1)
owner.req("POST", "/admin/close", {"idea": oid, "sure": "yes"})
s, _, _ = owner.req("GET", "/admin")
check("the owner can't close their own account", s == 200)
s, loc, _ = frank.req("GET", "/account")
check("the closed account is signed out", s == 303 and loc == "/signin")
again = Person(); s, loc, _ = again.signin("frank")
check("a closed account can't sign up again", loc == "/?n=closed" and again.cookie is None)
_, _, t = owner.req("GET", "/admin")
check("its waiting idea is gone", "Rude words" not in t)
gina = Person(); gina.signin("gina")
s, loc, _ = gina.signin("frank", link=True)
check("a closed sign-in can't be linked into another account", loc == "/?n=closed")

# --- owner's dashboard on the account page; the 2.5D idea with its clip ---
_, _, t = owner.req("GET", "/account")
check("the owner's account page has the dashboard", "Admin dashboard" in t and 'href="/admin">Review ideas' in t and "<dt>Ideas waiting</dt>" in t and "new this week" in t)
_, _, t = gina.req("GET", "/account")
check("other people's account pages have no dashboard", "Admin dashboard" not in t and "/admin" not in t)
_, _, t = owner.req("GET", "/account?welcome=1")
check("no dashboard on the welcome page", "Admin dashboard" not in t)
_, _, t = anon.req("GET", "/")
check("the 2.5D idea shows the side-by-side and a silent looping clip with controls until the script runs",
      "A 2.5D frog" in t and "for sunny days" not in t and 'src="/images/pw084-today-vs-concept.webp"' in t
      and '<video controls muted playsinline loop preload="none" poster="/images/pw084-cycle-poster.webp"' in t and "autoplay" not in t)
c = http.client.HTTPConnection(HOST, PORT, timeout=10); c.request("GET", "/images/pw084-reaction-cycle.mp4", headers={"Range": "bytes=0-99"}); r = c.getresponse(); r.read()
check("the clip is served in parts (iPhone needs this)", r.status == 206 and r.getheader("Content-Type", "").startswith("video/mp4") and r.getheader("Content-Range", "").startswith("bytes 0-99/"))
c = http.client.HTTPConnection(HOST, PORT, timeout=10); c.request("GET", "/images/pw084-reaction-cycle.mp4"); r = c.getresponse(); whole = r.read()
c = http.client.HTTPConnection(HOST, PORT, timeout=10); c.request("GET", "/images/pw084-reaction-cycle.mp4", headers={"Range": "bytes=-50"}); r2 = c.getresponse(); tail = r2.read()
check("the whole clip and its last bytes match", r.status == 200 and r.getheader("Accept-Ranges") == "bytes" and r2.status == 206 and tail == whole[-50:])
c = http.client.HTTPConnection(HOST, PORT, timeout=10); c.request("GET", "/images/pw084-reaction-cycle.mp4", headers={"Range": "bytes=99999999-"}); r3 = c.getresponse(); r3.read()
check("a range past the end is refused", r3.status == 416)
c = http.client.HTTPConnection(HOST, PORT, timeout=10); c.request("GET", "/images/nope.mp4"); r4 = c.getresponse(); r4.read()
check("a missing clip is 404", r4.status == 404)
c = http.client.HTTPConnection(HOST, PORT, timeout=10); c.request("GET", "/images/pw084-reaction-cycle.mp4", headers={"Range": "bytes=5-3"}); r5 = c.getresponse(); r5.read()
check("a backwards range gets the whole clip", r5.status == 200)

# --- the same verified email opens the same account (owner, 20 December 2026) ---
ann = Person(); s, loc, _ = ann.signin("ann-google", email="Ann@Example.com")
check("first sign-in with an email makes a new account", loc == "/account?welcome=1")
ann.req("POST", "/account/name", {"name": "Ann"})
ann2 = Person(); s, loc, _ = ann2.signin("ann-discord", email=" ann@example.COM ")
check("another sign-in with the same email opens that account", loc == "/?n=joined" and ann2.cookie)
_, _, t = ann2.req("GET", "/account")
check("it is Ann's account, with both sign-ins", 'value="Ann"' in t and t.count("<li>Test account</li>") == 2)
_, _, t = ann2.req("GET", "/?n=joined")
check("the person is told why", "same verified email" in t)
nomail = Person(); s, loc, _ = nomail.signin("ann-facebook")
check("a sign-in without a verified email makes its own account", loc == "/account?welcome=1")
kim1 = Person(); kim1.signin("kim-one"); kim1.req("POST", "/account/name", {"name": "Kim"})
kim2 = Person(); kim2.signin("kim-two"); kim2.req("POST", "/account/name", {"name": "Kim Two"})
kim2.signin("kim-two", email="k.im+board@gmail.com")
s, loc, _ = kim1.signin("kim-one", email="kim@googlemail.com")
check("two old accounts with the same email (Gmail spellings) join, into the older", loc == "/?n=joined")
again = Person(); s, loc, _ = again.signin("kim-two")
_, _, t = again.req("GET", "/account")
check("the newer account's sign-in now opens the older account", loc == "/" and 'value="Kim"' in t)
s, loc, _ = kim2.req("GET", "/account")
check("the merged account's old session ends", s == 303 and loc == "/signin")
_, _, t = anon.req("GET", "/signin")
check("sign-in text about shared emails", "If your accounts share a verified email, they open the same board account. The board never stores your email address." in t)
_, _, t = anon.req("GET", "/privacy")
check("privacy text about the email code", "A scrambled code of your email address" in t and "never stores or shows your email address" in t and "scrambled sign-in and email codes" in t and "It never receives your email address" not in t)
# a closed account's email can't come back through another sign-in
mo = Person(); mo.signin("mo-google", email="mo@example.com"); mo.req("POST", "/account/name", {"name": "Mo"})
mo.req("POST", "/ideas", {"title": "Mo idea", "body": "Something that breaks the rules."})
_, _, t = owner.req("GET", "/admin")
mid = re.search(r'<input type="hidden" name="idea" value="(\d+)"><input type="hidden" name="seen" value="Mo">', t).group(1)
owner.req("POST", "/admin/close", {"idea": mid, "sure": "yes"})
back = Person(); s, loc, _ = back.signin("mo-discord", email="MO@example.com")
check("a closed account's email can't sign up again with another service", loc == "/?n=closed" and back.cookie is None)

# --- "admin" in a name only for the owner's accounts ---
for bad in ["Pond Admin", "PondAdmin", "ADMIN", "Adm1n", "4dmin", "a.d.m.i.n", "a d m i n", "ad min", "Ádmín", "аdmin", "SuperAdministrator", "admln", "adrnin", "Админ", "אדמין", "ادمن"]:
    s, _, _ = gina.req("POST", "/account/name", {"name": bad})
    check(f"other people can't be called {bad!r}", s == 400)
for fine in ["Ahmad Mina", "Vlad Mineev", "Brad Mints"]:
    s, loc, _ = gina.req("POST", "/account/name", {"name": fine})
    check(f"{fine!r} is still allowed", loc == "/?n=name")
s, loc, _ = owner.req("POST", "/account/name", {"name": "PondAdmin"})
check("the owner can use an admin name", loc == "/?n=name")

# --- one display name per person ---
c = http.client.HTTPConnection(HOST, PORT, timeout=10)
for i in range(3):
    p = Person(); s, loc, _ = p.signin(f"newcomer-{i}")
    check(f"newcomer {i} gets an account even after merges and deletions", loc == "/account?welcome=1" and p.cookie)
una = Person(); una.signin("una"); s, loc, _ = una.req("POST", "/account/name", {"name": "Dana K"})
check("a free name can be taken", loc == "/?n=name")
for same in ["dana k", "Dana_K", "D.ana-K", "Dána K", "Dаna K", "Dana К"]:
    other = Person(); other.signin("other-" + str(abs(hash(same)))); s, _, _ = other.req("POST", "/account/name", {"name": same})
    check(f"{same!r} counts as the same name and is refused", s == 409)
for pair in [("राम", "रीमा"), ("がく", "かく")]:
    a, b = Person(), Person(); a.signin("a-" + str(len(pair[0])) + pair[1].encode().hex()[:8]); b.signin("b-" + pair[1].encode().hex()[:8])
    s1, l1, _ = a.req("POST", "/account/name", {"name": pair[0]}); s2, l2, _ = b.req("POST", "/account/name", {"name": pair[1]})
    check(f"{pair[0]} and {pair[1]} are different names", l1 == "/?n=name" and l2 == "/?n=name")
s, _, _ = una.req("POST", "/account/name", {"name": "._"})
check("a name with no letters is refused", s == 400)
s, loc, _ = una.req("POST", "/account/name", {"name": "dana k"})
check("the holder can change the spelling of their own name", loc == "/?n=name")
una.req("POST", "/account/name", {"name": "Una"})
free = Person(); free.signin("free"); s, loc, _ = free.req("POST", "/account/name", {"name": "Dana K"})
check("a name freed by a rename can be taken", loc == "/?n=name")

# --- staff titles in names (close-out, 20 December 2026) ---
staff = Person(); staff.signin("staff-test")
for bad in ["Pond Support", "Official Frog", "Mod", "Staff", "helpdesk", "Moderator Max"]:
    s, _, _ = staff.req("POST", "/account/name", {"name": bad})
    check(f"staff title {bad!r} refused", s == 400)
for fine in ["Supporter", "Modern Toad", "Staffan"]:
    s, loc, _ = staff.req("POST", "/account/name", {"name": fine})
    check(f"{fine!r} is allowed (a word that only contains a staff title)", loc == "/?n=name")

# --- the owner resets a name that breaks the rules ---
rude = Person(); rude.signin("rude"); rude.req("POST", "/account/name", {"name": "Rude Name"})
rude.req("POST", "/ideas", {"title": "Hail warnings", "body": "Warn me before hail arrives."})
_, _, t = owner.req("GET", "/admin")
rid = re.search(r'<h2>Hail warnings</h2>.*?name="idea" value="(\d+)"', t, re.S).group(1)
owner.req("POST", "/admin/decide", {"idea": rid, "approve": "1", "seen": "Rude Name"})
_, _, t = anon.req("GET", "/")
check("approved idea shows the name before the reset", "Rude Name" in t)
s, _, _ = rude.req("POST", "/admin/rename", {"idea": rid})
check("only the owner can reset a name", s == 404)
s, loc, _ = owner.req("POST", "/admin/rename", {"idea": rid, "csrf": "wrong"})
check("reset needs the form token", s == 403)
s, loc, _ = owner.req("POST", "/admin/rename", {"idea": rid})
check("owner resets the name", loc == "/admin?n=name-reset")
_, _, t = anon.req("GET", "/")
check("the board no longer shows the old name, and shows a starter name", "Rude Name" not in t and re.search(r"Pond friend \d{4} · ", t) is not None)
_, _, t = rude.req("GET", "/account")
check("the person sees the starter name on their account", re.search(r'value="Pond friend \d{4}"', t) is not None)
new = Person(); new.signin("new-after-reset"); s, loc, _ = new.req("POST", "/account/name", {"name": "Rude Name"})
check("the old name is free again", loc == "/?n=name")
_, _, t = owner.req("GET", "/admin")
arts = {re.search(r"<h2>(.*?)</h2>", a).group(1): a for a in t.split('<article class="idea">')[1:]}
check("no reset button on seed ideas or the owner's own ideas", all('action="/admin/rename"' not in arts[k] for k in arts if "Moon phases" in k or "Rain sounds" in k)
      and 'action="/admin/rename"' in arts["Hail warnings"])

# --- suggestion box and contact ---
_, _, t = anon.req("GET", "/")
check("suggestion box at the top, mail subject starts with Suggestion box",
      '<p class="suggest"><!--email_off--><a href="mailto:hello@smartlama.app?subject=Suggestion%20box%3A%20' in t and t.index('class="suggest"') < t.index("<main"))
check("contact email in the footer, wrapped for Cloudflare",
      re.search(r'<footer class="foot">.*Contact: <!--email_off--><a href="mailto:hello@smartlama.app">hello@smartlama.app</a><!--/email_off-->.*</footer>', t, re.S) is not None)
for page in ["/", "/rules", "/privacy", "/account"]:
    _, _, pt = owner.req("GET", page)
    check(f"every address on {page} is inside email_off", pt.count("hello@smartlama.app") > 0 and all(
        part.count("<!--email_off-->") == part.count("<!--/email_off-->") + 1 for part in re.split(r"<!--/email_off-->", pt)[:-1])
        and "hello@smartlama.app" not in re.sub(r"<!--email_off-->.*?<!--/email_off-->", "", pt, flags=re.S))

s, _, _ = anon.req("GET", "/privacy")
check("privacy page", s == 200)
s, _, _ = anon.req("GET", "/nope")
check("unknown page 404", s == 404)

print("\n" + ("All passed" if not fails else f"{len(fails)} failed"))
sys.exit(1 if fails else 0)
