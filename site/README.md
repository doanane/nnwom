# Nnwom website

React, TypeScript and Tailwind CSS, built with Vite.

```
cd site
npm install
npm run dev      # http://localhost:5173
npm run build    # type-checks, then writes site/dist
```

The workflow in `.github/workflows/pages.yml` builds and publishes `site/dist` to GitHub Pages
on every push to `main` that changes `site/`. In the repository, open Settings, Pages, and choose
**GitHub Actions** as the source.

| Page | File |
|---|---|
| Home | `src/pages/Home.tsx` |
| Download and what is new | `src/pages/Download.tsx` |
| Quick start | `src/pages/QuickStart.tsx` |
| AI Assistant guide | `src/pages/AiAssistant.tsx` |
| Support | `src/pages/Support.tsx` |

Colours, fonts, radii and type sizes are declared once in `src/index.css` (the `@theme` block).

## Publishing a new version

1. Build the installer and create a GitHub release tagged `vX.Y.Z`, attaching `Nnwom-Setup-X.Y.Z.exe`.
2. In `src/data/site.ts`, change `VERSION` and `SHA256`, and add an entry at the top of `releases`
   with what is new (New, Better, Fixed). Wrap a word in `**` to make it bold.
3. Commit and push. The site updates by itself.
