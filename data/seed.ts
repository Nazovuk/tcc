import { AppSettings, BodyMetric, WorkoutTemplate } from "@/lib/types";

const alternatives = {
  bench: [
    { id: "machine-chest-press", name: "Machine Chest Press", note: "Same press pattern if benches are busy." },
    { id: "db-bench", name: "Dumbbell Bench Press", note: "Use controlled tempo and stable shoulder position." }
  ],
  pulldown: [
    { id: "assisted-pull-up", name: "Assisted Pull-Up", note: "Keep full range without swinging." },
    { id: "cable-pullover", name: "Cable Pullover", note: "Back-width substitute with low joint stress." }
  ],
  row: [
    { id: "chest-supported-row", name: "Chest Supported Row", note: "Good low-fatigue row option." },
    { id: "single-arm-cable-row", name: "Single Arm Cable Row", note: "Match reps per side." }
  ],
  curl: [
    { id: "cable-curl", name: "Cable Curl", note: "Smooth tension through the range." },
    { id: "preacher-curl", name: "Preacher Curl", note: "Strict form, no shoulder drift." }
  ],
  triceps: [
    { id: "rope-pushdown", name: "Rope Pushdown", note: "Spread rope at the bottom." },
    { id: "overhead-cable-extension", name: "Overhead Cable Extension", note: "Long-head triceps focus." }
  ]
};

export const defaultSettings: AppSettings = {
  bodyweightKg: 88,
  heightCm: 175,
  targetDate: "2026-10-22",
  goalWaistMinCm: 84,
  goalWaistMaxCm: 86,
  showCalories: true,
  treadmillIncline: 8,
  legPressIncrementKg: 5,
  photoGuidanceDismissed: false,
  keepScreenAwake: true
};

export const defaultMetrics: BodyMetric[] = [
  {
    id: "start",
    date: "2026-05-24",
    weightKg: 88,
    waistCm: 94,
    neckCm: 40,
    notes: "Starting point. Main KPI is waist reduction."
  }
];

export const workoutTemplates: WorkoutTemplate[] = [
  {
    id: "upper-strength",
    day: "monday",
    title: "Upper Strength",
    focus: "Heavy upper work, back thickness, strength retention",
    exercises: [
      {
        id: "bench-press",
        name: "Bench Press",
        muscleGroup: "chest",
        type: "compound",
        targetWeightKg: 70,
        targetSets: 4,
        targetReps: "5-7",
        targetRir: 2,
        restSeconds: 150,
        durationMinutes: 10,
        met: 5.8,
        note: "Pause lightly, keep one clean rep in reserve.",
        alternatives: alternatives.bench,
        progressionRule: { kind: "double-progression", incrementKg: 2.5, aggressiveIncrementKg: 5 }
      },
      {
        id: "lat-pulldown",
        name: "Lat Pulldown",
        muscleGroup: "back",
        type: "compound",
        targetWeightKg: 65,
        targetSets: 4,
        targetReps: "6-8",
        targetRir: 2,
        restSeconds: 120,
        durationMinutes: 9,
        met: 5,
        note: "Drive elbows down, no torso swing.",
        alternatives: alternatives.pulldown,
        progressionRule: { kind: "double-progression", incrementKg: 2.5, aggressiveIncrementKg: 5 }
      },
      {
        id: "seated-row",
        name: "Seated Row",
        muscleGroup: "back",
        type: "compound",
        targetWeightKg: 60,
        targetSets: 3,
        targetReps: "8-10",
        targetRir: 2,
        restSeconds: 120,
        durationMinutes: 8,
        met: 4.8,
        note: "Chest tall, squeeze without leaning back.",
        alternatives: alternatives.row,
        progressionRule: { kind: "double-progression", incrementKg: 2.5, aggressiveIncrementKg: 5 }
      },
      {
        id: "shoulder-press",
        name: "Machine Shoulder Press",
        muscleGroup: "shoulders",
        type: "compound",
        targetWeightKg: 40,
        targetSets: 3,
        targetReps: "6-8",
        targetRir: 2,
        restSeconds: 120,
        durationMinutes: 8,
        met: 5,
        note: "Stop just short of shoulder irritation.",
        alternatives: [
          { id: "db-shoulder-press", name: "Dumbbell Shoulder Press", note: "Use smaller jumps per dumbbell." },
          { id: "landmine-press", name: "Landmine Press", note: "Shoulder-friendly pressing angle." }
        ],
        progressionRule: { kind: "double-progression", incrementKg: 2.5, aggressiveIncrementKg: 5 }
      },
      {
        id: "low-incline-cable-fly",
        name: "Low Incline Cable Fly",
        muscleGroup: "chest",
        type: "isolation",
        targetWeightKg: 15,
        targetSets: 2,
        targetReps: "12-15",
        targetRir: 2,
        restSeconds: 60,
        durationMinutes: 5,
        met: 3.8,
        note: "Upper chest top-up. Stop before shoulders take over.",
        alternatives: [
          { id: "pec-deck", name: "Pec Deck", note: "Stable chest isolation." },
          { id: "push-up", name: "Controlled Push-Up", note: "Use slow reps if cables are busy." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 1.25, topRepTarget: 15 }
      },
      {
        id: "incline-walk-mon",
        name: "Incline Treadmill Walk",
        muscleGroup: "cardio",
        type: "cardio",
        targetWeightKg: 0,
        targetSets: 1,
        targetReps: "20-25 min",
        targetRir: 3,
        restSeconds: 0,
        durationMinutes: 25,
        met: 6.2,
        note: "5-6 km/h, incline set in Settings.",
        alternatives: [
          { id: "outdoor-walk", name: "Outdoor Fast Walk", note: "Keep breathing controlled." },
          { id: "bike-zone2", name: "Bike Zone 2", note: "Use steady conversational pace." }
        ],
        progressionRule: { kind: "cardio", incrementKg: 0 }
      }
    ]
  },
  {
    id: "arms-delts-pump",
    day: "tuesday",
    title: "Arms / Delts / Pump",
    focus: "Low joint stress volume for shoulders and arms",
    exercises: [
      {
        id: "lateral-raise",
        name: "Cable Lateral Raise",
        muscleGroup: "shoulders",
        type: "isolation",
        targetWeightKg: 7.5,
        targetSets: 4,
        targetReps: "12-18",
        targetRir: 2,
        restSeconds: 60,
        durationMinutes: 7,
        met: 3.5,
        note: "Lead with elbows, pause at shoulder height.",
        alternatives: [
          { id: "db-lateral-raise", name: "Dumbbell Lateral Raise", note: "Use strict form." },
          { id: "machine-lateral-raise", name: "Machine Lateral Raise", note: "Great when cables are taken." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 1.25, topRepTarget: 18 }
      },
      {
        id: "db-curl",
        name: "Dumbbell Curl",
        muscleGroup: "biceps",
        type: "isolation",
        targetWeightKg: 12.5,
        targetSets: 3,
        targetReps: "10-15",
        targetRir: 1,
        restSeconds: 60,
        durationMinutes: 6,
        met: 3.5,
        note: "No hip drive. Own the eccentric.",
        alternatives: alternatives.curl,
        progressionRule: { kind: "reps-first", incrementKg: 1.25, topRepTarget: 15 }
      },
      {
        id: "triceps-pushdown",
        name: "Triceps Pushdown",
        muscleGroup: "triceps",
        type: "isolation",
        targetWeightKg: 32.5,
        targetSets: 3,
        targetReps: "10-15",
        targetRir: 1,
        restSeconds: 60,
        durationMinutes: 6,
        met: 3.5,
        note: "Elbows pinned. Full lockout.",
        alternatives: alternatives.triceps,
        progressionRule: { kind: "reps-first", incrementKg: 2.5, topRepTarget: 15 }
      },
      {
        id: "hammer-curl",
        name: "Hammer Curl",
        muscleGroup: "biceps",
        type: "isolation",
        targetWeightKg: 12.5,
        targetSets: 2,
        targetReps: "10-14",
        targetRir: 2,
        restSeconds: 60,
        durationMinutes: 4,
        met: 3.4,
        note: "Brachialis/forearm support without heavy fatigue.",
        alternatives: [
          { id: "rope-hammer-curl", name: "Rope Hammer Curl", note: "Cable option with steady tension." },
          { id: "cross-body-curl", name: "Cross Body Curl", note: "Use dumbbells if cable is busy." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 1.25, topRepTarget: 14 }
      },
      {
        id: "overhead-triceps-extension",
        name: "Overhead Cable Extension",
        muscleGroup: "triceps",
        type: "isolation",
        targetWeightKg: 25,
        targetSets: 2,
        targetReps: "10-15",
        targetRir: 2,
        restSeconds: 60,
        durationMinutes: 4,
        met: 3.4,
        note: "Long-head triceps top-up. Keep elbows steady.",
        alternatives: [
          { id: "single-arm-overhead-extension", name: "Single Arm Overhead Extension", note: "Match reps per side." },
          { id: "skull-crusher", name: "EZ-Bar Skull Crusher", note: "Use only if elbows feel good." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 2.5, topRepTarget: 15 }
      },
      {
        id: "face-pull",
        name: "Face Pull",
        muscleGroup: "shoulders",
        type: "isolation",
        targetWeightKg: 22.5,
        targetSets: 3,
        targetReps: "12-20",
        targetRir: 2,
        restSeconds: 60,
        durationMinutes: 5,
        met: 3.5,
        note: "Rear delts and shoulder health.",
        alternatives: [
          { id: "reverse-pec-deck", name: "Reverse Pec Deck", note: "Steady rear delt work." },
          { id: "band-pull-apart", name: "Band Pull-Apart", note: "Use as a light substitute." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 2.5, topRepTarget: 20 }
      },
      {
        id: "incline-walk-tue",
        name: "Incline Treadmill Walk",
        muscleGroup: "cardio",
        type: "cardio",
        targetWeightKg: 0,
        targetSets: 1,
        targetReps: "20-25 min",
        targetRir: 3,
        restSeconds: 0,
        durationMinutes: 25,
        met: 6.2,
        note: "5-6 km/h, calm finish.",
        alternatives: [
          { id: "outdoor-walk", name: "Outdoor Fast Walk", note: "Keep it easy to repeat." },
          { id: "bike-zone2", name: "Bike Zone 2", note: "Steady cardio backup." }
        ],
        progressionRule: { kind: "cardio", incrementKg: 0 }
      }
    ]
  },
  {
    id: "lower-strength",
    day: "thursday",
    title: "Lower Strength + Posterior",
    focus: "Leg strength, hamstrings, calves, manageable fatigue",
    exercises: [
      {
        id: "leg-press",
        name: "Leg Press",
        muscleGroup: "quads",
        type: "compound",
        targetWeightKg: 150,
        targetSets: 4,
        targetReps: "8-10",
        targetRir: 2,
        restSeconds: 150,
        durationMinutes: 10,
        met: 5.8,
        note: "Deep controlled reps, no ego loading.",
        alternatives: [
          { id: "hack-squat", name: "Hack Squat", note: "Similar quad focus." },
          { id: "goblet-squat", name: "Goblet Squat", note: "Use if machines are packed." }
        ],
        progressionRule: { kind: "double-progression", incrementKg: 5, aggressiveIncrementKg: 10 }
      },
      {
        id: "rdl",
        name: "Romanian Deadlift",
        muscleGroup: "hamstrings",
        type: "compound",
        targetWeightKg: 80,
        targetSets: 3,
        targetReps: "6-8",
        targetRir: 2,
        restSeconds: 150,
        durationMinutes: 9,
        met: 5.8,
        note: "Hinge, lats tight, hamstring stretch.",
        alternatives: [
          { id: "db-rdl", name: "Dumbbell RDL", note: "Use if bars are busy." },
          { id: "seated-leg-curl", name: "Seated Leg Curl", note: "Lower fatigue alternative." }
        ],
        progressionRule: { kind: "double-progression", incrementKg: 2.5, aggressiveIncrementKg: 5 }
      },
      {
        id: "leg-curl",
        name: "Seated Leg Curl",
        muscleGroup: "hamstrings",
        type: "isolation",
        targetWeightKg: 45,
        targetSets: 3,
        targetReps: "10-15",
        targetRir: 1,
        restSeconds: 75,
        durationMinutes: 6,
        met: 3.8,
        note: "Pause squeezed, slow return.",
        alternatives: [
          { id: "lying-leg-curl", name: "Lying Leg Curl", note: "Same target." },
          { id: "stability-ball-curl", name: "Stability Ball Curl", note: "Emergency substitute." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 2.5, topRepTarget: 15 }
      },
      {
        id: "bulgarian-split-squat",
        name: "Bulgarian Split Squat",
        muscleGroup: "quads",
        type: "compound",
        targetWeightKg: 20,
        targetSets: 4,
        targetReps: "8-10 each",
        targetRir: 2,
        restSeconds: 90,
        durationMinutes: 8,
        met: 5,
        note: "Quad and glute stimulus with moderate load.",
        alternatives: [
          { id: "leg-extension", name: "Leg Extension", note: "Lower fatigue quad option." },
          { id: "walking-lunge", name: "Walking Lunge", note: "Use controlled steps." }
        ],
        progressionRule: { kind: "double-progression", incrementKg: 2.5, aggressiveIncrementKg: 5 }
      },
      {
        id: "back-extension",
        name: "Back Extension",
        muscleGroup: "hamstrings",
        type: "compound",
        targetWeightKg: 10,
        targetSets: 2,
        targetReps: "10-15",
        targetRir: 2,
        restSeconds: 75,
        durationMinutes: 5,
        met: 4,
        note: "Posterior chain support. Hinge through hips.",
        alternatives: [
          { id: "hip-thrust", name: "Hip Thrust", note: "Glute/posterior option." },
          { id: "cable-pull-through", name: "Cable Pull Through", note: "Low back friendly." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 2.5, topRepTarget: 15 }
      },
      {
        id: "standing-calf",
        name: "Standing Calf Raise",
        muscleGroup: "calves",
        type: "isolation",
        targetWeightKg: 55,
        targetSets: 4,
        targetReps: "10-15",
        targetRir: 1,
        restSeconds: 60,
        durationMinutes: 6,
        met: 3.5,
        note: "Full stretch, hard top squeeze.",
        alternatives: [
          { id: "seated-calf", name: "Seated Calf Raise", note: "Soleus emphasis." },
          { id: "leg-press-calf", name: "Leg Press Calf Raise", note: "Fast setup." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 2.5, topRepTarget: 15 }
      },
      {
        id: "seated-calf",
        name: "Seated Calf Raise",
        muscleGroup: "calves",
        type: "isolation",
        targetWeightKg: 40,
        targetSets: 2,
        targetReps: "12-18",
        targetRir: 2,
        restSeconds: 60,
        durationMinutes: 4,
        met: 3.5,
        note: "Soleus top-up. Full stretch each rep.",
        alternatives: [
          { id: "leg-press-calf", name: "Leg Press Calf Raise", note: "Good backup." },
          { id: "single-leg-calf", name: "Single Leg Calf Raise", note: "Use bodyweight if busy." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 2.5, topRepTarget: 18 }
      },
      {
        id: "incline-walk-thu",
        name: "Incline Treadmill Walk",
        muscleGroup: "cardio",
        type: "cardio",
        targetWeightKg: 0,
        targetSets: 1,
        targetReps: "20-25 min",
        targetRir: 3,
        restSeconds: 0,
        durationMinutes: 25,
        met: 6.2,
        note: "5-6 km/h, incline set in Settings.",
        alternatives: [
          { id: "outdoor-walk", name: "Outdoor Fast Walk", note: "Keep steps high." },
          { id: "bike-zone2", name: "Bike Zone 2", note: "Use if legs are sore." }
        ],
        progressionRule: { kind: "cardio", incrementKg: 0 }
      }
    ]
  },
  {
    id: "upper-hypertrophy",
    day: "friday",
    title: "Upper Hypertrophy",
    focus: "Upper chest, delts, arms, back width",
    exercises: [
      {
        id: "incline-db-press",
        name: "Incline Dumbbell Press",
        muscleGroup: "chest",
        type: "compound",
        targetWeightKg: 27.5,
        targetSets: 4,
        targetReps: "8-12",
        targetRir: 2,
        restSeconds: 120,
        durationMinutes: 9,
        met: 5,
        note: "Upper chest priority. Smooth reps.",
        alternatives: [
          { id: "incline-machine-press", name: "Incline Machine Press", note: "Stable upper chest substitute." },
          { id: "low-incline-smith", name: "Low Incline Smith Press", note: "Controlled press path." }
        ],
        progressionRule: { kind: "double-progression", incrementKg: 1.25, aggressiveIncrementKg: 2.5 }
      },
      {
        id: "chest-supported-row",
        name: "Chest Supported Row",
        muscleGroup: "back",
        type: "compound",
        targetWeightKg: 55,
        targetSets: 4,
        targetReps: "8-12",
        targetRir: 2,
        restSeconds: 120,
        durationMinutes: 8,
        met: 4.8,
        note: "Drive elbows back, no lower back fatigue.",
        alternatives: alternatives.row,
        progressionRule: { kind: "double-progression", incrementKg: 2.5, aggressiveIncrementKg: 5 }
      },
      {
        id: "wide-pulldown",
        name: "Wide Grip Pulldown",
        muscleGroup: "back",
        type: "compound",
        targetWeightKg: 60,
        targetSets: 3,
        targetReps: "10-12",
        targetRir: 2,
        restSeconds: 90,
        durationMinutes: 7,
        met: 4.8,
        note: "Back width, chest up, full stretch.",
        alternatives: alternatives.pulldown,
        progressionRule: { kind: "double-progression", incrementKg: 2.5, aggressiveIncrementKg: 5 }
      },
      {
        id: "superset-arms",
        name: "Curl + Pushdown Superset",
        muscleGroup: "biceps",
        type: "isolation",
        targetWeightKg: 20,
        targetSets: 3,
        targetReps: "10-15 each",
        targetRir: 1,
        restSeconds: 75,
        durationMinutes: 8,
        met: 3.8,
        note: "Move fast, clean reps, big pump.",
        alternatives: [
          { id: "preacher-rope-superset", name: "Preacher Curl + Rope Pushdown", note: "Same arm volume." },
          { id: "cable-curl-overhead-ext", name: "Cable Curl + Overhead Extension", note: "Cable-only option." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 1.25, topRepTarget: 15 }
      },
      {
        id: "cable-crunch-fri",
        name: "Cable Crunch",
        muscleGroup: "core",
        type: "core",
        targetWeightKg: 35,
        targetSets: 3,
        targetReps: "10-15",
        targetRir: 2,
        restSeconds: 60,
        durationMinutes: 5,
        met: 3.5,
        note: "Core stimulus for bracing, not waist-thickening volume.",
        alternatives: [
          { id: "dead-bug", name: "Dead Bug", note: "Spine-friendly core." },
          { id: "plank", name: "Plank", note: "Use timed sets." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 2.5, topRepTarget: 15 }
      },
      {
        id: "incline-walk-fri",
        name: "Incline Treadmill Walk",
        muscleGroup: "cardio",
        type: "cardio",
        targetWeightKg: 0,
        targetSets: 1,
        targetReps: "20-25 min",
        targetRir: 3,
        restSeconds: 0,
        durationMinutes: 25,
        met: 6.2,
        note: "5-6 km/h, finish the week.",
        alternatives: [
          { id: "outdoor-walk", name: "Outdoor Fast Walk", note: "Simple backup." },
          { id: "bike-zone2", name: "Bike Zone 2", note: "Lower impact option." }
        ],
        progressionRule: { kind: "cardio", incrementKg: 0 }
      }
    ]
  },
  {
    id: "saturday-optional",
    day: "saturday",
    title: "Mobility + Posture + Lower Body Pump",
    focus: "Low-fatigue mobility, posture, lower-body blood flow, calves, optional walking",
    exercises: [
      {
        id: "chin-tuck",
        name: "Chin Tuck",
        muscleGroup: "recovery",
        type: "core",
        targetWeightKg: 0,
        targetSets: 2,
        targetReps: "8-12 slow reps",
        targetRir: 4,
        restSeconds: 30,
        durationMinutes: 3,
        met: 2.5,
        note: "Back of head tall, make a double-chin without looking down.",
        alternatives: [
          { id: "supine-chin-tuck", name: "Supine Chin Tuck", note: "Do it lying down if standing version feels awkward." },
          { id: "wall-chin-tuck", name: "Wall Chin Tuck", note: "Use wall feedback." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 15 }
      },
      {
        id: "thoracic-extension",
        name: "Thoracic Extension",
        muscleGroup: "recovery",
        type: "core",
        targetWeightKg: 0,
        targetSets: 2,
        targetReps: "8-10 breaths",
        targetRir: 4,
        restSeconds: 30,
        durationMinutes: 4,
        met: 2.5,
        note: "Use wall, couch edge, or rolled towel. Extend upper back, not lower back.",
        alternatives: [
          { id: "open-book", name: "Open Book Rotation", note: "Good garden/mat alternative." },
          { id: "prayer-stretch", name: "Prayer Stretch", note: "Use couch or bench." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 10 }
      },
      {
        id: "hip-90-90",
        name: "90/90 Hip Switch",
        muscleGroup: "recovery",
        type: "core",
        targetWeightKg: 0,
        targetSets: 2,
        targetReps: "6-8 each side",
        targetRir: 4,
        restSeconds: 30,
        durationMinutes: 4,
        met: 2.5,
        note: "Move slowly through the hips. Keep this as mobility, not a stretch contest.",
        alternatives: [
          { id: "seated-hip-switch", name: "Seated Hip Switch", note: "Use hands behind you for support." },
          { id: "half-kneeling-hip-flexor", name: "Half-Kneeling Hip Flexor Mobilization", note: "Gentle glute squeeze, ribs down." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 8 }
      },
      {
        id: "ankle-knee-to-wall",
        name: "Knee-to-Wall Ankle Rock",
        muscleGroup: "recovery",
        type: "core",
        targetWeightKg: 0,
        targetSets: 2,
        targetReps: "8-12 each side",
        targetRir: 4,
        restSeconds: 30,
        durationMinutes: 4,
        met: 2.3,
        note: "Heel down, knee tracks over toes. Stop before pinching.",
        alternatives: [
          { id: "standing-calf-mobility", name: "Standing Calf Mobility Rock", note: "Use a wall or post for balance." },
          { id: "ankle-circles", name: "Ankle Circles", note: "Easy option if ankles feel stiff." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 12 }
      },
      {
        id: "wall-slide",
        name: "Wall Slide",
        muscleGroup: "recovery",
        type: "core",
        targetWeightKg: 0,
        targetSets: 2,
        targetReps: "8-12",
        targetRir: 4,
        restSeconds: 30,
        durationMinutes: 4,
        met: 2.5,
        note: "Ribs down, forearms slide up only as far as shoulders allow.",
        alternatives: [
          { id: "floor-angels", name: "Floor Angels", note: "Use floor if wall position is tight." },
          { id: "band-dislocate", name: "Band Shoulder Pass-Through", note: "Use very light tension." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 12 }
      },
      {
        id: "doorway-stretch",
        name: "Doorway Stretch",
        muscleGroup: "recovery",
        type: "core",
        targetWeightKg: 0,
        targetSets: 2,
        targetReps: "30-45 sec",
        targetRir: 4,
        restSeconds: 30,
        durationMinutes: 4,
        met: 2.3,
        note: "Open chest gently. No aggressive shoulder position.",
        alternatives: [
          { id: "corner-pec-stretch", name: "Corner Pec Stretch", note: "Use a room corner." },
          { id: "floor-pec-stretch", name: "Floor Pec Stretch", note: "Use mat/garden surface." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 45 }
      },
      {
        id: "dead-bug-home",
        name: "Dead Bug",
        muscleGroup: "core",
        type: "core",
        targetWeightKg: 0,
        targetSets: 3,
        targetReps: "8-10 each",
        targetRir: 3,
        restSeconds: 45,
        durationMinutes: 5,
        met: 3.2,
        note: "Low back stays down. Slow opposite arm/leg reach.",
        alternatives: [
          { id: "bird-dog", name: "Bird Dog", note: "Use if floor space is easier outside." },
          { id: "forearm-plank", name: "Forearm Plank", note: "Use timed sets." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 10 }
      },
      {
        id: "dead-hang",
        name: "Dead Hang",
        muscleGroup: "recovery",
        type: "compound",
        targetWeightKg: 0,
        targetSets: 3,
        targetReps: "15-30 sec",
        targetRir: 4,
        restSeconds: 60,
        durationMinutes: 5,
        met: 3.5,
        note: "Use the garage bar. Passive hang if shoulders feel good; feet assisted if needed.",
        alternatives: [
          { id: "feet-assisted-hang", name: "Feet Assisted Hang", note: "Keep toes on floor/chair." },
          { id: "lat-prayer-stretch", name: "Lat Prayer Stretch", note: "Use couch or bench if hanging is not available." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 30 }
      },
      {
        id: "scapular-pull-up",
        name: "Scapular Pull-Up",
        muscleGroup: "recovery",
        type: "compound",
        targetWeightKg: 0,
        targetSets: 2,
        targetReps: "6-10",
        targetRir: 3,
        restSeconds: 60,
        durationMinutes: 5,
        met: 4,
        note: "Small controlled shoulder-blade movement. Do not turn it into a pull-up test.",
        alternatives: [
          { id: "band-scap-row", name: "Band Scap Row", note: "Use band if available." },
          { id: "prone-y-raise", name: "Prone Y Raise", note: "Floor-based option." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 10 }
      },
      {
        id: "bulgarian-split-squat-pump",
        name: "Bulgarian Split Squat",
        muscleGroup: "quads",
        type: "compound",
        targetWeightKg: 20,
        maximumWeightKg: 20,
        targetSets: 2,
        targetReps: "15 reps each leg",
        targetRir: 3,
        restSeconds: 60,
        durationMinutes: 7,
        met: 4.5,
        note: "Use bodyweight or two 10 kg dumbbells. Quads and glutes pump; leave fresh.",
        alternatives: [
          { id: "bodyweight-split-squat", name: "Bodyweight Split Squat", note: "Use if balance or joints need an easier setup." },
          { id: "rear-foot-low-split-squat", name: "Low Rear-Foot Split Squat", note: "Use a lower support to reduce hip stress." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 15 }
      },
      {
        id: "db-rdl-pump",
        name: "Dumbbell Romanian Deadlift",
        muscleGroup: "hamstrings",
        type: "compound",
        targetWeightKg: 20,
        maximumWeightKg: 20,
        targetSets: 3,
        targetReps: "12-15",
        targetRir: 3,
        restSeconds: 60,
        durationMinutes: 7,
        met: 4.5,
        note: "Use two 10 kg dumbbells. Hamstrings and glutes hinge; no grind reps.",
        alternatives: [
          { id: "single-db-rdl", name: "Single Dumbbell Romanian Deadlift", note: "Use one dumbbell if fatigue is high." },
          { id: "hip-hinge-drill", name: "Hip Hinge Drill", note: "Bodyweight patterning if hamstrings are sore." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 15 }
      },
      {
        id: "reverse-lunge-pump",
        name: "Walking Lunge or Reverse Lunge",
        muscleGroup: "quads",
        type: "compound",
        targetWeightKg: 0,
        targetSets: 2,
        targetReps: "20 total steps",
        targetRir: 3,
        restSeconds: 60,
        durationMinutes: 6,
        met: 4.5,
        note: "Choose walking or reverse lunges. Quads and glutes; use bodyweight or dumbbells.",
        alternatives: [
          { id: "reverse-lunge", name: "Reverse Lunge", note: "Often friendlier on knees." },
          { id: "walking-lunge", name: "Walking Lunge", note: "Use controlled steps and posture." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 20 }
      },
      {
        id: "single-leg-calf-pump",
        name: "Standing Single-Leg Calf Raise",
        muscleGroup: "calves",
        type: "isolation",
        targetWeightKg: 10,
        maximumWeightKg: 10,
        targetSets: 4,
        targetReps: "15-20 reps each side",
        targetRir: 1,
        restSeconds: 45,
        durationMinutes: 8,
        met: 3.8,
        note: "Hold a 10 kg dumbbell when possible. Last set close to failure; full stretch and top squeeze.",
        alternatives: [
          { id: "bodyweight-single-leg-calf", name: "Bodyweight Single Leg Calf Raise", note: "Use if calves or Achilles feel tender." },
          { id: "two-leg-calf-raise", name: "Two-Leg Calf Raise", note: "Use slow tempo if single-leg balance is poor." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 20 }
      },
      {
        id: "glute-bridge-pump",
        name: "Glute Bridge",
        muscleGroup: "glutes",
        type: "compound",
        targetWeightKg: 0,
        targetSets: 3,
        targetReps: "20",
        targetRir: 3,
        restSeconds: 45,
        durationMinutes: 6,
        met: 3.8,
        note: "Hold the top contraction for 2-3 seconds. Use bodyweight; add a dumbbell only if it stays easy.",
        alternatives: [
          { id: "single-leg-glute-bridge", name: "Single Leg Glute Bridge", note: "Use only if regular bridges are too easy and hips stay level." },
          { id: "hip-thrust-couch", name: "Couch Hip Thrust", note: "Use a stable couch or bench." }
        ],
        progressionRule: { kind: "reps-first", incrementKg: 0, topRepTarget: 20 }
      },
      {
        id: "walk-sat-optional",
        name: "Optional Light Walk",
        muscleGroup: "cardio",
        type: "cardio",
        targetWeightKg: 0,
        targetSets: 1,
        targetReps: "15-20 min",
        targetRir: 4,
        restSeconds: 0,
        durationMinutes: 20,
        met: 3.5,
        note: "Optional only. Easy walk for recovery and blood flow, not conditioning pressure.",
        alternatives: [
          { id: "garden-walk", name: "Garden Walk", note: "Keep it relaxed." },
          { id: "skip-conditioning", name: "Skip Conditioning", note: "Use this if recovery needs priority." }
        ],
        progressionRule: { kind: "cardio", incrementKg: 0 }
      }
    ]
  }
];
