import { Exercise } from "@/lib/types";

export type ExerciseMediaPattern =
  | "press"
  | "overhead-press"
  | "cable-fly"
  | "pull"
  | "row"
  | "raise"
  | "curl"
  | "triceps"
  | "squat"
  | "leg-press"
  | "leg-curl"
  | "hinge"
  | "lunge"
  | "calf"
  | "seated-calf"
  | "bridge"
  | "core"
  | "mobility"
  | "chin-tuck"
  | "thoracic"
  | "hip-rotation"
  | "ankle-mobility"
  | "wall-slide"
  | "doorway-stretch"
  | "hang"
  | "walk";

export interface ExerciseMedia {
  exerciseId: string;
  thumbnailSrc: string;
  demonstrationSrc: string;
  alt: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string[];
  formCues: string[];
  attribution: {
    source: "original-generated";
    licence: "Project-owned original SVG illustration";
    note: string;
  };
  pattern: ExerciseMediaPattern;
  startFrame?: string;
  endFrame?: string;
  mediaType: "two-position-original-svg";
  qualityStatus: "approved" | "placeholder-incomplete";
  fallbackSrc: string;
}

type MediaSeed = Omit<ExerciseMedia, "exerciseId" | "thumbnailSrc" | "demonstrationSrc" | "fallbackSrc" | "attribution">;

const mediaSeeds: Record<string, MediaSeed> = {
  "bench-press": media("press", "Bench press setup and press path", ["chest"], ["triceps", "shoulders"], ["barbell", "bench"], ["Shoulder blades set", "Touch lower chest", "Press in a slight arc"]),
  "lat-pulldown": media("pull", "Lat pulldown from overhead to upper chest", ["back"], ["biceps"], ["cable pulldown"], ["Ribs down", "Elbows drive to pockets", "No torso swing"]),
  "seated-row": media("row", "Seated cable row with neutral torso", ["back"], ["biceps"], ["cable row"], ["Chest tall", "Pull elbows back", "Pause without leaning"]),
  "shoulder-press": media("overhead-press", "Machine shoulder press path", ["shoulders"], ["triceps"], ["shoulder press machine"], ["Stack wrists over elbows", "Stop before irritation", "Control the lower"]),
  "low-incline-cable-fly": media("cable-fly", "Low incline cable fly arc", ["chest"], ["shoulders"], ["cables", "incline bench"], ["Soft elbows", "Meet hands above chest", "Stop before shoulders roll"]),
  "incline-walk-mon": media("walk", "Incline treadmill walking posture", ["cardio"], ["calves", "glutes"], ["treadmill"], ["Tall posture", "Easy breathing", "Smooth stride"]),
  "lateral-raise": media("raise", "Cable lateral raise to shoulder height", ["shoulders"], [], ["cable"], ["Lead with elbows", "Pause at shoulder height", "No shrugging"]),
  "db-curl": media("curl", "Standing dumbbell curl", ["biceps"], ["forearms"], ["dumbbells"], ["Elbows stay near ribs", "No swinging", "Lower slowly"]),
  "triceps-pushdown": media("triceps", "Cable triceps pushdown", ["triceps"], [], ["cable stack"], ["Elbows pinned", "Spread rope at bottom", "Control return"]),
  "hammer-curl": media("curl", "Neutral grip hammer curl", ["biceps"], ["forearms"], ["dumbbells"], ["Thumbs up grip", "Quiet shoulders", "Match both sides"]),
  "overhead-triceps-extension": media("triceps", "Overhead cable triceps extension", ["triceps"], ["core"], ["cable stack"], ["Elbows forward", "Stretch long head", "Brace ribs down"]),
  "face-pull": media("pull", "Face pull to eye level", ["shoulders"], ["upper back"], ["cable stack"], ["Pull toward eyes", "Elbows high", "Rotate thumbs back"]),
  "incline-walk-tue": media("walk", "Incline treadmill walking posture", ["cardio"], ["calves", "glutes"], ["treadmill"], ["Tall posture", "Easy breathing", "Smooth stride"]),
  "leg-press": media("leg-press", "Leg press with controlled knee bend", ["quads"], ["glutes"], ["leg press"], ["Mid-foot pressure", "Knees track toes", "No hip lift"]),
  rdl: media("hinge", "Romanian deadlift hip hinge", ["hamstrings"], ["glutes", "back"], ["barbell"], ["Hips back", "Soft knees", "Lats tight"]),
  "leg-curl": media("leg-curl", "Seated leg curl", ["hamstrings"], [], ["leg curl machine"], ["Line knee with pivot", "Curl smoothly", "Control the return"]),
  "bulgarian-split-squat": media("lunge", "Rear-foot elevated split squat", ["quads"], ["glutes"], ["dumbbells", "bench"], ["Front foot planted", "Torso controlled", "Knee tracks toes"]),
  "back-extension": media("hinge", "Back extension hip hinge", ["hamstrings"], ["glutes", "lower back"], ["back extension bench"], ["Move through hips", "Neutral neck", "Squeeze glutes at top"]),
  "standing-calf": media("calf", "Standing calf raise", ["calves"], [], ["calf raise machine"], ["Full stretch", "Rise tall", "Pause at top"]),
  "seated-calf": media("seated-calf", "Seated calf raise", ["calves"], [], ["seated calf machine"], ["Load over knees", "Full stretch", "Slow lower"]),
  "incline-walk-thu": media("walk", "Incline treadmill walking posture", ["cardio"], ["calves", "glutes"], ["treadmill"], ["Tall posture", "Easy breathing", "Smooth stride"]),
  "incline-db-press": media("press", "Incline dumbbell press", ["chest"], ["shoulders", "triceps"], ["dumbbells", "incline bench"], ["Elbows under wrists", "Press slightly inward", "Control depth"]),
  "chest-supported-row": media("row", "Chest supported row", ["back"], ["biceps"], ["row machine"], ["Chest stays planted", "Pull elbows back", "No neck strain"]),
  "wide-pulldown": media("pull", "Wide grip pulldown", ["back"], ["biceps"], ["cable pulldown"], ["Wide but comfortable grip", "Elbows down", "No swinging"]),
  "superset-arms": media("curl", "Curl and pushdown arm superset", ["biceps", "triceps"], ["forearms"], ["cable", "dumbbells"], ["Strict curl", "Elbows still", "Smooth pushdown"]),
  "cable-crunch-fri": media("core", "Cable crunch", ["core"], [], ["cable stack"], ["Curl ribs toward pelvis", "Hips stay quiet", "Exhale into crunch"]),
  "incline-walk-fri": media("walk", "Incline treadmill walking posture", ["cardio"], ["calves", "glutes"], ["treadmill"], ["Tall posture", "Easy breathing", "Smooth stride"]),
  "chin-tuck": media("chin-tuck", "Standing chin tuck", ["neck posture"], ["upper back"], ["bodyweight"], ["Long neck", "Slide chin back", "Do not tilt head"]),
  "thoracic-extension": media("thoracic", "Thoracic extension mobility", ["thoracic spine"], ["lats"], ["bench or chair"], ["Extend upper back", "Breathe slowly", "Keep ribs controlled"]),
  "hip-90-90": media("hip-rotation", "90/90 hip switch", ["hips"], ["glutes"], ["bodyweight"], ["Sit tall", "Rotate under control", "Use hands if needed"]),
  "ankle-knee-to-wall": media("ankle-mobility", "Knee to wall ankle rock", ["ankles"], ["calves"], ["wall"], ["Heel stays down", "Knee tracks toes", "Gentle range"]),
  "wall-slide": media("wall-slide", "Wall slide shoulder mobility", ["shoulders"], ["upper back"], ["wall"], ["Ribs down", "Slide smoothly", "Keep wrists close"]),
  "doorway-stretch": media("doorway-stretch", "Doorway chest stretch", ["chest"], ["shoulders"], ["doorway"], ["Forearm on frame", "Step through gently", "No shoulder pinch"]),
  "dead-bug-home": media("core", "Dead bug core control", ["core"], ["hip flexors"], ["bodyweight"], ["Low back quiet", "Opposite arm and leg", "Slow exhale"]),
  "dead-hang": media("hang", "Dead hang from pull-up bar", ["grip", "lats"], ["shoulders"], ["pull-up bar"], ["Active shoulders if needed", "Breathe calmly", "Feet assist if needed"]),
  "scapular-pull-up": media("hang", "Scapular pull-up", ["upper back"], ["lats"], ["pull-up bar"], ["Arms straight", "Pull shoulder blades down", "Small controlled range"]),
  "bulgarian-split-squat-pump": media("lunge", "Low-fatigue Bulgarian split squat", ["quads"], ["glutes"], ["two 10 kg dumbbells", "bodyweight"], ["Smooth tempo", "Leave reps in reserve", "Stable front foot"]),
  "db-rdl-pump": media("hinge", "Dumbbell Romanian deadlift", ["hamstrings"], ["glutes"], ["two 10 kg dumbbells"], ["Hips back", "Dumbbells close", "Soft knees"]),
  "reverse-lunge-pump": media("lunge", "Walking or reverse lunge", ["quads"], ["glutes"], ["bodyweight", "dumbbells"], ["Long steady step", "Push through front foot", "Stay tall"]),
  "single-leg-calf-pump": media("calf", "Single-leg calf raise", ["calves"], [], ["one dumbbell", "step or floor"], ["Use support", "Full range", "Last set near failure"]),
  "glute-bridge-pump": media("bridge", "Glute bridge", ["glutes"], ["hamstrings"], ["bodyweight"], ["Ribs down", "Drive through heels", "Hold top 2-3 seconds"]),
  "walk-sat-optional": media("walk", "Optional light walk", ["cardio"], ["recovery"], ["outdoors or treadmill"], ["Low intensity", "Relaxed breathing", "Stop if recovery needs priority"])
};

function media(
  pattern: ExerciseMediaPattern,
  alt: string,
  primaryMuscles: string[],
  secondaryMuscles: string[],
  equipment: string[],
  formCues: string[],
  qualityStatus: MediaSeed["qualityStatus"] = "approved"
): MediaSeed {
  return {
    pattern,
    alt,
    primaryMuscles,
    secondaryMuscles,
    equipment,
    formCues,
    mediaType: "two-position-original-svg",
    qualityStatus
  };
}

export function getExerciseMedia(exercise: Exercise): ExerciseMedia {
  const seed =
    mediaSeeds[exercise.id] ||
    media(
      "mobility",
      `${exercise.name} movement demonstration`,
      [exercise.muscleGroup],
      [],
      ["bodyweight"],
      ["Move smoothly", "Use comfortable range", "Stop if painful"],
      "placeholder-incomplete"
    );
  return {
    exerciseId: exercise.id,
    ...seed,
    thumbnailSrc: svgDataUri(exercise.name, seed.pattern, "thumb"),
    demonstrationSrc: svgDataUri(exercise.name, seed.pattern, "demo"),
    fallbackSrc: svgDataUri(exercise.name, "mobility", "thumb"),
    attribution: {
      source: "original-generated",
      licence: "Project-owned original SVG illustration",
      note: "Generated from TCC's in-repository vector templates; no scraped or third-party fitness imagery."
    },
    startFrame: `${exercise.name} setup`,
    endFrame: `${exercise.name} finish`
  };
}

function svgDataUri(title: string, pattern: ExerciseMediaPattern, size: "thumb" | "demo"): string {
  const large = size === "demo";
  const width = large ? 960 : 320;
  const height = large ? 1280 : 320;
  const art = large ? largeMovementGuide(pattern, width, height) : thumbnailGuide(pattern, width, height);
  const font = large ? 44 : 24;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)} demonstration">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#111827"/><stop offset="1" stop-color="#26332b"/></linearGradient>
    <linearGradient id="body" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#c9f27a"/><stop offset="1" stop-color="#7dd3fc"/></linearGradient>
    <marker id="arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#f97316"/></marker>
  </defs>
  <rect width="${width}" height="${height}" rx="${large ? 36 : 18}" fill="url(#bg)"/>
  <g opacity=".22">${grid(width, height)}</g>
  ${art}
  <text x="${large ? 56 : 22}" y="${large ? 96 : 46}" fill="#f8fafc" font-family="Arial, sans-serif" font-size="${font}" font-weight="700">${escapeXml(title)}</text>
  <text x="${large ? 56 : 22}" y="${large ? height - 70 : height - 24}" fill="#bae6fd" font-family="Arial, sans-serif" font-size="${large ? 28 : 14}">Original TCC movement guide</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function thumbnailGuide(pattern: ExerciseMediaPattern, width: number, height: number): string {
  return `${movementArt(pattern, width, height, false, "finish")}
  <path d="M${width * 0.2} ${height * 0.78}C${width * 0.42} ${height * 0.64} ${width * 0.58} ${height * 0.42} ${width * 0.76} ${height * 0.24}" stroke="#f97316" stroke-width="8" stroke-linecap="round" fill="none" marker-end="url(#arrow)"/>
  <text x="${width - 20}" y="${height - 54}" text-anchor="end" fill="#f8fafc" font-family="Arial, sans-serif" font-size="13" font-weight="700">START -> FINISH</text>`;
}

function largeMovementGuide(pattern: ExerciseMediaPattern, width: number, height: number): string {
  const panelY = 180;
  const panelH = 780;
  const panelW = (width - 144) / 2;
  const leftX = 48;
  const rightX = leftX + panelW + 48;
  const label = (text: string, x: number) =>
    `<text x="${x + 28}" y="${panelY + 56}" fill="#f8fafc" font-family="Arial, sans-serif" font-size="28" font-weight="700">${text}</text>`;
  return `
  <rect x="${leftX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="28" fill="#0b1120" stroke="#ffffff" stroke-opacity=".14"/>
  <rect x="${rightX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="28" fill="#0b1120" stroke="#ffffff" stroke-opacity=".14"/>
  ${label("START", leftX)}
  ${label("FINISH", rightX)}
  <g transform="translate(${leftX - width * 0.25} ${panelY - height * 0.16}) scale(.82)" opacity=".74">${movementArt(pattern, width, height, true, "start")}</g>
  <g transform="translate(${rightX - width * 0.25} ${panelY - height * 0.16}) scale(.82)">${movementArt(pattern, width, height, true, "finish")}</g>
  <path d="M${width * 0.43} ${panelY + panelH * 0.52}C${width * 0.49} ${panelY + panelH * 0.42} ${width * 0.51} ${panelY + panelH * 0.42} ${width * 0.57} ${panelY + panelH * 0.52}" stroke="#f97316" stroke-width="18" stroke-linecap="round" fill="none" marker-end="url(#arrow)"/>
  <text x="${width / 2}" y="${height - 190}" text-anchor="middle" fill="#f8fafc" font-family="Arial, sans-serif" font-size="32" font-weight="700">Movement path</text>
  <text x="${width / 2}" y="${height - 145}" text-anchor="middle" fill="#bae6fd" font-family="Arial, sans-serif" font-size="24">Match the setup, move smoothly to the finish, then return under control.</text>`;
}

function grid(width: number, height: number) {
  const lines = [];
  for (let x = 0; x <= width; x += width / 8) lines.push(`<path d="M${x} 0v${height}" stroke="#ffffff"/>`);
  for (let y = 0; y <= height; y += height / 10) lines.push(`<path d="M0 ${y}h${width}" stroke="#ffffff"/>`);
  return lines.join("");
}

function movementArt(pattern: ExerciseMediaPattern, width: number, height: number, large: boolean, stage: "start" | "finish" = "finish"): string {
  const s = large ? 2.9 : 1;
  const cx = width / 2;
  const cy = height / 2 + (large ? 80 : 20) + (stage === "start" ? 22 * s : -8 * s);
  const body = `stroke="url(#body)" stroke-width="${large ? 28 : 10}" stroke-linecap="round" stroke-linejoin="round" fill="none"`;
  const equip = `stroke="#f97316" stroke-width="${large ? 18 : 7}" stroke-linecap="round" stroke-linejoin="round" fill="none"`;
  const head = `<circle cx="${cx}" cy="${cy - 120 * s}" r="${24 * s}" fill="#e5e7eb"/>`;
  const start = stage === "start";
  const common = {
    press: `${bench(cx, cy, s, equip)}${head}<path ${body} d="M${cx - 70*s} ${cy - 60*s}L${cx} ${cy - 20*s}L${cx + 70*s} ${cy - 60*s}M${cx} ${cy - 20*s}L${cx} ${cy + 85*s}M${cx - 72*s} ${cy - 150*s}H${cx + 72*s}M${cx - 72*s} ${cy - 150*s}L${cx - 70*s} ${cy - 60*s}M${cx + 72*s} ${cy - 150*s}L${cx + 70*s} ${cy - 60*s}"/>`,
    "overhead-press": `${head}<path ${equip} d="M${cx - 125*s} ${cy + 170*s}V${cy - 210*s}M${cx + 125*s} ${cy + 170*s}V${cy - 210*s}M${cx - 95*s} ${cy + 95*s}H${cx + 95*s}"/><path ${body} d="M${cx} ${cy - 80*s}V${cy + 75*s}M${cx} ${cy + 75*s}L${cx - 55*s} ${cy + 165*s}M${cx} ${cy + 75*s}L${cx + 55*s} ${cy + 165*s}M${cx - 70*s} ${cy - 55*s}L${cx - 70*s} ${start ? cy - 5*s : cy - 145*s}M${cx + 70*s} ${cy - 55*s}L${cx + 70*s} ${start ? cy - 5*s : cy - 145*s}"/><path ${equip} d="M${cx - 105*s} ${start ? cy - 5*s : cy - 145*s}L${cx + 105*s} ${start ? cy - 5*s : cy - 145*s}"/>`,
    "cable-fly": `${head}<path ${equip} d="M${cx - 180*s} ${cy - 205*s}V${cy + 180*s}M${cx + 180*s} ${cy - 205*s}V${cy + 180*s}M${cx - 180*s} ${cy - 120*s}L${start ? cx - 105*s : cx - 20*s} ${cy - 40*s}M${cx + 180*s} ${cy - 120*s}L${start ? cx + 105*s : cx + 20*s} ${cy - 40*s}"/><path ${body} d="M${cx} ${cy - 80*s}V${cy + 70*s}M${cx} ${cy + 70*s}L${cx - 55*s} ${cy + 175*s}M${cx} ${cy + 70*s}L${cx + 55*s} ${cy + 175*s}M${cx} ${cy - 40*s}L${start ? cx - 105*s : cx - 20*s} ${cy - 40*s}M${cx} ${cy - 40*s}L${start ? cx + 105*s : cx + 20*s} ${cy - 40*s}"/>`,
    pull: `${head}<path ${equip} d="M${cx - 120*s} ${cy - 205*s}H${cx + 120*s}"/><path ${body} d="M${cx - 95*s} ${cy - 190*s}L${cx - 55*s} ${cy - 65*s}L${cx} ${cy - 20*s}L${cx + 55*s} ${cy - 65*s}L${cx + 95*s} ${cy - 190*s}M${cx} ${cy - 20*s}L${cx} ${cy + 95*s}"/>`,
    row: `${bench(cx, cy + 80*s, s, equip)}${head}<path ${body} d="M${cx - 115*s} ${cy - 30*s}L${cx - 20*s} ${cy - 30*s}L${cx + 70*s} ${cy - 70*s}M${cx - 20*s} ${cy - 30*s}L${cx + 75*s} ${cy + 15*s}M${cx + 70*s} ${cy - 70*s}L${cx + 130*s} ${cy - 35*s}"/>`,
    raise: `${head}<path ${body} d="M${cx} ${cy - 80*s}L${cx} ${cy + 60*s}M${cx} ${cy - 40*s}L${cx - 135*s} ${cy - 120*s}M${cx} ${cy - 40*s}L${cx + 135*s} ${cy - 120*s}M${cx} ${cy + 60*s}L${cx - 60*s} ${cy + 170*s}M${cx} ${cy + 60*s}L${cx + 60*s} ${cy + 170*s}"/>`,
    curl: `${head}<path ${body} d="M${cx} ${cy - 70*s}L${cx} ${cy + 70*s}M${cx - 70*s} ${cy - 40*s}L${cx - 90*s} ${cy + 35*s}L${cx - 55*s} ${cy - 5*s}M${cx + 70*s} ${cy - 40*s}L${cx + 90*s} ${cy + 35*s}L${cx + 55*s} ${cy - 5*s}M${cx} ${cy + 70*s}L${cx - 55*s} ${cy + 170*s}M${cx} ${cy + 70*s}L${cx + 55*s} ${cy + 170*s}"/><path ${equip} d="M${cx - 80*s} ${cy - 5*s}h${45*s}M${cx + 35*s} ${cy - 5*s}h${45*s}"/>`,
    triceps: `${head}<path ${equip} d="M${cx} ${cy - 220*s}v${105*s}"/><path ${body} d="M${cx} ${cy - 85*s}L${cx} ${cy + 75*s}M${cx - 70*s} ${cy - 60*s}L${cx - 45*s} ${cy + 20*s}M${cx + 70*s} ${cy - 60*s}L${cx + 45*s} ${cy + 20*s}M${cx - 45*s} ${cy + 20*s}L${cx - 80*s} ${cy + 90*s}M${cx + 45*s} ${cy + 20*s}L${cx + 80*s} ${cy + 90*s}"/>`,
    squat: `${head}<path ${equip} d="M${cx - 110*s} ${cy - 135*s}H${cx + 110*s}"/><path ${body} d="M${cx - 80*s} ${cy - 120*s}L${cx} ${cy - 70*s}L${cx + 80*s} ${cy - 120*s}M${cx} ${cy - 70*s}L${cx - 20*s} ${cy + 40*s}L${cx - 100*s} ${cy + 120*s}M${cx - 20*s} ${cy + 40*s}L${cx + 75*s} ${cy + 115*s}"/>`,
    "leg-press": `<circle cx="${cx - 105*s}" cy="${cy - 55*s}" r="${24*s}" fill="#e5e7eb"/><path ${equip} d="M${cx - 175*s} ${cy + 130*s}L${cx - 105*s} ${cy - 15*s}M${cx + 150*s} ${cy - 175*s}V${cy + 120*s}M${cx + 115*s} ${cy - 120*s}H${cx + 185*s}"/><path ${body} d="M${cx - 80*s} ${cy - 35*s}L${cx - 20*s} ${cy + 55*s}L${start ? cx + 35*s : cx + 105*s} ${start ? cy + 15*s : cy - 70*s}L${cx + 145*s} ${cy - 105*s}"/>`,
    "leg-curl": `<circle cx="${cx - 80*s}" cy="${cy - 105*s}" r="${24*s}" fill="#e5e7eb"/><path ${equip} d="M${cx - 130*s} ${cy + 35*s}H${cx + 85*s}M${cx - 100*s} ${cy + 35*s}V${cy + 165*s}M${cx + 120*s} ${cy + 45*s}V${cy + 170*s}"/><path ${body} d="M${cx - 65*s} ${cy - 75*s}L${cx - 20*s} ${cy + 20*s}L${cx + 65*s} ${cy + 35*s}L${cx + 120*s} ${start ? cy + 125*s : cy + 55*s}"/><circle cx="${cx + 125*s}" cy="${start ? cy + 135*s : cy + 65*s}" r="${18*s}" fill="#f97316"/>`,
    hinge: `${head}<path ${body} d="M${cx - 120*s} ${cy - 40*s}L${cx - 20*s} ${cy - 20*s}L${cx + 95*s} ${cy + 5*s}M${cx - 20*s} ${cy - 20*s}L${cx - 55*s} ${cy + 135*s}M${cx - 20*s} ${cy - 20*s}L${cx + 55*s} ${cy + 135*s}M${cx + 35*s} ${cy - 5*s}L${cx + 70*s} ${cy + 90*s}"/><path ${equip} d="M${cx - 145*s} ${cy + 15*s}H${cx + 145*s}"/>`,
    lunge: `${head}<path ${body} d="M${cx} ${cy - 90*s}L${cx} ${cy + 30*s}M${cx - 70*s} ${cy - 40*s}L${cx} ${cy - 10*s}L${cx + 70*s} ${cy - 40*s}M${cx} ${cy + 30*s}L${cx - 115*s} ${cy + 130*s}M${cx} ${cy + 30*s}L${cx + 105*s} ${cy + 135*s}M${cx + 105*s} ${cy + 135*s}H${cx + 170*s}"/>`,
    calf: `${head}<path ${body} d="M${cx} ${cy - 80*s}L${cx} ${cy + 60*s}M${cx - 60*s} ${cy - 35*s}L${cx} ${cy - 20*s}L${cx + 60*s} ${cy - 35*s}M${cx} ${cy + 60*s}L${cx - 45*s} ${cy + 170*s}M${cx} ${cy + 60*s}L${cx + 45*s} ${cy + 170*s}"/><path ${equip} d="M${cx - 90*s} ${cy + 184*s}H${cx + 90*s}"/>`,
    "seated-calf": `<circle cx="${cx - 70*s}" cy="${cy - 90*s}" r="${24*s}" fill="#e5e7eb"/><path ${equip} d="M${cx - 125*s} ${cy + 45*s}H${cx + 80*s}M${cx - 95*s} ${cy + 45*s}V${cy + 165*s}M${cx + 15*s} ${cy + 60*s}H${cx + 120*s}"/><path ${body} d="M${cx - 55*s} ${cy - 60*s}L${cx - 5*s} ${cy + 30*s}L${cx + 75*s} ${cy + 55*s}L${cx + 120*s} ${start ? cy + 155*s : cy + 125*s}"/><path ${equip} d="M${cx + 15*s} ${cy + 45*s}H${cx + 90*s}"/>`,
    bridge: `<circle cx="${cx - 160*s}" cy="${cy + 40*s}" r="${24*s}" fill="#e5e7eb"/><path ${body} d="M${cx - 125*s} ${cy + 65*s}L${cx - 20*s} ${cy - 25*s}L${cx + 100*s} ${cy + 60*s}M${cx + 100*s} ${cy + 60*s}L${cx + 160*s} ${cy + 60*s}M${cx - 20*s} ${cy - 25*s}L${cx + 35*s} ${cy + 80*s}"/>`,
    core: `<circle cx="${cx - 130*s}" cy="${cy - 70*s}" r="${24*s}" fill="#e5e7eb"/><path ${body} d="M${cx - 95*s} ${cy - 55*s}L${cx} ${cy}M${cx} ${cy}L${cx + 110*s} ${cy - 85*s}M${cx} ${cy}L${cx + 110*s} ${cy + 95*s}M${cx - 50*s} ${cy - 20*s}L${cx - 130*s} ${cy + 90*s}M${cx - 50*s} ${cy - 20*s}L${cx - 130*s} ${cy - 120*s}"/>`,
    mobility: `${head}<path ${body} d="M${cx} ${cy - 80*s}L${cx} ${cy + 70*s}M${cx - 95*s} ${cy - 40*s}L${cx} ${cy - 35*s}L${cx + 95*s} ${cy - 40*s}M${cx} ${cy + 70*s}L${cx - 70*s} ${cy + 175*s}M${cx} ${cy + 70*s}L${cx + 70*s} ${cy + 175*s}"/><path ${equip} d="M${cx - 150*s} ${cy + 190*s}H${cx + 150*s}"/>`,
    "chin-tuck": `<circle cx="${cx + (start ? 28 : 0)*s}" cy="${cy - 115*s}" r="${28*s}" fill="#e5e7eb"/><path ${body} d="M${cx} ${cy - 80*s}V${cy + 80*s}M${cx} ${cy + 80*s}L${cx - 55*s} ${cy + 175*s}M${cx} ${cy + 80*s}L${cx + 55*s} ${cy + 175*s}"/><path ${equip} d="M${cx - 8*s} ${cy - 125*s}H${cx + 70*s}" marker-end="url(#arrow)"/>`,
    thoracic: `<circle cx="${cx - 120*s}" cy="${cy - 30*s}" r="${24*s}" fill="#e5e7eb"/><path ${equip} d="M${cx + 10*s} ${cy + 25*s}H${cx + 170*s}M${cx + 30*s} ${cy + 25*s}V${cy + 175*s}"/><path ${body} d="M${cx - 90*s} ${cy - 15*s}Q${cx - 10*s} ${start ? cy + 15*s : cy - 75*s} ${cx + 70*s} ${cy + 20*s}M${cx - 45*s} ${cy + 20*s}L${cx - 105*s} ${cy + 145*s}M${cx + 45*s} ${cy + 15*s}L${cx + 80*s} ${cy - 5*s}"/>`,
    "hip-rotation": `${head}<path ${body} d="M${cx} ${cy - 80*s}V${cy + 45*s}M${cx} ${cy + 45*s}L${cx + (start ? -85 : 85)*s} ${cy + 100*s}L${cx + (start ? -145 : 145)*s} ${cy + 165*s}M${cx} ${cy + 45*s}L${cx + (start ? 80 : -80)*s} ${cy + 90*s}L${cx + (start ? 145 : -145)*s} ${cy + 45*s}"/>`,
    "ankle-mobility": `<path ${equip} d="M${cx + 145*s} ${cy - 210*s}V${cy + 190*s}"/><circle cx="${cx - 75*s}" cy="${cy - 105*s}" r="${24*s}" fill="#e5e7eb"/><path ${body} d="M${cx - 55*s} ${cy - 75*s}L${cx - 5*s} ${cy + 35*s}L${start ? cx + 45*s : cx + 110*s} ${cy + 115*s}M${cx - 5*s} ${cy + 35*s}L${cx - 110*s} ${cy + 150*s}M${start ? cx + 45*s : cx + 110*s} ${cy + 115*s}L${cx + 130*s} ${cy + 175*s}"/>`,
    "wall-slide": `<path ${equip} d="M${cx + 130*s} ${cy - 220*s}V${cy + 190*s}"/>${head}<path ${body} d="M${cx} ${cy - 80*s}V${cy + 75*s}M${cx} ${cy + 75*s}L${cx - 55*s} ${cy + 175*s}M${cx} ${cy + 75*s}L${cx + 55*s} ${cy + 175*s}M${cx} ${cy - 45*s}L${start ? cx - 75*s : cx - 35*s} ${start ? cy + 10*s : cy - 155*s}M${cx} ${cy - 45*s}L${start ? cx + 75*s : cx + 35*s} ${start ? cy + 10*s : cy - 155*s}"/>`,
    "doorway-stretch": `<path ${equip} d="M${cx - 140*s} ${cy - 220*s}V${cy + 190*s}M${cx + 140*s} ${cy - 220*s}V${cy + 190*s}M${cx - 140*s} ${cy - 220*s}H${cx + 140*s}"/>${head}<path ${body} d="M${cx + (start ? -25 : 20)*s} ${cy - 80*s}V${cy + 75*s}M${cx} ${cy + 75*s}L${cx - 55*s} ${cy + 175*s}M${cx} ${cy + 75*s}L${cx + 65*s} ${cy + 175*s}M${cx} ${cy - 45*s}L${cx - 120*s} ${cy - 95*s}M${cx} ${cy - 45*s}L${cx + 85*s} ${cy + 5*s}"/>`,
    hang: `<path ${equip} d="M${cx - 140*s} ${cy - 230*s}H${cx + 140*s}"/><circle cx="${cx}" cy="${cy - 115*s}" r="${24*s}" fill="#e5e7eb"/><path ${body} d="M${cx - 80*s} ${cy - 215*s}L${cx - 35*s} ${cy - 135*s}L${cx} ${cy - 80*s}L${cx + 35*s} ${cy - 135*s}L${cx + 80*s} ${cy - 215*s}M${cx} ${cy - 80*s}L${cx} ${cy + 70*s}M${cx} ${cy + 70*s}L${cx - 55*s} ${cy + 170*s}M${cx} ${cy + 70*s}L${cx + 55*s} ${cy + 170*s}"/>`,
    walk: `${head}<path ${body} d="M${cx} ${cy - 85*s}L${cx} ${cy + 45*s}M${cx - 75*s} ${cy - 25*s}L${cx} ${cy - 15*s}L${cx + 75*s} ${cy - 60*s}M${cx} ${cy + 45*s}L${cx - 95*s} ${cy + 170*s}M${cx} ${cy + 45*s}L${cx + 110*s} ${cy + 150*s}"/><path ${equip} d="M${cx - 190*s} ${cy + 190*s}H${cx + 190*s}"/>`
  };
  return common[pattern];
}

function bench(cx: number, cy: number, s: number, equip: string): string {
  return `<path ${equip} d="M${cx - 160*s} ${cy + 120*s}H${cx + 160*s}M${cx - 120*s} ${cy + 120*s}L${cx - 150*s} ${cy + 185*s}M${cx + 120*s} ${cy + 120*s}L${cx + 150*s} ${cy + 185*s}"/>`;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[char] || char));
}
