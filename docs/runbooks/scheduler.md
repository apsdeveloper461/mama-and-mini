# Scheduled jobs with Upstash QStash

The API has no always-on worker. Order emails and other jobs run straight after the request that
creates them. Two things still need an outside clock:

| What              | Endpoint                            | Why                                                                                    |
| ----------------- | ----------------------------------- | -------------------------------------------------------------------------------------- |
| **Jobs tick**     | `POST /v1/internal/jobs/tick`       | Retries emails that failed (provider down) and runs delayed jobs. Works for up to 40s. |
| **Daily cleanup** | `POST /v1/internal/maintenance/run` | Deletes expired carts, sessions, login codes and old job rows (migration 0003).        |

Both need the header `x-mm-secret: <JOBS_TICK_SECRET>` (the same value as the API's environment
variable). Without it they answer 401. They don't appear in the public API documentation.

On Supabase, `pg_cron` + `pg_net` can call them (docs/runbooks/database.md §3). On Neon, use
**Upstash QStash**, which comes with the Upstash account.

## Free plan budget

QStash's free plan allows **1,000 messages a day**. Every call counts, and so does every retry.
A tick every minute (1,440 a day) doesn't fit, but it doesn't need to: new jobs already run
immediately, and the tick only catches up on failures. Recommended schedules:

| Schedule             | Cron (UTC unless `CRON_TZ`)       | Messages a day |
| -------------------- | --------------------------------- | -------------- |
| Production jobs tick | `*/3 * * * *`                     | 480            |
| Production cleanup   | `CRON_TZ=Asia/Karachi 15 3 * * *` | 1              |
| Dev jobs tick        | `*/15 * * * *`                    | 96             |
| Dev cleanup          | `CRON_TZ=Asia/Karachi 30 3 * * *` | 1              |

That's about 580 a day, leaving room for retries. Set the jobs ticks to **0 retries**: the next
tick tries again anyway, and retries cost messages. On a paid plan, the production tick can run
every minute.

## Setting up a schedule

In the [Upstash console](https://console.upstash.com/qstash), go to QStash → Schedules → Create
schedule, and fill in:

- **Destination:** the full endpoint address, e.g.
  `https://mamaandmini-api.vercel.app/v1/internal/jobs/tick`
  (dev: `https://mamaandmini-api-dev.vercel.app/...`).
- **Cron:** from the table above.
- **Method:** `POST`. The body can stay empty.
- **Header:** `x-mm-secret` with the environment's `JOBS_TICK_SECRET`.
- **Retries:** `0` for the jobs tick. The default is fine for the cleanup.

If the console doesn't offer a header field, create the schedule from a terminal instead, with the
QStash token from the console (QStash → Request builder / API keys). The `Upstash-Forward-` prefix
is how QStash passes a header on to the endpoint:

```sh
curl -X POST "https://qstash.upstash.io/v2/schedules/https://mamaandmini-api.vercel.app/v1/internal/jobs/tick" \
  -H "Authorization: Bearer $QSTASH_TOKEN" \
  -H "Upstash-Cron: */3 * * * *" \
  -H "Upstash-Method: POST" \
  -H "Upstash-Retries: 0" \
  -H "Upstash-Forward-x-mm-secret: $JOBS_TICK_SECRET"
```

```sh
curl -X POST "https://qstash.upstash.io/v2/schedules/https://mamaandmini-api.vercel.app/v1/internal/maintenance/run" \
  -H "Authorization: Bearer $QSTASH_TOKEN" \
  -H "Upstash-Cron: CRON_TZ=Asia/Karachi 15 3 * * *" \
  -H "Upstash-Method: POST" \
  -H "Upstash-Forward-x-mm-secret: $JOBS_TICK_SECRET"
```

The secret is stored with the schedule in your Upstash account. Use a different `JOBS_TICK_SECRET`
for dev and production, and if it ever leaks, change it in Vercel and recreate the schedules.

## Checking it works

- A new schedule can take up to a minute to fire for the first time.
- QStash → Logs shows each call and the response code. Expect `200`. A `401` means the header or
  secret is wrong. A `401` that comes from a Vercel login page means the deployment is protected:
  the dev API domain must not be behind Vercel Deployment Protection, or QStash can't reach it.
- The jobs tick answers with what it ran, e.g. `{"processed":0,"succeeded":0,"retried":0,"failed":0}`.
- The cleanup answers with each task and how many rows it removed, and records the same in the
  `maintenance_runs` table (kept 90 days).
- Logs and the dead-letter queue are kept for 3 days on the free plan.
