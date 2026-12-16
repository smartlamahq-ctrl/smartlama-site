Ticket: SL-xxx (#n). Owner request or approval, with its words and time:

Before merge (README Rules):
- [ ] WORKFLOW §12 review result on this PR or the ticket (page, image or script change: Light, one combined reviewer; documentation only: none)
- [ ] `node scripts/stamp-assets.mjs --check` passes when `public/images/` or `public/site.css` changed
- [ ] `public/widget/` changed: the widget update with a raised `FROG_SET` follows the deploy
- [ ] Only removes unused files: deploy waits for the next change, unless the owner wants it now
- [ ] Deploy: owner's explicit approval for this deployment (a merge is not approval)
