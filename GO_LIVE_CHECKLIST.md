# Go-live checklist — first real demo

Status as of 2026-12-19: platform is reachable at a public URL, Receptionist
is hired and responding, every provider slot is live and waiting for creds.

**Live tunnel URL** (quick tunnel, rotates on cloudflared restart):
`https://talked-took-medical-many.trycloudflare.com`

For a stable URL during the demo, replace this with a named Cloudflare
tunnel (`cloudflared tunnel create workforce` → point at a domain you own).
The quick tunnel above is fine for one sitting.

Everything below is set in `apps/web/.env.local` (and `apps/agent/.env` where
relevant). Restart the dev server after any change: `pkill -f "next dev" &&
cd apps/web && npm run dev -- -p 3002`.

---

## 1. Anchor the public URL
```
NEXT_PUBLIC_APP_URL=https://talked-took-medical-many.trycloudflare.com
```
Everything that builds an outward-facing link (widget snippet, WhatsApp
webhook URL, Google OAuth redirect default) reads this.

## 2. LLM provider (pick one, 5 min)
```
OPENAI_API_KEY=sk-...
DEFAULT_CHAT_MODEL=openai/gpt-4o-mini
```
or
```
ANTHROPIC_API_KEY=sk-ant-...
DEFAULT_CHAT_MODEL=anthropic/claude-sonnet-5-5
```
With a real key the Receptionist's reply above stops being the echo stub and
becomes a live model response. For RAG, also set
`OPENAI_API_KEY` so embeddings work (`text-embedding-3-small`).

## 3. Supabase auth (15 min, one-time)
1. Create a project at [supabase.com](https://supabase.com).
2. Project Settings → API → copy URL + anon + service_role keys:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
   SUPABASE_SERVICE_ROLE_KEY=eyJ...
   ```
3. Authentication → URL Configuration → add
   `https://talked-took-medical-many.trycloudflare.com` as a Site URL and
   redirect URL.
4. Turn off dev auto-login so the login page shows up:
   ```
   DEV_AUTO_LOGIN=0
   ```

## 4. Google Workspace OAuth (20 min)
1. [console.cloud.google.com](https://console.cloud.google.com) → create a
   project → APIs & Services → Credentials → OAuth 2.0 Client (type: Web).
2. Authorized redirect URI:
   ```
   https://talked-took-medical-many.trycloudflare.com/api/integrations/google/callback
   ```
3. Enable **Gmail API** and **Google Calendar API** on the project.
4. OAuth consent screen: Testing mode, add yourself as a test user.
5. Env:
   ```
   GOOGLE_CLIENT_ID=<...>.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=<secret>
   GOOGLE_OAUTH_REDIRECT=https://talked-took-medical-many.trycloudflare.com/api/integrations/google/callback
   APP_ENCRYPTION_KEY=$(openssl rand -hex 32)
   OAUTH_STATE_SECRET=$(openssl rand -hex 32)
   ```
6. In the dashboard → Integrations → **Connect** Google. Grant consent. You
   should see "Connected as <your email>" and badges flip to green.

## 5. Razorpay (test mode, 10 min)
1. [dashboard.razorpay.com](https://dashboard.razorpay.com) → generate test
   keys (Dashboard → API keys).
2. Webhook → create → URL:
   `https://talked-took-medical-many.trycloudflare.com/api/billing/razorpay/webhook`
   → events: `subscription.activated`, `payment.captured`, `invoice.paid`.
3. Env:
   ```
   RAZORPAY_KEY_ID=rzp_test_...
   RAZORPAY_KEY_SECRET=...
   RAZORPAY_WEBHOOK_SECRET=<webhook secret from the dashboard>
   ```
4. In the dashboard → Billing → Upgrade to **Growth**. Use Razorpay test card
   `4111 1111 1111 1111` / any future expiry / any CVV / OTP `123456`.
   Subscription should flip to `active` on the billing page.

## 6. WhatsApp Cloud API (30 min — optional for first demo)
Only if the demo needs the WhatsApp channel live. Otherwise skip; the web
widget alone is a strong demo.
1. Create a Meta app, add WhatsApp product, get a test number.
2. In Meta → WhatsApp → Configuration:
   - Callback URL: `https://talked-took-medical-many.trycloudflare.com/api/webhooks/whatsapp`
   - Verify token: any string, paste the same into the employee's WhatsApp page
   - Subscribe to the `messages` field
3. Env:
   ```
   WHATSAPP_APP_SECRET=<from Meta app settings → Basic → App Secret>
   ```
4. In the dashboard → AI Employees → Receptionist → **Connect WhatsApp** →
   paste phone_number_id, verify_token (same string as step 2), access token.
5. Message your Meta test number. The Receptionist should reply.

## 7. Platform admin (1 min)
```
PLATFORM_ADMIN_EMAILS=you@yourdomain.com
```
Sign in with that email → "Platform admin" link in the sidebar footer →
`/admin` shows the overview + org controls.

---

## The demo script (10 minutes)

1. **Open the public URL.** Show the homepage + pricing.
2. **Sign up** (or sign in). The onboarding step creates the org with a
   14-day Starter trial.
3. **Hire the Receptionist** from the marketplace. Show the instructions,
   knowledge card, tools card.
4. **Chat with it** in Try-it-out. Ask "book me a consultation next Tuesday
   at 10am". The model should call `calendar.find_free_time` first, surface
   the busy windows, then propose a slot.
5. **Approve the booking.** The `calendar.create_event` tool triggers an
   approval request. Open **Approvals**, approve, the event lands on your
   Google Calendar. (Add `@workforce-ai.com` or similar to the invite so it
   shows end-to-end.)
6. **Install the widget** on any site — paste the snippet into a browser
   console on, say, a blank `about:blank` page with a `<body>`:
   ```js
   const s = document.createElement('script');
   s.src = '<the snippet URL>';
   s.setAttribute('data-widget', '<public key>');
   document.body.appendChild(s);
   ```
   The floating launcher appears, chat works end-to-end against the same
   employee.
7. **Upgrade to Growth** on the Billing page. Checkout opens in Razorpay
   test mode, the webhook flips the subscription, plan limits lift.
8. **Platform admin.** Flip to `/admin`, show the cross-tenant overview, the
   org detail, the suspend control. Explain this is how you operate the
   platform without ever touching customer data directly.

---

## What NOT to show in this demo
- The JSON workflow editor — rough, no visual builder yet.
- The Voice channel — env reserved, not wired.
- HubSpot / Salesforce / Shopify / Stripe / Slack — catalog entries only.

---

## Rollback / cleanup after the demo
```bash
# Kill the tunnel
pkill -f "cloudflared.*trycloudflare"

# Reset the demo org (keeps schema, wipes rows)
docker compose exec -T postgres psql -U postgres -d workforce -c "
  delete from organizations where slug = 'demo';
  delete from users where email = 'dev@workforce.local';"
```
