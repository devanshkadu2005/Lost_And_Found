# Campus Lost & Found Platform

A comprehensive, production-ready Lost and Found management system designed specifically for campus environments, universities, and large organizations. 

This platform streamlines the process of recovering lost belongings through intelligent matching algorithms, secure ownership verification, and real-time user communication, ensuring a trustworthy and efficient recovery workflow.

---

## Architecture & Tech Stack

This project is built on a modern, scalable, and type-safe architecture:

- **Framework:** [Next.js 16](https://nextjs.org/) (App Router, Server Components, Server Actions)
- **Database:** PostgreSQL hosted via [Supabase](https://supabase.com/)
- **ORM:** [Prisma](https://www.prisma.io/)
- **Authentication:** Supabase Auth with Google sign-in
- **Real-Time Engine:** Supabase WebSockets (Postgres Changes)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/) with [shadcn/ui](https://ui.shadcn.com/)

---

## Key Features & Capabilities

### 1. Intelligent Matching Engine
When someone reports a lost or found item, it is compared with open reports of the opposite kind in the same category, scoring shared words, how close the dates are and shared location words. Both reporters are notified of likely matches.

### 2. Secure Ownership Verification (Claims)
Someone who recognises a found item submits a claim with proof of ownership, such as a serial number or a mark only the owner would know. The finder or an admin approves or rejects it on the item page.

### 3. Real-Time Communication
People do not have to share contact details. Claiming an item or messaging the reporter opens a chat between those two people only. Supabase Realtime delivers new messages and notifications without reloading the page.

### 4. Reputation & Gamification
Users earn badges, such as "Honest Finder", when an item with an approved claim is marked as returned.

### 5. Administration & Moderation
The system includes robust moderation tools for campus administrators:
- **Super Admin:** the account named in `SUPER_ADMIN_EMAIL`; its role cannot be changed from the admin screens.
- **User Management Dashboard:** Administrators can view user activity metrics, escalate privileges, and enforce platform rules.
- **Suspension Controls:** suspended users cannot report, claim or message, and cannot delete their account to start again.

### 6. Privacy & Data Anonymization
Compliance with data privacy standards is handled via a specialized deletion protocol. When a user deletes their account, the system hard-deletes all associated items, claims, and messages. However, to preserve the integrity of administrative audit logs, the core User record undergoes graceful anonymization—scrambling personal identifiers while maintaining foreign key relations for historical audits.

---

## Local Development

You need Node.js 22.18 or newer and a Supabase project with a public storage bucket named `item-images` and Google sign-in turned on.

```bash
npm install
cp .env.example .env      # fill in your Supabase values
npx prisma db push        # creates the tables
node prisma/seed.ts      # adds the item categories
npm run dev
```

Then run `prisma/rls.sql` once in the Supabase SQL editor. It locks the tables so the public key in the browser cannot read or change them, and turns on photo uploads and live messages.

Open `http://localhost:3000`.

### Tests

The tests run the real server actions against a throwaway local database, which they empty.

```bash
npx prisma dev            # prints a postgres:// address; use it as DATABASE_URL and DIRECT_URL
npx prisma db push
npm test
```
