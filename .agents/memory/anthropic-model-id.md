---
name: AI model resilience (deprecation + fallback)
description: Hardcoded model IDs get retired and 404; the app auto-falls-back across providers when a model fails
---

# Hardcoded model IDs expire and 404

Anthropic (and other providers) retire model IDs over time; a retired ID returns 404 not_found_error. When that ID backs the DEFAULT model, every default request fails.

**Why hard to spot:** an SSE route catch that does nothing once headers are sent leaves the connection open forever — the UI shows "Processing..." indefinitely instead of an error.

**How to apply:**
- Keep provider model IDs current and overridable via env (e.g. `ANTHROPIC_MODEL`) so they can be swapped without code edits.
- Every SSE streaming endpoint must handle mid-stream errors after headers flush: write `data: {error}` + `data: [DONE]` then end. Frontend stream loops must treat `parsed.error` as thrown and clear loading flags in a `finally`.

# Automatic cross-provider model fallback

There is ONE choke point for all AI surfaces (`callAIStream`); implement fallback there so fictionalize/defictionalize/rewrite/chat/coherence/book all benefit.

**Rule:** if the requested model fails, cycle through the other key-configured providers until one yields output.

**Critical constraint — never mix two models' output:** fallback may only switch BEFORE the first chunk is emitted. Pull the first chunk inside the try as a preflight (provider auth/model errors surface there); once any chunk is emitted, mark "committed" and re-throw later errors instead of switching.

**Why:** users want resilience to a dead key/retired model, but a Frankenstein answer stitched from two models is worse than a clean failure.
