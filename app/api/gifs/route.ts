// app/api/gifs/route.ts
import { NextRequest, NextResponse } from 'next/server'

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q') || 'party'
  const key = process.env.GIPHY_API_KEY || 'PLdGJCsyGuTcKnkwATS7UCO3pLYAziEK'

  try {
    const res = await fetch(
      `https://api.giphy.com/v1/gifs/search?api_key=${key}&q=${encodeURIComponent(q)}&limit=18&rating=g&lang=en`,
      { next: { revalidate: 300 } }
    )
    const data = await res.json()

    const gifs = (data.data || []).map((g: any) => ({
      url:   g.images?.original?.url     || '',
      thumb: g.images?.fixed_height?.url || g.images?.original?.url || '',
    })).filter((g: any) => g.url)

    return NextResponse.json({ gifs })
  } catch (e) {
    return NextResponse.json({ gifs: [], error: String(e) }, { status: 500 })
  }
}
