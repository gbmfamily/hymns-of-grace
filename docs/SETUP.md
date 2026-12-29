# Setting up hymns.gbmfamily.org

About 20 minutes, once. You need the `gbmfamily` GitHub sign-in and access to the DNS for gbmfamily.org. No terminal needed.

## 1. Create the repository

1. Sign in to github.com as **gbmfamily**.
2. **New repository** → name **`hymns-of-grace`** → **Public** (GitHub Pages is free only for public repositories) → don't add a README, licence or .gitignore → **Create repository**.

## 2. Turn on Pages

Repository → **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## 3. Make the console key

1. Open <https://github.com/settings/personal-access-tokens/new>.
2. Name: **Hymns of Grace Console**. Expiration: 1 year (or the longest offered).
3. Resource owner: **gbmfamily**. Repository access: **Only select repositories → hymns-of-grace**.
4. Repository permissions: **Contents: Read and write** and **Workflows: Read and write** (Workflows is needed for the first install and for site updates, because they add `.github/workflows/deploy.yml`). Metadata: Read is added by itself.
5. **Generate token**, copy it and keep a copy in your password manager.

If `gbmfamily` is an organisation, an owner must first allow fine-grained tokens in *Organisation settings → Personal access tokens*.

This is a different key from the GBMSF console's. Each key opens one repository only.

## 4. Put the site into the repository

You need two files: `hymns-of-grace-1.0.0.zip` (the site's source) and `hymns-of-grace-install-1.0.0.gbmh` (the install file).

1. Unzip `hymns-of-grace-1.0.0.zip`.
2. Open the `hymns-of-grace/admin/index.html` file in Chrome or Edge on a computer (double-click it). This is a local copy of the console, used only this once, before the site exists.
3. Paste the key → **Connect**. The console sees the empty repository, starts it, and opens **Updates**.
4. **Choose the install file…** → pick `hymns-of-grace-install-1.0.0.gbmh`. Every file shows **New** → **Install**. About a minute.
5. Open the repository's **Actions** tab and wait for the green tick (about 2 minutes). If that first run failed because Pages wasn't on yet, open it and click **Re-run all jobs**.

From then on, use the hosted console at hymns.gbmfamily.org/admin/.

## 5. Custom domain and DNS

1. At the DNS provider for gbmfamily.org add one record:

   | Type | Name | Value |
   |---|---|---|
   | CNAME | `hymns` | `gbmfamily.github.io` |

   If DNS is on Cloudflare, set it to **DNS only** (grey cloud), not proxied.
2. Repository → **Settings → Pages → Custom domain**: `hymns.gbmfamily.org` → **Save**. (The build also writes a `CNAME` file, but sites deployed by Actions take the domain from this setting.)
3. When the DNS check passes, tick **Enforce HTTPS** (the certificate can take up to an hour).
4. Recommended: verify `gbmfamily.org` under the **account's** Settings → Pages → Verified domains, so nobody else can claim any of its subdomains. One verification covers hymns., youth. and the rest.

Until the custom domain is set, the `gbmfamily.github.io/hymns-of-grace/` address shows the pages without their styling, because the site uses root paths. That is expected; judge it at hymns.gbmfamily.org.

## 6. Day to day

- Console: **https://hymns.gbmfamily.org/admin/** on any device. Paste the key once per browser.
- The **Proofread** list holds the 19 hymns the extraction flagged (missing English for 654 to 663, missing Yorùbá for 682, verse numbering in 24 and 100, line splits in 20, 266, 442, 523 and 667, and a few letters). Open one, compare it with the printed book, fix it, tick **Checked**, then **Publish**. The site updates about 2 minutes later.
- Edits are kept in that browser until you publish, so you can stop and come back.
- **Disconnect** (menu ⋯) removes the key from that browser.
- The address, email, phone and social links come from the church site: change them in **gbmfamily.org/admin/ → Site settings**, and they arrive here overnight.
- The main menu, contact details and social links come from the church site by themselves (see the README). The motto and copyright line are in `data/site.json`: edit it on github.com (pencil icon); the site rebuilds by itself.
- Code changes come as small update files (`.gbmh`). Install them from menu ⋯ → **Updates**: see `docs/UPDATES.md`. Updates never touch the hymns unless they say so and you tick them.

## 7. Search engines

Add `https://hymns.gbmfamily.org` to Google Search Console and Bing Webmaster Tools and submit `https://hymns.gbmfamily.org/sitemap.xml`. Every hymn has its own page with its words in both languages, so people searching a line of a hymn can find it.

`robots.txt` lets search engines and AI answer engines in, blocks AI training crawlers, and keeps `/admin/` out, the same policy as gbmsf.org.

## 8. Linking with gbmfamily.org

- The hymns site's header is the church navigation (Home, About, Assemblies, Fellowships, Programmes, Visit Us all go to gbmfamily.org), and the footer has a large **Visit gbmfamily.org** link.
- On gbmfamily.org, link to `https://hymns.gbmfamily.org/` in the menu and footer. Single hymns are `https://hymns.gbmfamily.org/hymns/<n>/`; search is `https://hymns.gbmfamily.org/search/?q=<words>`.
- Other sites (GBMSF, youth) read the words through the API: see `docs/API.md`.

## 9. Copyright

The site publishes the full words of every hymn. Many are old and public domain, but some texts and translations in Hymns of Grace may still be under copyright. Whether and how to publish them is your decision. The site carries a takedown notice: every page's footer and the **/copyright/** page invite copyright holders to ask for a hymn or translation to be removed, by email to the church's address (from the gbmfamily.org settings; add `copyrightEmail` to `data/site.json` to use a different one). To remove a hymn after a request, open it in the console, clear its words, put a short note such as "Removed at the request of the copyright holder" in the Note field, and publish.

## Security notes

- The repository is public. Never put passwords or private information in it.
- The key lives only in that browser's storage. Anyone who can use that browser profile can use it, so only connect on trusted computers, and give the key an expiry date.
