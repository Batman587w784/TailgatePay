'use client'
// components/FullStoryInit.tsx — initializes FullStory once on the client.

import { useEffect } from 'react'
import { initFullStory } from '@/lib/fullstory'

export function FullStoryInit() {
  useEffect(() => { initFullStory() }, [])
  return null
}
