# n8n-nodes-vardic

n8n nodes for [Vardic](https://vardic.dev), the UK data API. Check a vehicle, a company, a name against sanctions lists, a postcode or an EORI number from any n8n workflow, and start workflows from signed monitoring events. No code needed.

## Install

In n8n: **Settings > Community nodes > Install**, enter `n8n-nodes-vardic`, and accept the prompt. Self-hosted n8n only until the node is verified for n8n Cloud.

## Credentials

1. Get a free key at <https://vardic.dev/signup>.
2. In n8n add a **Vardic API** credential and paste the key. The credential test calls `GET /v1/account`.
3. Optional: paste your webhook secret. If you leave it empty, the Vardic Trigger reads it from your account with your key.

To try things out without signing up, use the public sandbox key `vd_test_PublicDocsSandbox0000000000000001`. It returns made-up data and is never billed. Sandbox keys cannot create watches; use a live key for the trigger.

## The Vardic node

| Resource | Operations | Sandbox example |
|---|---|---|
| Vehicle | Look Up, Get MOT and Tax Status | `AB12CDE` |
| Company | Check, Search, List Officers | `00445790` |
| Sanction | Screen a Name | `Example Trading Sanctioned LLC` |
| Postcode | Check | `SW1A 2AA` |
| EORI | Check | `GB123456789000` |

Each operation counts as one lookup on your plan. *Get MOT and Tax Status* returns one flat record (registration, make, model, tax and MOT status, due dates, days left) that is easy to map into a CRM or sheet. *List Officers* and *Search* return one item per result.

Sanctions screening is a screening aid, not legal advice: review every potential match.

## The Vardic Trigger

Starts a workflow when Vardic monitoring sends an event:

- **Vehicle**: MOT or tax due (30, 7 and 1 days ahead by default), expired, or a new MOT test recorded.
- **Company**: status change, overdue accounts, new filing, charges, insolvency case or Gazette insolvency notice.
- **Sanctions**: a monitored name gains or loses a potential match after a list update.

When you activate the workflow the trigger creates a watch that points at the workflow's webhook URL, and it deletes the watch when you deactivate it. Choose *I Already Created the Watch* if you manage watches yourself (for example with the bulk company endpoint).

Every request is checked before the workflow runs: the `vardic-signature` header is verified (HMAC-SHA256 of `t.rawBody` with your webhook secret, constant-time compare, 5 minute tolerance). Unsigned, altered, replayed or wrongly signed requests get a 401 and do not start the workflow. Output items carry the event `id`, `type`, `createdAt`, `watchId` and the event fields at the top level, plus the original `data` object.

## Examples

- **Dealers**: when a vehicle is added to your stock sheet, run *Get MOT and Tax Status* and write the MOT expiry back. Add a Vardic Trigger on each customer car to text them 30 days before the MOT is due.
- **Fleets**: a daily schedule reads your fleet sheet, checks every registration and posts anything with fewer than 30 days of MOT or tax left to Slack.
- **Compliance teams**: on a new CRM account, run *Company Check*, *List Officers* and *Screen a Name* for the company and each director, and open a review task if there are matches or the company is not active. Use a company watch to be told about insolvency notices.

## Development

```
npm install
npm run lint
npm test      # builds, then runs the signature tests
npm run dev   # local n8n with the node loaded
```

Releases are published from GitHub Actions with npm provenance (see `.github/workflows/publish.yml`).

## Licence

MIT. Contains public sector information licensed under the Open Government Licence v3.0. Vardic is not affiliated with or endorsed by the government bodies whose data it uses.
