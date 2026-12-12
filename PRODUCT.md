# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: clients and recruiters arriving from Saksham Bhatia's portfolio, deciding whether to hire him for frontend, motion and AI-product work. They give the site a minute or two, usually on a laptop, sometimes on a phone. They judge craft from the interface itself: how clean it is, how it moves, how it scrolls.

Margin is presented as a real product for readers (students, freelancers, founders reading long documents), but those readers are the story the site tells, not the audience it must retain.

## Product Purpose

Margin reads a document for you and answers questions about it, and every claim in an answer carries a numbered citation. Clicking a citation scrolls the document to the exact sentence it came from and highlights it. Success is a visitor trying a sample, clicking a citation, and leaving with "he can build AI products that feel finished".

## Positioning

The answer is never the end of the trail: every sentence of every answer is tied to a passage you can see. Trust comes from showing the source, not from the model sounding sure.

## Operating Context

- Inputs: a PDF, a pasted web link, or one of three built-in sample documents.
- Two surfaces: a scroll-story landing page, and the `/read` app (document on one side, questions and answers on the other).
- Live answers come from Google's Gemini API on its free tier, through one small serverless function that holds the key. There is no database and no accounts; documents read in the app stay in the visitor's browser.

## Capabilities and Constraints

- Works without a key: the sample documents ship with saved answers, and the demo labels them as saved.
- With a key (`GEMINI_API_KEY`), questions about any document get live answers with citations.
- The free tier has rate limits; when they're hit, the app falls back to saved answers for samples and says so plainly for other documents.
- Pasted links are fetched by the serverless function, because browsers can't fetch other sites directly.
- Frontend-led project: the owner has no paid API keys and wants the work to be about UI, animation and scrolling.

## Brand Commitments

- Name: Margin.
- The user asked for clean UI, proper animations and smooth scrolling above all.
- The user referenced Skiper UI, Motionsites and OriginKit for interaction ideas; interactions are rebuilt from scratch, not copied, so the code is original and needs no third-party licence.

## Evidence on Hand

- Sample documents are written for the project and clearly labelled as samples: a fictional freelance services agreement, a fictional company's annual letter with figures, and a public-domain excerpt from Thoreau's *Walden* (1854).
- No users, testimonials, metrics or press exist. Never invent reviews, user counts, accuracy figures or customer logos.

## Product Principles

1. Show the source. Any claim on screen should be traceable to a passage the visitor can see.
2. Never break the demo. With or without a key, at or past the rate limit, the visitor always gets a working experience and an honest label.
3. Calm over clever. Motion explains what Margin is doing (reading, finding, pointing); it never decorates.
4. Finished, not prototyped. Empty, loading, error and mobile states are designed, not left over.

## Accessibility & Inclusion

Every animation has a reduced-motion version. Citations, the command palette and the reader are fully keyboard-operable. Body text meets WCAG AA contrast.
