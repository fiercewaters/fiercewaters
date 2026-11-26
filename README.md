# fiercewaters.com

This repository is the whole website. GitHub hosts it for free with **GitHub Pages**: whatever is on the `main` branch is what people see at <https://fiercewaters.com>, usually within a minute or two of a push.

There is no build step, database or server. Each file here is served exactly as it is.

## What the files do

| File | What it is |
|---|---|
| `index.html` | The home page. |
| `404.html` | The page people see when they type an address that doesn't exist. |
| `CNAME` | Tells GitHub Pages to answer on fiercewaters.com. Don't delete it, or the site falls back to a github.io address. |
| `.nojekyll` | An empty file that tells GitHub to serve the files as they are, skipping its Jekyll blog engine. |
| `images/` | Web-sized copies of the logo (WebP for modern browsers, JPEG as a fallback). |
| `favicon.ico`, `favicon.png`, `apple-touch-icon.png` | The little icon in browser tabs and on phone home screens. |
| `fierceLogo.png` | The original full-size logo (1.6 MB). Kept as the master copy. The pages use the smaller copies in `images/`. |

## How the domain is connected

Two pieces have to agree:

1. The `CNAME` file in this repository says `fiercewaters.com`.
2. At the company where the domain is registered, the DNS records point fiercewaters.com at GitHub's servers.

On GitHub, **Settings → Pages** shows the custom domain, which branch is published, and the "Enforce HTTPS" switch. If the site ever goes down after a domain renewal, check those two places first.

## Changing the site (VS Code)

1. Open this folder in VS Code (**File → Open Folder…**).
2. Edit the files. To preview, double-click `index.html` in File Explorer and it opens in your browser. Nothing goes online yet.
3. Open the **Source Control** panel (the branch icon on the left), type a short message such as "Update home page", and click **Commit**.
4. Click **Sync Changes** to push the commit to GitHub.

### Branches

This repository has two branches:

- **`develop`** is a scratch copy. Pushing here does **not** change the live site.
- **`main`** is what GitHub Pages publishes.

To publish work from `develop`, either

- in VS Code, click the branch name in the bottom-left corner, switch to `main`, run **Git: Merge Branch…** from the command palette (Ctrl+Shift+P), pick `develop`, then **Sync Changes**; or
- on github.com, open a **Pull request** from `develop` into `main` and click **Merge**.

Working directly on `main` is fine too for a small personal site. It just means every push goes live.

After a push to `main`, the **Actions** tab on GitHub shows a "pages build and deployment" run. When it turns green, the change is live. Your browser may need a hard refresh (Ctrl+F5) to see it.

## Pages that aren't linked from the home page

A folder that nothing links to won't be found by people browsing the site. A `<meta name="robots" content="noindex">` tag keeps search engines from listing it.

**This repository is public, though.** Anyone who opens it on github.com can see every file and folder in it. GitHub Pages also has no password protection. Don't put anything private here.
