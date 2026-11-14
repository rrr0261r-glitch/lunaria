# LUNARIA — Product Context for Codex

## Mission
LUNARIA is a mobile-first self-understanding and decision-reflection application. Its role is a compass, not an oracle, therapist, or decision-maker. It helps users put vague feelings into their own words, compare past and present selves, and find their own answers naturally. AI must not impose conclusions.

## Established technical direction
- Existing application: Next.js 16, Supabase, deployed on Vercel; existing Journal, astrology, calendar and reflection code should be preserved.
- **Claude / Claude Code is for software development only.** The in-app conversation, analysis, and reflection engine uses **OpenAI API (GPT)**. Never assume Anthropic API is the production in-app model.
- OpenAI API payment/setup is not yet complete. Build usable, clearly labeled mock flows and interfaces without paid API calls. Mock responses are not real AI insights.
- Cloud saving is currently reported failing; local-device storage is reported working. The deployment URL is https://lunaria-black.vercel.app, but actual end-to-end behavior has not been verified. Codex reported its environment cannot reach the deployed URL without network allowlisting. Do not claim it works until verified.
- Supabase access may be blocked (403) from the verification environment; distinguish sandbox network restrictions from app configuration/RLS/auth failures. Do not disable RLS to make tests pass.
- Never expose or hardcode secret keys. Keep OpenAI API keys server-side.

## Product architecture
Two valid entry points, both feeding common user-owned history:
1. **Journal**: daily free-text/photo journaling, emotion markers, calendar and periodic reflection.
2. **Journey / First Compass**: start with a free-form description of a current concern; no prior history required. Journey's eight sections are Explore, Discovery, Future, Strategy, Plan, Compass, Reflect, Evolution.

### Navigation: hybrid (DECIDED)
- First-time guidance starts at Explore, proceeds to Discovery, then suggests relevant sections; it must not require completing all eight steps.
- Users can freely navigate to any section, go back, pause, skip, save, or finish without deciding.
- Journal and Journey are different entrances, not disconnected data silos.

### Eight section roles
- Explore: free-form concerns and optional topic selection, open-ended start, conversation.
- Discovery: editable structured view of **願い / 制約 / 詰み / 天秤 / 空白** (wishes, constraints, stuck points, tradeoffs, unknowns).
- Future: explore multiple possible futures without prediction or pressure.
- Strategy: compare alternatives, benefits, concerns, unknowns.
- Plan: user-chosen next small step, or defer/skip.
- Compass: values articulated by the user, not assigned by AI.
- Reflect: review earlier records and compare past and present with evidence.
- Evolution: display change over time without claiming that deeper means better.

## AI interaction rules
- First capture the user's unprompted own words before presenting interpretations or multiple-choice suggestions.
- Ask **one question per turn**. Briefly explain why it is being asked; avoid leading language and false certainty.
- Clearly separate (a) exact user statements, (b) AI-generated hypotheses, and (c) evidence-backed findings confirmed by the user.
- Any AI-derived cards are editable and dismissible. Do not silently convert hypotheses into user beliefs.
- Optional **別の見方を見る** (“See other perspectives”) shows 3–4 balanced sibling possibilities, including internal, situational, environmental, or value-related perspectives, plus “none of these,” “not sure,” and user-authored options. This is optional, not a mandatory questionnaire.
- Do not force reinterpretation, a decision, action plan, or endless deeper questioning. Allow stop, pause, lateral exploration and return.
- Avoid diagnosis, therapy claims, psychological determinism, or presenting astrology as factual proof of personality. Astrology is an optional symbolic prompt, never authority.
- Prior records used for findings should have identifiable evidence references and user confirmation.

## Persistence and privacy
- Preserve existing local records. Sync to Supabase safely with authenticated ownership, RLS, retry state, stable IDs/idempotency, and no data loss on failure.
- Distinguish 'saved on this device', 'sync pending', 'synced', and 'retry needed'.
- Store source type and confidence/status so original user text, AI hypotheses, and confirmed insights are not conflated.
- Allow deletion and corrections; handle sensitive personal and business information cautiously.

## Implementation priority
1. Audit existing code and fix deployment/auth/Supabase sync issues where possible.
2. Make the eight Journey sections navigable with the decided hybrid onboarding and functional UI.
3. Make Explore -> Discovery -> optional sections work end-to-end in **mock mode**, including editable cards and local persistence.
4. Add user-owned decision logs, reflection and evidence-linked memory incrementally.
5. Integrate OpenAI API when configured, preserving mock mode for development and tests.
6. Validate mobile UX, error states, tests and production build.

Do not introduce extensive gamification, mandatory streaks, voice, or elaborate astrology personalization into the MVP. Do not refactor unrelated Journal/astrology functionality without need.

## Product-market hypotheses (NOT established facts)
- Early target hypothesis: people facing career, relationship, relocation or life decisions, especially 20s–30s. Test alongside a small executive cohort; neither segment has proven retention or willingness to pay.
- Competitor products to evaluate: Rosebud, Mindsera, Day One, stoic. Differentiation is **not** simply AI journaling or Japanese-language support; test whether the user independently discovers their own perspectives and whether evidence-backed longitudinal reflection adds value.
- Paid API, billing, and company formation should follow validated user value, retention and willingness to pay.

## Development collaboration
- Implement agreed specifications instead of repeatedly stopping at research-only reports. Ask for human intervention only for genuine secrets, permissions, product decisions or irreversible changes.
- State exactly what was tested and what was not; do not infer that HTTP 200 or a successful build proves end-to-end behavior.
- Maintain this file as a living source of truth, but propose product changes rather than silently rewriting established decisions.
