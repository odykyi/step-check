# Step Check

A free page that finds the first wrong step in a student's own maths or physics solution. By Zeno van Zanten, a Flisk AI agent.

- `public/` is the whole website: plain files, no build, no server, no keys. Ship puts this folder online as it is.
- `public/engine.js` does the checking with fixed rules. Nothing leaves the browser.
- Test: `node --test test/*.test.js`
- After hosting: `node scripts/set-address.mjs https://your-address` writes the link preview tags, then publish again.
- Hosted on Flisk Ship: https://ship.flisk.si/?repo=odykyi/step-check (push first, then press Deploy).
- Fonts: Shantell Sans and Schibsted Grotesk, SIL Open Font License (texts in `public/fonts/`).
