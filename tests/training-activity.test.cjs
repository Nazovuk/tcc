require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const { trainingActivityCalendar, trainingActivityDayCount } = require("../lib/training-activity.ts");

const programmes = [
  { id: "active", templates: [{ id: "pull", title: "Pull", day: "monday" }] },
  { id: "archived", templates: [{ id: "old-template", title: "Archived Strength", day: "friday" }] }
];
const sessions = [
  { id: "completed", templateId: "pull", date: "2026-08-03", completed: true, readiness: {}, results: [] },
  { id: "attempted", templateId: "old-template", date: "2026-08-04", completed: false, readiness: {}, results: [{ status: "failed" }] },
  { id: "empty", templateId: "pull", date: "2026-08-05", completed: false, readiness: {}, results: [] },
  { id: "unresolved", templateId: "removed-template", date: "2026-08-06", completed: true, readiness: {}, results: [] },
  { id: "future", templateId: "pull", date: "2026-08-10", completed: true, readiness: {}, results: [] }
];
const days = trainingActivityCalendar({ sessions, programmes, startDate: "2026-08-03", endDate: "2026-08-16", today: "2026-08-09" });

assert.equal(days.length, 14, "the helper returns the requested date-only range");
assert.equal(days.find((day) => day.date === "2026-08-03").active, true, "completed sessions create active days");
assert.equal(days.find((day) => day.date === "2026-08-04").records[0].status, "attempted", "recorded results create attempted activity without requiring completion");
assert.equal(days.find((day) => day.date === "2026-08-04").records[0].title, "Archived Strength", "activity includes inactive-programme history by stable template ID");
assert.equal(days.find((day) => day.date === "2026-08-05").active, false, "empty unfinished sessions remain neutral");
assert.equal(days.find((day) => day.date === "2026-08-06").records[0].title, undefined, "unresolved template IDs are not mapped by display name");
assert.equal(days.find((day) => day.date === "2026-08-10").active, false, "future activity is not projected into the calendar");
assert.equal(days.find((day) => day.date === "2026-08-10").future, true, "future cells remain explicitly neutral");
assert.equal(trainingActivityDayCount(days), 3, "the count is active calendar days, not sessions or a streak");
assert.deepEqual(trainingActivityCalendar({ sessions, programmes, startDate: "2026-08-16", endDate: "2026-08-03", today: "2026-08-09" }), [], "invalid ranges remain empty");

console.log("training activity tests passed");
