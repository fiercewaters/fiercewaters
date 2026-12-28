# Visitor report service

A small Cloudflare Worker that stores the "What did you see?" reports from the glow forecast page.

- `GET /reports?night=YYYY-MM-DD` returns that night's reports. With no `night`, it returns the current night.
- `POST /reports` adds or replaces this visitor's report for the current night, or for any of the seven nights before it (`night`). Sending `was` moves a report from another night.
- Every hour the service copies the published odds from `oceanglow.net/forecast/odds.json` into the `odds` table. `/admin` shows them beside each report, with a table of how often a good display was seen at each level of odds.
- Only the last 14 nights are public. Older nights come back empty, so nobody can rebuild the full history from the public address.
- `GET /admin` is a private page with every report ever sent, for the site owner. It asks for the admin key: a long random password saved as the GitHub secret `ADMIN_KEY`. The deploy copies it to the Worker. Without the secret, the history stays switched off. The key goes in a request header, never in a link.

It runs on Cloudflare's free plan. Reports are kept in a D1 database (Cloudflare's small SQL database).

## How it guards against abuse

- **Bot check.** Every report needs a Cloudflare Turnstile token. Most people never see a challenge.
- **Only from the forecast page.** Reports sent from other websites are refused.
- **Limits.** Each visitor gets one report for each night, and can change it at most every two minutes. One connection can send reports for at most three visitors a night, and the whole site takes at most 2,000 reports a night.
- **Description check.** Word rules in `src/screen.js` run first and catch swearing, links, emails and phone numbers. When the GitHub secret `ANTHROPIC_API_KEY` is set, every other description then goes to Claude Haiku (`src/ai.js`), once, when the report is sent. It understands any language and notes conditions people mention (bright moon, lights nearby, cloud, rain, wind or chop, murky water). Its answer is stored with the report. If the call fails, or there's no key, the rules decide alone. It costs roughly $0.0001 per description. Each description lands in one of four groups:
  - *plausible*: it describes the water.
  - *unclear*: it isn't clearly about the water.
  - *implausible*: jokes, impossible colours or creatures, ALL CAPS, or a description that contradicts the rating.
  - *abusive*: swearing, links, email addresses or phone numbers.

  The forecast page counts implausible reports much less and abusive ones not at all. Only plausible descriptions are ever sent back out to visitors.
- **No personal data.**
  - Visitors are identified only by a random ID their browser makes up.
  - The connection is stored only as a salted hash that changes every night, and is used only for the limits above.

## Files

| File | What it is |
|---|---|
| `src/index.js` | The service itself. |
| `src/screen.js` | The description rules. Edit the word lists here. |
| `src/ai.js` | The AI description check (Claude Haiku), used when `ANTHROPIC_API_KEY` is set. |
| `src/night.js` | Works out the current night. Before noon it's the night before. |
| `src/odds.js` | Saves each night's published odds. |
| `migrations/` | The database table. |
| `wrangler.toml` | Cloudflare settings. The database ID goes here. |
| `test/screen.test.mjs` | Tests for the rules. Run them with `node test/screen.test.mjs`. |
| `../.github/workflows/deploy-reports.yml` | Deploys the service whenever this folder changes on `main`. |

## One-time setup

**In Cloudflare** (dash.cloudflare.com):

1. **Workers & Pages.** Open it once. If it asks you to choose a `workers.dev` subdomain, pick one. The service's address will be `glow-reports.<subdomain>.workers.dev`.
2. **Database.**
   - Go to **Storage & Databases → D1 SQL Database → Create**, name it `glow-reports`, and create it.
   - Copy its **Database ID**, which isn't secret.
3. **Bot check.**
   - Go to **Turnstile → Add widget**. Name it "Glow forecast", add the hostname `fiercewaters.com`, choose **Managed**, and create it.
   - It gives you a **Site Key**, which is public, and a **Secret Key**, which is secret.
4. **API token.**
   - Go to **My Profile → API Tokens → Create Token** and use the **Edit Cloudflare Workers** template.
   - Under Permissions, click **Add more** and add **Account · D1 · Edit**.
   - Set Account Resources to your account, then create the token and copy it. It's only shown once.
5. **Account ID.** It's shown on the right of the Workers & Pages overview page.

**In GitHub** (this repository → **Settings → Secrets and variables → Actions → New repository secret**), add three secrets:

| Name | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | The API token from step 4 |
| `CLOUDFLARE_ACCOUNT_ID` | The account ID from step 5 |
| `TURNSTILE_SECRET` | The Turnstile Secret Key from step 3 |

**Then:**
1. Put the Database ID in `wrangler.toml`.
2. Run the **Deploy report service** workflow from the Actions tab.
3. Rebuild the forecast page with the service's address and the Turnstile Site Key.

Secrets never go in this repository. It's public.

## Trying it on your own computer

```
npm install --no-save wrangler@4
printf 'ALLOW_NO_TURNSTILE=true\nDEV_ORIGINS=http://127.0.0.1:8771\n' > .dev.vars
npx wrangler d1 migrations apply glow-reports --local
npx wrangler dev --local
```

`.dev.vars` turns off the bot check for local testing only. It's ignored by git, and the live service never reads it.
