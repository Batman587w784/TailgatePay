// app/api/shop/generate/route.ts
// Generate 5 starter products for an org's spirit shop from its logo.
// Uses Printful when PRINTFUL_API_KEY is set; otherwise falls back to local
// product records (logo as the image) so the store works before Printful is wired.

import { NextRequest, NextResponse } from 'next/server'
import axios from 'axios'
import { createClient } from '@supabase/supabase-js'
import { requireAuth, requireOrgAccess } from '@/lib/auth/verify'

const PRINTFUL_API = 'https://api.printful.com'

// retail price → org gets 15%, platform gets 20% (rest is Printful cost).
// Same real Printful catalog IDs, but the lineup + naming is tailored per org type.
const BASE = { tee: 71, hoodie: 380, hat: 212, mug: 19, tote: 165 }
// Real product photos so the storefront shows actual merch (not the bare logo) even
// before Printful is wired. Printful mockups override these when the API key is set.
const CATALOG_IMG: Record<number, string> = {
  [71]:  'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=600&q=80', // tee
  [380]: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=600&q=80',   // hoodie
  [212]: 'https://images.unsplash.com/photo-1588850561407-ed78c282e89b?auto=format&fit=crop&w=600&q=80', // cap
  [19]:  'https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=600&q=80',  // mug
  [165]: 'https://images.unsplash.com/photo-1597484661643-2f5fef640dd1?auto=format&fit=crop&w=600&q=80',  // tote
}
const PRODUCTS_BY_TYPE: Record<string, { printful_product_id: number; name: string; price: number }[]> = {
  greek: [
    { printful_product_id: BASE.tee, name: 'Chapter Tee', price: 32 },
    { printful_product_id: BASE.hoodie, name: 'Letters Hoodie', price: 55 },
    { printful_product_id: BASE.hat, name: 'Letters Cap', price: 30 },
    { printful_product_id: BASE.tote, name: 'Canvas Tote', price: 25 },
    { printful_product_id: BASE.mug, name: 'Coffee Mug', price: 18 },
  ],
  sports: [
    { printful_product_id: BASE.tee, name: 'Team Tee', price: 30 },
    { printful_product_id: BASE.hoodie, name: 'Team Hoodie', price: 55 },
    { printful_product_id: BASE.hat, name: 'Team Cap', price: 30 },
    { printful_product_id: BASE.mug, name: 'Team Mug', price: 18 },
    { printful_product_id: BASE.tote, name: 'Gear Tote', price: 25 },
  ],
  school: [
    { printful_product_id: BASE.tee, name: 'Spirit Tee', price: 30 },
    { printful_product_id: BASE.hoodie, name: 'Spirit Hoodie', price: 55 },
    { printful_product_id: BASE.hat, name: 'School Cap', price: 30 },
    { printful_product_id: BASE.mug, name: 'Booster Mug', price: 18 },
    { printful_product_id: BASE.tote, name: 'Book Tote', price: 25 },
  ],
  nonprofit: [
    { printful_product_id: BASE.tee, name: 'Supporter Tee', price: 30 },
    { printful_product_id: BASE.hoodie, name: 'Supporter Hoodie', price: 55 },
    { printful_product_id: BASE.tote, name: 'Cause Tote', price: 25 },
    { printful_product_id: BASE.mug, name: 'Donor Mug', price: 18 },
    { printful_product_id: BASE.hat, name: 'Logo Cap', price: 30 },
  ],
  default: [
    { printful_product_id: BASE.tee, name: 'Unisex Staple T-Shirt', price: 35 },
    { printful_product_id: BASE.hoodie, name: 'Unisex College Hoodie', price: 55 },
    { printful_product_id: BASE.hat, name: 'Dad Hat', price: 30 },
    { printful_product_id: BASE.mug, name: 'White Mug', price: 18 },
    { printful_product_id: BASE.tote, name: 'Tote Bag', price: 25 },
  ],
}
function productsFor(orgType: string | null | undefined) {
  const t = (orgType || '').toLowerCase()
  if (/greek|frat|soror/.test(t)) return PRODUCTS_BY_TYPE.greek
  if (/sport|team|athlet/.test(t)) return PRODUCTS_BY_TYPE.sports
  if (/school/.test(t)) return PRODUCTS_BY_TYPE.school
  if (/nonprofit|charity|church/.test(t)) return PRODUCTS_BY_TYPE.nonprofit
  return PRODUCTS_BY_TYPE.default
}

export async function POST(req: NextRequest) {
  try {
    const { org_id } = await req.json()
    if (!org_id) return NextResponse.json({ error: 'org_id required' }, { status: 400 })

    const user = await requireAuth()
    await requireOrgAccess(user.id, org_id)

    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: org } = await svc.from('orgs').select('id, name, logo_url, org_type').eq('id', org_id).single()
    if (!org) return NextResponse.json({ error: 'Org not found' }, { status: 404 })
    if (!org.logo_url) return NextResponse.json({ error: 'Upload a logo first', needsLogo: true }, { status: 400 })

    const key = process.env.PRINTFUL_API_KEY
    const rows: any[] = []

    for (const p of productsFor(org.org_type)) {
      const printfulId = String(p.printful_product_id)
      let syncProductId: string | null = null
      let image = CATALOG_IMG[p.printful_product_id] || org.logo_url
      let variants: any[] = []

      if (key) {
        try {
          const headers = { Authorization: `Bearer ${key}` }
          // 1. Catalog variants (sizes/colors) for this product.
          const cat = await axios.get(`${PRINTFUL_API}/products/${p.printful_product_id}`, { headers })
          const allVariants: any[] = cat.data?.result?.variants || []
          // 2. Pick one color's full size run (or every variant for single-variant goods).
          let picked = allVariants
          const colors = Array.from(new Set(allVariants.map(v => v.color).filter(Boolean)))
          if (colors.length > 1) {
            const color = colors.includes('Black') ? 'Black' : (colors[0] as string)
            picked = allVariants.filter(v => v.color === color)
          }
          picked = picked.slice(0, 8)
          // 3. Create the real sync product with those variants.
          const resp = await axios.post(`${PRINTFUL_API}/store/products`, {
            sync_product: { name: `${org.name} ${p.name}`, thumbnail: org.logo_url },
            sync_variants: picked.map(v => ({ variant_id: v.id, retail_price: String(p.price), files: [{ type: 'front', url: org.logo_url }] })),
          }, { headers })
          const result = resp.data?.result
          syncProductId = String(result?.id ?? '')
          // 4. Capture the sync_variant_id per size — this is what real orders need.
          const created: any[] = result?.sync_variants || []
          variants = created.map((sv: any, i: number) => ({ size: picked[i]?.size || sv.size || 'One size', sync_variant_id: String(sv.id), price: p.price }))
          // Use the real product mockup (the printed preview, then the sync thumbnail,
          // then the catalog product photo) — not the bare logo.
          const previewUrl = created[0]?.files?.find((f: any) => f.preview_url || f.type === 'preview')?.preview_url
          image = previewUrl || result?.sync_product?.thumbnail || cat.data?.result?.product?.image || CATALOG_IMG[p.printful_product_id] || org.logo_url
        } catch (e) {
          console.error(`[shop-generate] Printful sync failed for ${p.name}:`, (e as any)?.message)
        }
      }

      const base: any = { org_id, printful_product_id: printfulId, name: p.name, price: p.price, cost_price: 0, image_url: image, is_active: true }
      rows.push(key ? { ...base, printful_sync_product_id: syncProductId, variants } : base)
    }

    // Clean regenerate: replace any existing products.
    await svc.from('shop_products').delete().eq('org_id', org_id)
    const { data: inserted, error: insErr } = await svc.from('shop_products').insert(rows).select()
    if (insErr) throw insErr

    await svc.from('orgs').update({ shop_enabled: true }).eq('id', org_id)

    return NextResponse.json({ success: true, products: inserted ?? rows, printful_connected: !!key })
  } catch (err: any) {
    if (err instanceof Response) return err
    console.error('[shop-generate] error:', err)
    return NextResponse.json({ error: 'Could not generate store' }, { status: 500 })
  }
}
