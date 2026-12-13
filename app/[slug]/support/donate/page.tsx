// app/[slug]/support/donate/page.tsx
// The donation experience as its own full-page view, reached from the card-hero
// Support page ("Prefer to just donate?"). Reuses the EXISTING donation component
// unchanged (same Stripe checkout, recurring, tip, attribution, donor list) — the
// component renders a "← Back to [Org]" control when it's on this route.
export { default } from '@/app/donate/[slug]/page'
