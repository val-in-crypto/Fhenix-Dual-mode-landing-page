# Fhenix · Dual Mode landing page

Static landing page for the Fhenix Dual token model, built from the Figma design, with the motion layer from the Fhenix motion spec.

## Run locally

No build step. Serve the folder and open it:

```bash
python3 -m http.server 8766
```

Then visit http://localhost:8766.

## Structure

- `index.html` — page markup
- `css/site.css` — layout, type and motion tokens
- `js/site.js` — motion layer: the rolling hero coin, the exploded token stack, the shield/transfer/unshield loop, the ASCII landscape, the new-product coin, the separating coins and the banner
- `assets/` — illustrations exported from Figma

Animations pause off screen, cipher redraws are capped at 10 fps, and `prefers-reduced-motion` shows still frames.
