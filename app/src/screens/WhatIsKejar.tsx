import { useState } from 'react'
import HowToPlay from '../game/HowToPlay'
import HomeShowcase from './HomeShowcase'

/**
 * "What is kejar?" (owner, 2026-12-01): the home page's showcase as a page of its own, with a back button to the
 * menu. Its full-guide buttons open the How to Play story here.
 */
export default function WhatIsKejar() {
  const [story, setStory] = useState<'runner' | 'chaser' | null>(null)
  return (
    <main className="what">
      <a className="what-back" href="/" aria-label="back to menu">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 5 L8 12 L15 19" />
        </svg>
        <span>menu</span>
      </a>
      {story === null && <HomeShowcase onGuide={setStory} />}
      {story !== null && <HowToPlay side={story} mode="core" snapshot={false} faqAll onClose={() => setStory(null)} />}
    </main>
  )
}
