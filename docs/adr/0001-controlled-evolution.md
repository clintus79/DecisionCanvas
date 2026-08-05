# ADR 0001: Controlled evolution of Decision Canvas, not a rewrite

- **Status:** accepted
- **Date:** 2026-08-04 (Stage A)
- **Audited baseline:** commit `91bda60285e56c52701a2c73f3f466c0d96ba9d4`

## Context

`MASTER_CLAUDE_CODE_PRODUCT_SPEC.md` lays out a multi-stage plan to grow
Decision Canvas from a single-owner workshop tool into a governed,
evidence-driven strategy platform (discovery, evidence, scoring,
architecture, estimation, approvals, presentation). That plan spans many
months of work touching the database, the domain model, and eventually the
UI. Without guardrails, a plan of that size invites a rewrite — a new app
shell, a schema redesigned from a clean slate, components rebuilt "properly"
along the way.

The existing product (client → project → page/session → zones → tags/
decisions) is in active use, has real data, and its interface, routing, and
behaviour are explicitly called out in the spec (§1.2, §1.3) as production
assets to preserve, not prototypes to discard.

## Decision

Decision Canvas evolves in place. Concretely:

1. **No parallel app shell.** All work lands in the existing Next.js App
   Router project. No new frontend framework, no new repo, no "v2" directory.
2. **No rewrite of the interface or behaviour listed in spec §1.2** (client
   dashboard, nav tree, canvas zones/variations/decisions, templates,
   archive/vault, sharing) without an explicit, separately-approved design
   change. Characterisation tests and screenshots (Stage A) exist specifically
   to catch accidental regressions to this list.
3. **Additive migrations only.** Schema changes add tables/columns and
   backfill; they don't rewrite already-applied migration files. Stage A's
   audit surfaced a pre-existing violation of this principle in the baseline
   itself — see the migration runbook's "Why the legacy files were archived"
   section. It has since been remediated with a schema-only baseline
   migration and the original files preserved, unmodified, as historical
   record in `supabase/migrations-legacy/`; production's own migration
   ledger still needs a separate, deliberate reconciliation before it's safe
   to run `supabase db push` against it again (see the runbook).
4. **Small, reviewable stages.** The spec's Stage A–G sequence (§1.6) is the
   order of work. Each stage has an exit gate. Stage A adds no new
   product behaviour at all — it only adds the safety net (tests, CI, types,
   fixtures, env validation, error reporting, a11y/visual smoke checks) that
   every later stage depends on.
5. **RLS remains the access boundary**, never UI hiding. The client-scope
   cookie remains a screen-share convenience, never a tenancy mechanism (spec
   §1.4, §8).

## Consequences

- Slower short-term velocity than a rewrite would allow, in exchange for a
  live product that never has a "the new version isn't ready yet" period.
- Every stage needs its own scoped plan (files touched, schema impact, RLS
  impact, test plan, rollback) before implementation, per the spec's
  instructions to Claude Code (§10).
- Baseline defects discovered during Stage A characterisation (see the
  migration runbook) are documented and scheduled for deliberate remediation
  rather than fixed opportunistically mid-stage.
