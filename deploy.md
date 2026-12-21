Your repo has **two separate apps in one repository**: an Express API for Render and a Next.js frontend for Vercel. Create one project on each platform and point each at its own folder.

## 1. Deploy the backend on Render

Create a **Web Service** connected to this repository. In the service setup, use:

| Render field      | Value       |
| ----------------- | ----------- |
| Runtime           | Node        |
| Root Directory    | `backend`   |
| Build Command     | `npm ci`    |
| Start Command     | `npm start` |
| Health Check Path | `/health`   |
| Node version      | `24.22.1`   |

Render runs these commands from the configured root directory and supports HTTP health checks for web services. [Render Node/Express deployment](https://render.com/docs/deploy-node-express-app), [Render health checks](https://render.com/docs/health-checks), [Render Node version](https://render.com/docs/node-version)

Add these variables under **Environment** in Render. Get each value from the matching provider dashboard; don’t put the values in Git.

**Required for the backend:**

| Name                                | Value                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------ |
| `NODE_ENV`                          | `production`                                                             |
| `GEMINI_API_KEY`                    | Your Google Gemini API key                                               |
| `GEMINI_MODEL`                      | `gemini-3.5-flash-lite`                                                  |
| `MONGODB_URI`                       | Your MongoDB connection string                                           |
| `MONGODB_DB_NAME`                   | `service_desk`                                                           |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | The same Clerk publishable key you’ll put in Vercel                      |
| `CLERK_SECRET_KEY`                  | The same Clerk instance’s secret key                                     |
| `UPSTASH_REDIS_REST_URL`            | Your current Upstash REST URL                                            |
| `UPSTASH_REDIS_REST_TOKEN`          | Its matching REST token                                                  |
| `JIRA_DOMAIN`                       | Your Jira site origin, such as `https://your-site.atlassian.net`         |
| `JIRA_PROJECT_KEY`                  | `KAN`                                                                    |
| `JIRA_USER_EMAIL`                   | The Atlassian account email used for the API token                       |
| `JIRA_API_TOKEN`                    | That account’s Jira API token                                            |
| `JIRA_WEBHOOK_SECRET`               | A long random secret; this app refuses to start in production without it |
| `ALLOWED_ORIGINS`                   | Add this after Vercel is deployed; see below                             |

You don’t need to set `PORT`; Render supplies it.

**Optional backend variables:**

- `QDRANT_URL` and `QDRANT_API_KEY` if you want the deployed app to use Qdrant. The server can start without them.
- `ALERTS_WEBHOOK_SECRET` if you use the alerts webhook.
- `SLACK_WEBHOOK_URL` if you use Slack alerts.

If your MongoDB provider has a network access allowlist, allow the Render service’s outbound IP ranges. Render shows those on the service’s **Connect → Outbound** page. [Render outbound IP addresses](https://render.com/docs/outbound-ip-addresses)

## 2. Deploy the frontend on Vercel

Import the same repository as a Vercel project. Set:

| Vercel field     | Value             |
| ---------------- | ----------------- |
| Framework Preset | Next.js           |
| Root Directory   | `client`          |
| Build Command    | `npm run build`   |
| Install Command  | `npm ci`          |
| Output Directory | Leave the default |
| Node.js Version  | `24.x`            |

Vercel supports separate projects for folders in a monorepo, and Next.js public environment variables are embedded at build time, so redeploy after changing them. [Vercel monorepos](https://vercel.com/docs/monorepos), [Vercel environment variables](https://vercel.com/docs/environment-variables), [Vercel Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)

Add these environment variables to the Vercel project:

| Name                                  | Value                                                       |
| ------------------------------------- | ----------------------------------------------------------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`   | Same key as Render                                          |
| `CLERK_SECRET_KEY`                    | Same key as Render                                          |
| `API_URL`                             | Render backend origin, e.g. `https://your-api.onrender.com` |
| `NEXT_PUBLIC_API_URL`                 | Same Render backend origin                                  |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`       | `/sign-in`                                                  |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL`       | `/sign-up`                                                  |
| `NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL` | `/dashboard`                                                |
| `NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL` | `/dashboard`                                                |

Do **not** put MongoDB, Gemini, Jira, Redis, or Qdrant secrets in Vercel. They belong on Render.

## 3. Finish the URL and CORS setup

1. Deploy Render and copy its `https://…onrender.com` URL.
2. Put that URL into both Vercel API URL variables above, then deploy Vercel.
3. Add Vercel’s production domain to Render’s `ALLOWED_ORIGINS`, with no trailing slash. The current production origin `https://frigga-cloud-labs.vercel.app` is allowed by the backend directly; keeping it in Render's list makes the deployment setting explicit. For example, use `https://frigga-cloud-labs.vercel.app`.
4. If using a custom frontend domain, include it too, comma-separated:  
   `https://your-project.vercel.app,https://app.yourdomain.com`
5. Redeploy the Render service after changing `ALLOWED_ORIGINS`.

The backend normalizes trailing slashes and compares origins exactly, so Vercel preview domains need to be added individually if you want previews to call the API. After changing Render's `ALLOWED_ORIGINS`, restart/redeploy the backend so the new value is loaded.

## 4. Clerk production setup

For a real public production deployment, create/select a **Clerk production instance** and use its matching `pk_live_…` and `sk_live_…` keys in **both** Vercel and Render. Clerk production instances start without the users from development, so demo users need to be provisioned separately. [Clerk production deployment](https://clerk.com/docs/guides/development/deployment/production)

If you want the seeded demo accounts and Jira tickets in production, run these manually once in an environment configured with the **production** Clerk, MongoDB, and Jira settings:

```bash
cd backend
npm run seed:clerk
npm run seed:demo-tickets
```

Don’t configure these seed commands as automatic deploy hooks; they change account credentials and create/link demo records.
