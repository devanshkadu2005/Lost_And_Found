# Campus Lost & Found

A website where students report lost and found items, hear about likely matches, and claim items by proving they own them.

[Live site](https://lost-and-found-two-inky.vercel.app)

https://github.com/user-attachments/assets/482baaa1-d3ad-43d9-9bf3-be8b68f0cb0c

The video uses made-up people and a local database.

![List of reported items](docs/screenshots/items.jpg)

## What it does

Students sign in with Google and report something they lost or found, with photos.
The site compares new reports with open ones and notifies both people about likely matches.
An owner claims a found item with proof, and the finder or an admin approves or rejects it.

## How it works

```mermaid
flowchart LR
    B[Browser] -->|pages and server actions| N[Next.js server]
    B -->|Google sign-in| A[Supabase Auth]
    B -->|photo upload| S[Supabase Storage]
    N -->|checks the session| A
    N -->|Prisma| D[(Postgres on Supabase)]
    D -->|Realtime: new messages and notifications| B
```

1. A student reports a lost or found item. A server action checks the input and saves it.
2. The matcher looks at open reports of the opposite kind in the same category. It scores shared details, how close the dates are and the location, and notifies both people when the score reaches 50 out of 100. Date and location alone are never enough, and words that only name the category don't count.
3. Someone claims a found item by describing something only the owner would know. This opens a chat between the claimant and the finder, visible to those two.
4. The finder or an admin approves or rejects the claim on the item page. A rejected item goes back to the list.
5. When the finder marks an approved item as returned, they earn a badge on their dashboard.

![A finder reviewing a claim](docs/screenshots/claim-review.jpg)

![The chat opened by a claim](docs/screenshots/chat.jpg)

Admins can remove items and suspend users. A suspended user cannot report, claim or message, and cannot delete the account to start again. When a user deletes their account, their items, claims and chats are removed and the name and email on the remaining record are blanked.

The server reads and writes the database through Prisma. Row Level Security (`prisma/rls.sql`) stops the public key in the browser from doing the same. Photos are in public storage buckets, so anyone who has a photo's link can open it.

## Tech stack

| Tool | Why it was chosen |
|---|---|
| Next.js (App Router, server actions) | Pages and server code in one project, with no separate API to write |
| TypeScript | Catches wrong field names and types before the app runs |
| Prisma | The database tables are described in one file and queries are type-checked |
| Supabase Postgres | Hosted database with a free tier |
| Supabase Auth, Storage, Realtime | Google sign-in, photo uploads and live updates without running extra servers |
| Tailwind CSS and shadcn/ui | Ready, accessible components that can be edited in the repo |
| Zod | Checks form input on the server |

## Run it locally

You need Node.js 22.18 or newer and a Supabase project with:

- two public storage buckets, `item-images` and `claim-images`
- Google sign-in turned on (Authentication, Providers)
- `http://localhost:3000/auth/callback` added to the allowed redirect URLs

```bash
git clone https://github.com/devanshkadu2005/Lost_And_Found.git
cd Lost_And_Found
npm install
cp .env.example .env
```

Fill in `.env` with your Supabase values, then:

```bash
npx prisma db push
node prisma/seed.ts
npm run dev
```

Run `prisma/rls.sql` once in the Supabase SQL editor, then open `http://localhost:3000`.

### Tests

The tests use a throwaway local database and empty it. In one terminal, start the database and leave it running:

```bash
npx prisma dev
```

In a second terminal, set both variables to the `postgres://` address it shows:

```bash
export DATABASE_URL="postgres://..." DIRECT_URL="postgres://..."
npx prisma db push
npm test
```

In PowerShell use `$env:DATABASE_URL = "postgres://..."` and the same for `DIRECT_URL`.

## My role

This is a solo project. I designed and built the site.

## Credits

Interface components from [shadcn/ui](https://ui.shadcn.com). Code under the [MIT licence](LICENSE).
