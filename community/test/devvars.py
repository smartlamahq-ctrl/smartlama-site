"""Writes community/.dev.vars for the local test (never uploaded): a random HASH_KEY, the test sign-in, and the test
person "alice" as owner. A fake Google client lets the test check how a real sign-in starts and is refused.
Usage (from community/): python3 test/devvars.py"""
import hashlib, hmac, secrets
key = secrets.token_hex(32)
alice = "dev:" + hmac.new(key.encode(), b"dev:alice", hashlib.sha256).hexdigest()
open(".dev.vars", "w").write(f"HASH_KEY={key}\nDEV_LOGIN=1\nSITE_ORIGIN=http://localhost:8787\nADMIN_SUBJECTS={alice}\n"
                              "GOOGLE_CLIENT_ID=test-client.apps.googleusercontent.com\nGOOGLE_CLIENT_SECRET=test-secret\n")
print("wrote .dev.vars")
