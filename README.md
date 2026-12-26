# clinicaltrials-adapter

A tiny, dependency-free JavaScript adapter for the public
[ClinicalTrials.gov API v2](https://clinicaltrials.gov/data-api/api), built for
agentic websites in the Open Agentic Web Challenge. It is the reusable
component behind [TrialBridge](../../site/).

## Why

- **No API key, browser-ready.** ClinicalTrials.gov sends
  `Access-Control-Allow-Origin: *`, so a static page can query live registry
  data straight from the visitor's browser. No server, no secrets in public
  files.
- **Code decides, models explain.** Search filters, age/sex pre-screening, and
  distance are deterministic functions. An LLM using this adapter only
  explains results; it never decides eligibility.
- **Honest by construction.** Anything the registry text cannot settle is
  marked `needs-confirmation`, and every result carries the official record
  link and an information-screening disclaimer.

## Usage

```js
import {
  searchTrials,
  getTrial,
  screenTrial,
  outreachDraft,
  doctorChecklist,
  followUpIcs,
  trialUrl,
} from "./clinicaltrials-adapter.js";

// Live search: condition, keyword, location text, and/or radius around a center.
const { totalCount, trials } = await searchTrials({
  condition: "breast cancer",
  center: { lat: 40.71, lon: -74.0 },
  radiusMiles: 50,
  pageSize: 12,
});

// Deterministic hard-criteria pre-screen (information screening only).
const verdict = screenTrial(trials[0], { age: 54, sex: "FEMALE" });
// verdict.verdict: "likely-match" | "needs-confirmation" | "likely-mismatch"
// verdict.checks: [{ criterion, result, detail }, ...]

// Drafts the visitor sends themselves; nothing is ever sent for them.
const email = outreachDraft(trials[0], "caregiver");
const checklist = doctorChecklist(trials[0]);
const ics = followUpIcs(trials[0], 7);
```

Pure helpers (`buildSearchUrl`, `normalizeStudy`, `parseAgeYears`,
`distanceMiles`, `screenTrial`) take plain data and are unit-testable without
network access. `searchTrials`/`getTrial` accept an optional `fetch`
implementation for tests.

## Tests

13 deterministic tests, no network, no dependencies:

```sh
node --test
```

They cover age parsing, distance, search-URL building (including the
ZIP-digits-in-location zero-result trap), study normalization, and the
pre-screen verdicts — including the rule that full eligibility is always
`needs-confirmation`, never a bare "you qualify".

Live demo: [TrialBridge](https://jacksterling22.github.io/trialbridge/)
(zero key; click an example search).

## Safety

This adapter does information screening only. It does not determine whether
anyone qualifies for a study and it is not medical advice. Always link back
to the official record on ClinicalTrials.gov and tell visitors to confirm
with the study team and their own doctor.

## License

MIT. Study data is provided by ClinicalTrials.gov (U.S. National Library of
Medicine); check their terms for reuse.
