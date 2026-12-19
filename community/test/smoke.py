"""Local smoke test of the community board (SL-006).

Needs `wrangler dev` running on http://localhost:8787 with a fresh local database (schema.sql, then seed.sql) and
community/.dev.vars holding HASH_KEY, DEV_LOGIN=1, SITE_ORIGIN=http://localhost:8787 and ADMIN_USER_IDS=1.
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
        text = r.read().decode()
        sc = r.getheader("Set-Cookie")
        if sc:
            v = sc.split(";")[0]
            self.cookie = None if v.endswith("=") else v
        return r.status, r.getheader("Location"), text

    def csrf(self):
        _, _, t = self.req("GET", "/account")
        m = re.search(r'name="csrf" value="([^"]+)"', t)
        return m.group(1) if m else ""

    def signin(self, who, link=False):
        return self.req("GET", f"/auth/dev/callback?as={who}" + ("&link=1" if link else ""))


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
alice.req("POST", "/admin/decide", {"idea": new_id, "to": "approved"})
_, _, t = anon.req("GET", "/")
check("approved idea shows with the author's name", "Rain sounds" in t and "Alice A" in t)

bob = Person()
bob.signin("bob")
s, _, t = bob.req("GET", "/admin")
check("admin page hidden from others", s == 404)
bob.req("POST", "/vote", {"idea": idea, "value": "good"})
alice.req("POST", "/vote", {"idea": idea, "value": "neutral"})
_, _, t = anon.req("GET", "/")
check("two people, two votes", 'Good <span class="n">1<' in t and 'Neutral <span class="n">1<' in t)

s, loc, _ = alice.signin("bob", link=True)
check("linking an account that has its own votes merges them", s == 303 and loc == "/account?n=linked")
_, _, t = anon.req("GET", "/")
first = t.split('id="idea-' + idea + '"')[1].split("</article>")[0]
check("after merging: one vote, the newer one (neutral)", 'Neutral <span class="n">1<' in first and 'Good <span class="n">0<' in first)
s, loc, _ = bob.req("GET", "/account")
check("the merged account's old session ends", s == 303 and loc == "/signin")

for i in range(3):
    alice.req("POST", "/ideas", {"title": f"Idea {i}", "body": "Something nice to have in the app."})
s, loc, _ = alice.req("POST", "/ideas", {"title": "One more", "body": "Something nice to have in the app."})
check("at most 3 waiting ideas", loc == "/?n=busy")

s, loc, _ = alice.req("POST", "/account/delete", {"sure": "yes"})
check("account deleted", s == 303 and loc == "/?n=deleted" and alice.cookie is None)
_, _, t = anon.req("GET", "/")
check("deleted person's approved idea stays without the name", "Rain sounds" in t and "Alice A" not in t)
check("deleted person's votes gone", 'Neutral <span class="n">0<' in t.split('id="idea-' + idea + '"')[1].split("</article>")[0])

s, _, _ = anon.req("GET", "/privacy")
check("privacy page", s == 200)
s, _, _ = anon.req("GET", "/nope")
check("unknown page 404", s == 404)

print("\n" + ("All passed" if not fails else f"{len(fails)} failed"))
sys.exit(1 if fails else 0)
