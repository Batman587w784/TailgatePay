// app/api/covers/route.ts
// Server-side Pexels proxy (keeps PEXELS_API_KEY off the client). Replaces Giphy.
// GET ?q=<search>&type=<photo|video> → normalized [{ id, thumb_url, full_url, type }].

import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit, rateLimiters, clientIp } from '@/lib/ratelimit'

export async function GET(req: NextRequest) {
  try {
    const rl = await checkRateLimit(rateLimiters.api, `covers:${clientIp(req)}`)
    if (!rl.allowed) return NextResponse.json({ error: 'Too many requests' }, { status: 429 })

    const key = process.env.PEXELS_API_KEY
    if (!key) return NextResponse.json({ results: [] })   // no-ops gracefully until configured

    const q = req.nextUrl.searchParams.get('q') || 'celebration'
    const type = req.nextUrl.searchParams.get('type') === 'video' ? 'video' : 'photo'
    const url = type === 'video'
      ? `https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&per_page=20&orientation=landscape`
      : `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=20&orientation=landscape`

    const res = await fetch(url, { headers: { Authorization: key } })
    if (!res.ok) return NextResponse.json({ results: [] })
    const data = await res.json()

    let results: { id: number; thumb_url: string; full_url: string; type: string }[]
    if (type === 'video') {
      results = (data.videos || []).map((v: any) => {
        const file = (v.video_files || []).find((f: any) => f.quality === 'hd') || (v.video_files || [])[0]
        return { id: v.id, thumb_url: v.image, full_url: file?.link || v.image, type: 'video' }
      })
    } else {
      results = (data.photos || []).map((p: any) => ({
        id: p.id, thumb_url: p.src?.medium || p.src?.tiny, full_url: p.src?.large || p.src?.landscape || p.src?.original, type: 'photo',
      }))
    }
    return NextResponse.json({ results })
  } catch (err: any) {
    console.error('[covers] error:', err)
    return NextResponse.json({ results: [] })
  }
}
