// middleware.ts
// Runs on every request — handles auth redirects

import { createServerClient } from '@supabase/ssr'
import { NextRequest, NextResponse } from 'next/server'

export async function middleware(req: NextRequest) {
  const res = NextResponse.next()
  const { pathname } = req.nextUrl

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return req.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            req.cookies.set(name, value)
            res.cookies.set(name, value, options)
          })
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  // Already logged in and trying to access /start → send to dashboard
  if (user && pathname === '/start') {
    const { data: org } = await supabase
      .from('orgs').select('id').eq('owner_id', user.id).single()
    if (org) {
      return NextResponse.redirect(new URL('/dashboard', req.url))
    }
  }

  // Not logged in and trying to access /dashboard → send to start
  if (!user && pathname.startsWith('/dashboard')) {
    return NextResponse.redirect(new URL('/start', req.url))
  }

  return res
}

export const config = {
  matcher: ['/start', '/dashboard/:path*'],
}