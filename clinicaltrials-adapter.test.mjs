// Deterministic-core tests: no network. Run: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseAgeYears, distanceMiles, buildSearchUrl, normalizeStudy,
  screenTrial, outreachDraft, doctorChecklist, followUpIcs, trialUrl,
} from "./clinicaltrials-adapter.js";

const trial = {
  nctId: "NCT00000001", title: "Example Study", sex: "FEMALE",
  status: "RECRUITING", phases: ["PHASE2"], sponsor: "Example Institute",
  minimumAge: "18 Years", maximumAge: "65 Years", healthyVolunteers: false,
  centralContacts: [{ name: "Dr Example", email: "site@example.org", phone: "555-0100" }],
  locations: [{ facility: "Example Clinic", city: "New York", state: "NY", contacts: [] }],
  url: trialUrl("NCT00000001"),
};

test("parseAgeYears handles registry units", () => {
  assert.equal(parseAgeYears("18 Years"), 18);
  assert.equal(parseAgeYears("6 Months"), 0.5);
  assert.ok(Math.abs(parseAgeYears("2 Weeks") - 2 / 52.1775) < 1e-9);
  assert.equal(parseAgeYears("N/A"), null);
  assert.equal(parseAgeYears(null), null);
  assert.equal(parseAgeYears(""), null);
});

test("distanceMiles: NYC to Boston is about 190 miles", () => {
  const d = distanceMiles({ lat: 40.7484, lon: -73.9967 }, { lat: 42.3601, lon: -71.0589 });
  assert.ok(d > 180 && d < 200, `got ${d}`);
  assert.equal(distanceMiles(null, { lat: 1, lon: 2 }), null);
  assert.equal(distanceMiles({ lat: NaN, lon: 0 }, { lat: 1, lon: 2 }), null);
});

test("buildSearchUrl: condition, status, page size clamp", () => {
  const u = new URL(buildSearchUrl({ condition: "breast cancer", pageSize: 500 }));
  assert.equal(u.searchParams.get("query.cond"), "breast cancer");
  assert.equal(u.searchParams.get("filter.overallStatus"), "RECRUITING");
  assert.equal(u.searchParams.get("pageSize"), "100");
});

test("buildSearchUrl: ZIP digits never reach query.locn (zero-result bug)", () => {
  for (const location of ["10001", "New York, NY 10001"]) {
    const u = new URL(buildSearchUrl({ condition: "x", location }));
    assert.equal(u.searchParams.get("query.locn"), null, location);
  }
  const u = new URL(buildSearchUrl({ condition: "x", location: "New York" }));
  assert.equal(u.searchParams.get("query.locn"), "New York");
});

test("buildSearchUrl: geo center supersedes location text, radius clamped", () => {
  const u = new URL(buildSearchUrl({
    condition: "x", location: "New York",
    center: { lat: 40.7484, lon: -73.9967 }, radiusMiles: 5000,
  }));
  assert.equal(u.searchParams.get("query.locn"), null);
  assert.equal(u.searchParams.get("filter.geo"), "distance(40.7484,-73.9967,1000mi)");
});

test("buildSearchUrl: ANY status omits the status filter", () => {
  const u = new URL(buildSearchUrl({ condition: "x", status: "ANY" }));
  assert.equal(u.searchParams.get("filter.overallStatus"), null);
});

test("normalizeStudy flattens registry shape and sorts by distance", () => {
  const raw = { protocolSection: {
    identificationModule: { nctId: "NCT12345678", briefTitle: "T" },
    statusModule: { overallStatus: "RECRUITING" },
    eligibilityModule: { sex: "ALL", minimumAge: "18 Years" },
    contactsLocationsModule: { locations: [
      { facility: "Far", city: "Boston", geoPoint: { lat: 42.36, lon: -71.06 } },
      { facility: "Near", city: "New York", geoPoint: { lat: 40.75, lon: -73.99 } },
    ] },
  } };
  const t = normalizeStudy(raw, { lat: 40.7484, lon: -73.9967 });
  assert.equal(t.nctId, "NCT12345678");
  assert.equal(t.locations[0].facility, "Near");
  assert.equal(t.url, "https://clinicaltrials.gov/study/NCT12345678");
});

test("screenTrial: age inside range + matching sex still needs confirmation", () => {
  // Full eligibility text can never be settled by code, so the honest
  // verdict is needs-confirmation, never a bare "you qualify".
  const r = screenTrial(trial, { age: 54, sex: "FEMALE" });
  assert.equal(r.verdict, "needs-confirmation");
  assert.ok(r.checks.some((c) => c.criterion === "Full eligibility criteria" && c.result === "unknown"));
});

test("screenTrial: hard mismatches are flagged deterministically", () => {
  assert.equal(screenTrial(trial, { age: 12, sex: "FEMALE" }).verdict, "likely-mismatch");
  assert.equal(screenTrial(trial, { age: 70, sex: "FEMALE" }).verdict, "likely-mismatch");
  assert.equal(screenTrial(trial, { age: 40, sex: "MALE" }).verdict, "likely-mismatch");
  assert.equal(screenTrial(trial, { age: 40, sex: "FEMALE", healthyVolunteer: true }).verdict, "likely-mismatch");
});

test("screenTrial: missing profile data is unknown, not guessed", () => {
  const r = screenTrial(trial, {});
  assert.equal(r.verdict, "needs-confirmation");
  assert.ok(r.checks.filter((c) => c.result === "unknown").length >= 2);
});

test("outreachDraft: caregiver wording, real contact, no eligibility claim", () => {
  const d = outreachDraft(trial, "caregiver");
  assert.equal(d.to, "site@example.org");
  assert.match(d.body, /on behalf of a family member/);
  assert.doesNotMatch(d.body, /qualif(y|ies|ied)/i);
  assert.match(d.subject, /NCT00000001/);
});

test("doctorChecklist mentions official record and own doctor", () => {
  const lines = doctorChecklist(trial).join("\n");
  assert.match(lines, /clinicaltrials\.gov\/study\/NCT00000001/);
  assert.match(lines, /doctor/i);
});

test("followUpIcs produces a valid calendar event", () => {
  const ics = followUpIcs(trial, 7, new Date("2026-12-26T00:00:00Z"));
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /NCT00000001/);
  assert.match(ics, /DTSTART:20270102/);
});
