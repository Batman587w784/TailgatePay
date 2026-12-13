// app/auth/page.tsx
// Instant redirect — /auth goes straight to /start
import { redirect } from 'next/navigation'

export default function AuthPage() {
  redirect('/start')
}
