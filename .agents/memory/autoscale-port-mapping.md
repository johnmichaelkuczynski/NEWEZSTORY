---
name: Autoscale port mapping
description: Publishing can fail before creating a build when temporary alternate web-port mappings remain configured.
---

Keep a single primary web-port mapping for Autoscale publishing. Avoid starting temporary HTTP smoke-test servers on alternate ports because Replit can register those listeners as additional publish mappings.

**Why:** A publish request repeatedly failed without creating any build record while the application build, production startup, and database checks all passed. Removing the temporary alternate mapping restored a valid single-port configuration.

**How to apply:** Before diagnosing code or database failures, check for extra web-port mappings whenever publishing fails before a build appears. Preserve the configured primary port and remove only unintended temporary mappings.