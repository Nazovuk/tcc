import { Exercise } from "@/lib/types";

type MediaSource = "user-supplied" | "ai-generated" | "unavailable";

export interface ExerciseMedia {
  exerciseId: string;
  thumbnailSrc?: string;
  guideSrc?: string;
  alt: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string[];
  formCues: string[];
  attribution: {
    source: MediaSource;
    licence: string;
    note: string;
  };
  mediaType: "static-image" | "none";
  qualityStatus: "approved-user-supplied" | "reviewed-generated" | "incomplete";
}

type MediaSeed = Omit<ExerciseMedia, "exerciseId">;

const assets = "/exercise-media/optimized";

function image(
  asset: string,
  alt: string,
  primaryMuscles: string[],
  secondaryMuscles: string[],
  equipment: string[],
  formCues: string[],
  guideAsset = asset
): MediaSeed {
  return {
    thumbnailSrc: `${assets}/cards/${asset}.webp`,
    guideSrc: `${assets}/guides/${guideAsset}.webp`,
    alt,
    primaryMuscles,
    secondaryMuscles,
    equipment,
    formCues,
    attribution: {
      source: "user-supplied",
      licence: "User-supplied media; source and licence metadata not provided.",
      note: "Stored locally in the TCC application."
    },
    mediaType: "static-image",
    qualityStatus: "approved-user-supplied"
  };
}

const mediaSeeds: Record<string, MediaSeed> = {
  "machine-chest-press": image("machine-chest-press", "Seated machine chest press", ["chest"], ["triceps", "shoulders"], ["selectorised-machine"], ["Keep your back against the pad", "Keep wrists aligned with forearms", "Control the return"]),
  "incline-machine-press": image("incline-machine-press", "Incline machine chest press", ["chest"], ["triceps", "shoulders"], ["selectorised-machine"], ["Keep your back supported", "Press without shrugging", "Lower under control"]),
  "pec-deck": image("pec-deck-fly", "Pec deck chest fly", ["chest"], ["shoulders"], ["selectorised-machine"], ["Keep your back against the pad", "Use a comfortable shoulder range", "Bring the handles together smoothly"]),
  "leg-extension": image("leg-extension", "Seated machine leg extension", ["quads"], [], ["selectorised-machine"], ["Align your knees with the machine pivot", "Keep your hips against the seat", "Extend and lower under control"]),
  "lying-leg-curl": image("lying-leg-curl", "Lying machine leg curl", ["hamstrings"], ["calves"], ["selectorised-machine"], ["Align your knees with the machine pivot", "Keep your hips against the pad", "Curl and lower smoothly"]),
  "neutral-grip-lat-pulldown": image("neutral-grip-lat-pulldown", "Neutral-grip lat pulldown", ["back"], ["biceps"], ["cable pulldown"], ["Use the neutral-grip handle", "Pull your elbows down without swinging", "Control the return overhead"]),
  "db-lateral-raise": {
    ...image("dumbbell-lateral-raise", "Standing dumbbell lateral raise: starting and shoulder-height positions", ["shoulders"], [], ["dumbbells"], ["Keep a slight bend in your elbows", "Raise your arms to shoulder height", "Lower without swinging or shrugging"]),
    attribution: { source: "ai-generated", licence: "Generated for TCC using OpenAI image generation.", note: "Illustrated dumbbell variant; visually reviewed before publication." },
    qualityStatus: "reviewed-generated"
  },
  "bench-press": image("bench-press", "Barbell bench press", ["chest"], ["triceps", "shoulders"], ["barbell", "bench"], ["Shoulder blades set", "Touch lower chest", "Press in a slight arc"]),
  "lat-pulldown": image("lat-pulldown", "Lat pulldown", ["back"], ["biceps"], ["cable pulldown"], ["Ribs down", "Elbows drive to pockets", "No torso swing"]),
  "seated-row": image("seated-cable-row", "Seated cable row", ["back"], ["biceps"], ["cable row"], ["Chest tall", "Pull elbows back", "Pause without leaning"]),
  "shoulder-press": image("machine-shoulder-press", "Machine shoulder press", ["shoulders"], ["triceps"], ["shoulder press machine"], ["Stack wrists over elbows", "Stop before irritation", "Control the lower"]),
  "low-incline-cable-fly": image("low-incline-cable-fly", "Cable fly for chest", ["chest"], ["shoulders"], ["cables", "incline bench"], ["Soft elbows", "Meet hands above chest", "Stop before shoulders roll"]),
  "incline-walk-mon": image("incline-treadmill-walk", "Incline treadmill walk", ["cardio"], ["calves", "glutes"], ["treadmill"], ["Tall posture", "Easy breathing", "Smooth stride"]),
  "lateral-raise": image("cable-lateral-raise", "Cable lateral raise", ["shoulders"], [], ["cable"], ["Lead with elbows", "Pause at shoulder height", "No shrugging"]),
  "db-curl": image("dumbbell-curl", "Standing dumbbell curl", ["biceps"], ["forearms"], ["dumbbells"], ["Elbows stay near ribs", "No swinging", "Lower slowly"]),
  "triceps-pushdown": image("rope-triceps-pushdown", "Rope triceps pushdown", ["triceps"], [], ["cable stack"], ["Elbows pinned", "Spread rope at bottom", "Control return"]),
  "hammer-curl": image("hammer-curl", "Hammer curl", ["biceps"], ["forearms"], ["dumbbells"], ["Thumbs up grip", "Quiet shoulders", "Match both sides"]),
  "overhead-triceps-extension": image("overhead-rope-extension", "Overhead rope triceps extension", ["triceps"], ["core"], ["cable stack"], ["Elbows forward", "Stretch long head", "Brace ribs down"]),
  "face-pull": image("face-pull", "Cable face pull", ["shoulders"], ["upper back"], ["cable stack"], ["Pull toward eyes", "Elbows high", "Rotate thumbs back"]),
  "incline-walk-tue": image("incline-treadmill-walk", "Incline treadmill walk", ["cardio"], ["calves", "glutes"], ["treadmill"], ["Tall posture", "Easy breathing", "Smooth stride"]),
  "leg-press": image("leg-press", "Leg press", ["quads"], ["glutes"], ["leg press"], ["Mid-foot pressure", "Knees track toes", "No hip lift"]),
  rdl: image("romanian-deadlift", "Romanian deadlift", ["hamstrings"], ["glutes", "back"], ["barbell"], ["Hips back", "Soft knees", "Lats tight"]),
  "leg-curl": image("seated-leg-curl", "Seated leg curl", ["hamstrings"], [], ["leg curl machine"], ["Line knee with pivot", "Curl smoothly", "Control the return"]),
  "bulgarian-split-squat": image("bulgarian-split-squat", "Bulgarian split squat", ["quads"], ["glutes"], ["dumbbells", "bench"], ["Front foot planted", "Torso controlled", "Knee tracks toes"]),
  "back-extension": image("back-extension", "Back extension", ["hamstrings"], ["glutes", "lower back"], ["back extension bench"], ["Move through hips", "Neutral neck", "Squeeze glutes at top"]),
  "standing-calf": image("standing-calf-raise", "Standing calf raise", ["calves"], [], ["calf raise machine"], ["Full stretch", "Rise tall", "Pause at top"]),
  "seated-calf": image("seated-calf-raise", "Seated calf raise", ["calves"], [], ["seated calf machine"], ["Load over knees", "Full stretch", "Slow lower"]),
  "incline-walk-thu": image("incline-treadmill-walk", "Incline treadmill walk", ["cardio"], ["calves", "glutes"], ["treadmill"], ["Tall posture", "Easy breathing", "Smooth stride"]),
  "incline-db-press": image("incline-dumbbell-press", "Incline dumbbell press", ["chest"], ["shoulders", "triceps"], ["dumbbells", "incline bench"], ["Elbows under wrists", "Press slightly inward", "Control depth"]),
  "chest-supported-row": image("chest-supported-row", "Chest-supported dumbbell row", ["back"], ["biceps"], ["row bench", "dumbbells"], ["Chest stays planted", "Pull elbows back", "No neck strain"]),
  "wide-pulldown": image("wide-grip-lat-pulldown", "Wide-grip lat pulldown", ["back"], ["biceps"], ["cable pulldown"], ["Wide but comfortable grip", "Elbows down", "No swinging"]),
  "superset-arms": image("dumbbell-curl", "Dumbbell curl used as the curl portion of the arm superset", ["biceps", "triceps"], ["forearms"], ["dumbbells", "cable"], ["Strict curl", "Elbows still", "Smooth pushdown"]),
  "cable-crunch-fri": image("cable-crunch", "Cable crunch", ["core"], [], ["cable stack"], ["Curl ribs toward pelvis", "Hips stay quiet", "Exhale into crunch"]),
  "incline-walk-fri": image("incline-treadmill-walk", "Incline treadmill walk", ["cardio"], ["calves", "glutes"], ["treadmill"], ["Tall posture", "Easy breathing", "Smooth stride"]),
  "chin-tuck": image("chin-tuck", "Chin tuck", ["neck posture"], ["upper back"], ["bodyweight"], ["Long neck", "Slide chin back", "Do not tilt head"]),
  "thoracic-extension": image("thoracic-extension", "Thoracic extension", ["thoracic spine"], ["lats"], ["bench or chair"], ["Extend upper back", "Breathe slowly", "Keep ribs controlled"]),
  "hip-90-90": image("90-90-hip-switch", "90/90 hip switch", ["hips"], ["glutes"], ["bodyweight"], ["Sit tall", "Rotate under control", "Use hands if needed"]),
  "ankle-knee-to-wall": image("knee-to-wall-ankle-rock", "Knee-to-wall ankle rock", ["ankles"], ["calves"], ["wall"], ["Heel stays down", "Knee tracks toes", "Gentle range"]),
  "wall-slide": image("wall-slide", "Wall slide", ["shoulders"], ["upper back"], ["wall"], ["Ribs down", "Slide smoothly", "Keep wrists close"]),
  "doorway-stretch": image("doorway-stretch", "Doorway chest stretch", ["chest"], ["shoulders"], ["doorway"], ["Forearm on frame", "Step through gently", "No shoulder pinch"]),
  "dead-bug-home": image("dead-bug", "Dead bug", ["core"], ["hip flexors"], ["bodyweight"], ["Low back quiet", "Opposite arm and leg", "Slow exhale"]),
  "dead-hang": image("dead-hang", "Dead hang", ["grip", "lats"], ["shoulders"], ["pull-up bar"], ["Active shoulders if needed", "Breathe calmly", "Feet assist if needed"]),
  "scapular-pull-up": image("scapular-pull-up", "Scapular pull-up", ["upper back"], ["lats"], ["pull-up bar"], ["Arms straight", "Pull shoulder blades down", "Small controlled range"]),
  "bulgarian-split-squat-pump": image("bulgarian-split-squat", "Bulgarian split squat", ["quads"], ["glutes"], ["two 10 kg dumbbells", "bodyweight"], ["Smooth tempo", "Leave reps in reserve", "Stable front foot"]),
  "db-rdl-pump": image("dumbbell-romanian-deadlift", "Dumbbell Romanian deadlift", ["hamstrings"], ["glutes"], ["two 10 kg dumbbells"], ["Hips back", "Dumbbells close", "Soft knees"]),
  "reverse-lunge-pump": image("walking-lunge", "Walking lunge", ["quads"], ["glutes"], ["bodyweight", "dumbbells"], ["Long steady step", "Push through front foot", "Stay tall"]),
  "single-leg-calf-pump": image("standing-single-leg-calf-raise", "Standing single-leg calf raise", ["calves"], [], ["one dumbbell", "step or floor"], ["Use support", "Full range", "Last set near failure"]),
  "glute-bridge-pump": image("glute-bridge", "Glute bridge", ["glutes"], ["hamstrings"], ["bodyweight"], ["Ribs down", "Drive through heels", "Hold top 2-3 seconds"]),
  "walk-sat-optional": image("incline-treadmill-walk", "Optional light treadmill walk", ["cardio"], ["recovery"], ["outdoors or treadmill"], ["Low intensity", "Relaxed breathing", "Stop if recovery needs priority"])
};

export function getExerciseMedia(exercise: Exercise): ExerciseMedia {
  const mediaId = exercise.catalogueId || exercise.id;
  // Some existing custom instances predate the matching catalogue reference.
  // This exact movement-only alias resolves media; it never links history or changes IDs.
  const legacyNeutralPulldown = !exercise.catalogueId && exercise.type === "compound" && exercise.muscleGroup === "back" && /^neutral[-\u2010-\u2011 ]grip lat pulldown$/i.test(exercise.name.trim());
  const configured = mediaSeeds[mediaId === "gym-db-rdl" ? "db-rdl-pump" : mediaId] || (legacyNeutralPulldown ? mediaSeeds["neutral-grip-lat-pulldown"] : undefined);
  return configured
    ? { exerciseId: exercise.id, ...configured, ...(mediaId === "gym-db-rdl" ? { equipment: ["dumbbells"] } : {}) }
    : {
      exerciseId: exercise.id,
      alt: `${exercise.name} reference image is not yet available`,
      primaryMuscles: [exercise.muscleGroup],
      secondaryMuscles: [],
      equipment: exercise.requiredEquipment?.length ? exercise.requiredEquipment : exercise.loadKind ? ["no external equipment"] : ["Not specified"],
      formCues: ["Move smoothly", "Use a comfortable range", "Stop if painful"],
      attribution: {
        source: "unavailable",
        licence: "No supplied media",
        note: "A visual reference has not yet been mapped."
      },
      mediaType: "none",
      qualityStatus: "incomplete"
    };
}
