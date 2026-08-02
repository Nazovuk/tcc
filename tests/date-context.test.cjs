const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const {
  localDateKey,
  completedTemplateSessionCount,
  nextProgrammedWorkout,
  parseLocalDate,
  resultNeedsConfirmation,
  shouldShowCheckInReminder,
  templateForDate,
  viewingDateMode,
  weekSessionSummary,
  workoutConsistency
} = require("../lib/date-context.ts");
const { defaultSettings, workoutTemplates } = require("../data/seed.ts");

function session(id, date, templateId, completed = true) {
  return {
    id,
    date,
    templateId,
    completed,
    readiness: { sleep: "average", energy: "normal", jointPain: false },
    results: []
  };
}

{
  const local = new Date(2026, 7, 3, 23, 45);
  assert.equal(localDateKey(local), "2026-08-03");
  assert.equal(localDateKey(parseLocalDate("2026-08-03")), "2026-08-03");
}

{
  assert.equal(templateForDate(workoutTemplates, "2026-08-03").title, "Upper Strength");
  assert.equal(templateForDate(workoutTemplates, "2026-08-05"), undefined);
  assert.equal(nextProgrammedWorkout(workoutTemplates, "2026-08-05").date, "2026-08-06");
}

{
  const today = new Date(2026, 7, 3, 12);
  assert.equal(viewingDateMode("2026-08-03", today), "today");
  assert.equal(viewingDateMode("2026-08-02", today), "past");
  assert.equal(viewingDateMode("2026-08-04", today), "future");
  assert.equal(resultNeedsConfirmation("2026-08-03", today), false, "today remains one tap");
  assert.equal(resultNeedsConfirmation("2026-08-02", today), true);
  assert.equal(resultNeedsConfirmation("2026-08-04", today), true);
}

{
  const sessions = [
    session("mon", "2026-08-03", "upper-strength"),
    session("tue", "2026-08-04", "arms-delts-pump"),
    session("partial", "2026-08-06", "lower-strength", false)
  ];
  assert.deepEqual(weekSessionSummary(workoutTemplates, sessions, "2026-08-05"), {
    completed: 2,
    planned: 5
  });
  assert.equal(completedTemplateSessionCount(sessions, workoutTemplates, "2026-08-03", "2026-08-09"), 2, "weekly views share one distinct-session counter");
}

{
  const state = {
    templates: workoutTemplates,
    sessions: [
      session("mon", "2026-05-25", "upper-strength"),
      session("tue", "2026-05-26", "arms-delts-pump")
    ],
    settings: defaultSettings
  };
  assert.equal(workoutConsistency(state, new Date(2026, 4, 26, 12)), 100);
  assert.equal(
    workoutConsistency({ ...state, sessions: [state.sessions[0]] }, new Date(2026, 4, 26, 12)),
    50
  );
}

{
  const saturday = new Date(2026, 7, 1, 12);
  const sunday = new Date(2026, 7, 2, 12);
  assert.equal(shouldShowCheckInReminder([], saturday), false);
  assert.equal(shouldShowCheckInReminder([], sunday), true);
  assert.equal(
    shouldShowCheckInReminder([{ id: "check-in", date: "2026-08-02", weightKg: 88, waistCm: 94 }], sunday),
    false
  );
}

console.log("date context tests passed");
