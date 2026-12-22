# The online connection

Lets Claude fill in multifamily deals from any chat. It is a Supabase Edge
Function, `toolkit-mcp`, built from `packages/mcp/src/online.ts`. Sign-in is
Supabase's OAuth 2.1 server, and its approval page is `/oauth/consent/` on the
site.

## Turn it on, once, in this order

1. **Database.** Run `supabase/schema.sql` in the Supabase SQL editor. It is
   safe to run again.
2. **Site.** Merge to `main`, which puts the approval page live.
3. **Function.** First deployed on December 22, 2026 from the
   `online-connection-build` branch, pinned to a commit. To update it, add a
   `SUPABASE_ACCESS_TOKEN` secret to the GitHub repository, then run the "Deploy online connection" workflow. Or, signed in to the
   Supabase CLI: `npm run build:mcp && npx supabase functions deploy toolkit-mcp
   --use-api --project-ref <ref>`.
4. **Sign-in.** In Supabase, open Authentication, then OAuth Server. Switch it
   on, set the authorization path to `/oauth/consent/`, and allow dynamic client
   registration. Check that the Site URL is `https://tools.michaelhyunn.com`.
5. **Claude.** Follow the steps on the site's Settings page.

## What keeps it safe

- The function holds no secret. Every database call carries the caller's own
  token, so row-level security decides what it can see.
- A connected app's token carries a `client_id`. The schema uses it to stop an
  app from deleting a deal, changing targets, or reaching Rental, Flip and
  Portfolio data or photos.
- Inputs are checked strictly. An unknown field, such as a tenant's name, is
  refused and nothing is saved.
- `packages/core/src/mfFill.ts` keeps a number the person typed unless it is
  named in `replace`.
