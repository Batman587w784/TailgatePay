// app/start/page.tsx
// This is the server component shell — it just loads the interactive client component.
// No logic goes here.

import StartClient from './StartClient'

export const metadata = {
  title: 'Get Started — Tailgate',
  description: 'Create your Tailgate account',
}

export default function StartPage() {
  return <StartClient />
}