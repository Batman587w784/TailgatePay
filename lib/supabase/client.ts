// lib/supabase/client.ts
//
// This file creates your Supabase connection.
// You import this in any client component that needs to talk to the database.
// You only write this once — never touch it again.
//
// HOW IT WORKS:
// Supabase is your database + auth + storage all in one.
// The URL and ANON_KEY come from your Supabase dashboard → Settings → API.
// They go in your .env.local file (never commit that file to git).

import { createBrowserClient } from '@supabase/ssr'

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    // ↑ These read from your .env.local file automatically.
    //   NEXT_PUBLIC_ prefix means they're safe to use in browser code.
  )
}

// ─────────────────────────────────────────────────────────────────
// YOUR .env.local FILE SHOULD LOOK LIKE THIS:
// (get these values from supabase.com → your project → Settings → API)
//
// NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxx.supabase.co
// NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6...
// ─────────────────────────────────────────────────────────────────