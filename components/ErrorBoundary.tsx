'use client'
// components/ErrorBoundary.tsx — catches render errors app-wide and shows a refresh prompt.

import React from 'react'
import { captureError } from '@/lib/sentry'

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }
  static getDerivedStateFromError() { return { hasError: true } }
  componentDidCatch(error: unknown) { captureError(error) }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: "'DM Sans', system-ui, sans-serif", background: '#F0F2F7' }}>
          <div style={{ textAlign: 'center', maxWidth: 360 }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: '#0D1F6E', marginBottom: 8 }}>Something went wrong</div>
            <div style={{ fontSize: 14, color: '#64748B', marginBottom: 18 }}>Please refresh the page to try again.</div>
            <button onClick={() => { if (typeof window !== 'undefined') window.location.reload() }}
              style={{ background: '#2B5CE6', color: '#fff', border: 'none', borderRadius: 10, padding: '11px 22px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
              Refresh
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
