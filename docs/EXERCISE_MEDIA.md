# Exercise Media System

Date: 2026-07-29

## Scope

Every exercise in the active TCC programme has a media descriptor in `lib/exercise-media.ts`.

Current covered exercise count: 42.

## Source and licence

The current production asset set is original generated SVG artwork produced from in-repository vector templates. No third-party fitness images or scraped demonstrations are used.

The accepted implementation uses a consistent two-position movement-guide format:

- Small card thumbnail with a movement-path cue.
- Large mobile demonstration with START and FINISH panels.
- Direction arrow between positions.
- Exercise-specific equipment, muscles and form cues.
- Static SVG output, so reduced-motion users do not receive autoplay animation.

Licence status:

- Source: original-generated
- Licence: project-owned original SVG illustration
- Attribution note: generated from TCC's own vector templates

This keeps the product legally clean while the app evolves toward higher-fidelity WebP/AVIF or short-loop video assets.

## Data model

Each media record includes:

- Thumbnail source
- Large demonstration source
- Alt text
- Primary muscles
- Secondary muscles
- Equipment
- Form cues
- Attribution/licence metadata
- Movement pattern
- Optional start/end frame labels
- Fallback source

The UI reads media through `getExerciseMedia(exercise)` so future assets can be swapped without changing workout-card behavior.

## User experience

On the exercise card:

- The small visual area is now a tappable thumbnail.
- Tapping opens a full-screen mobile-friendly movement demonstration.
- The modal includes exercise name, a large demonstration, primary muscles, equipment, and three concise cues.
- The modal blocks underlying `Done`/`Fail` taps.
- Images are lazy loaded.
- The static SVG approach respects reduced-motion preferences because it does not autoplay animation or audio.

## Fallback behavior

If a media record is missing, TCC generates a neutral mobility-style fallback based on the exercise name.

If an image fails to load, the `<img>` swaps to the fallback source.

## Future asset pipeline

When replacing the generated SVGs with higher-fidelity assets:

1. Use only original, properly licensed, or explicitly generated assets.
2. Store thumbnails as WebP or AVIF where practical.
3. Keep full demonstrations lazy-loaded.
4. Do not autoplay audio.
5. Include attribution/licence metadata in the descriptor.
6. Preserve alt text and form cues.
7. Keep mobile portrait framing as the primary design target.
8. Verify every active exercise has a media record before release.

## Coverage table

| Exercise ID | Exercise name | Thumbnail | Large demo | Equipment | Form cues | Media type | Fallback status | Quality approval status |
|---|---|---|---|---|---|---|---|---|
| bench-press | Bench Press | yes | yes | barbell, bench | Shoulder blades set; Touch lower chest; Press in a slight arc | two-position-original-svg | available | approved |
| lat-pulldown | Lat Pulldown | yes | yes | cable pulldown | Ribs down; Elbows drive to pockets; No torso swing | two-position-original-svg | available | approved |
| seated-row | Seated Row | yes | yes | cable row | Chest tall; Pull elbows back; Pause without leaning | two-position-original-svg | available | approved |
| shoulder-press | Machine Shoulder Press | yes | yes | shoulder press machine | Stack wrists over elbows; Stop before irritation; Control the lower | two-position-original-svg | available | approved |
| low-incline-cable-fly | Low Incline Cable Fly | yes | yes | cables, incline bench | Soft elbows; Meet hands above chest; Stop before shoulders roll | two-position-original-svg | available | approved |
| incline-walk-mon | Incline Treadmill Walk | yes | yes | treadmill | Tall posture; Easy breathing; Smooth stride | two-position-original-svg | available | approved |
| lateral-raise | Cable Lateral Raise | yes | yes | cable | Lead with elbows; Pause at shoulder height; No shrugging | two-position-original-svg | available | approved |
| db-curl | Dumbbell Curl | yes | yes | dumbbells | Elbows stay near ribs; No swinging; Lower slowly | two-position-original-svg | available | approved |
| triceps-pushdown | Triceps Pushdown | yes | yes | cable stack | Elbows pinned; Spread rope at bottom; Control return | two-position-original-svg | available | approved |
| hammer-curl | Hammer Curl | yes | yes | dumbbells | Thumbs up grip; Quiet shoulders; Match both sides | two-position-original-svg | available | approved |
| overhead-triceps-extension | Overhead Cable Extension | yes | yes | cable stack | Elbows forward; Stretch long head; Brace ribs down | two-position-original-svg | available | approved |
| face-pull | Face Pull | yes | yes | cable stack | Pull toward eyes; Elbows high; Rotate thumbs back | two-position-original-svg | available | approved |
| incline-walk-tue | Incline Treadmill Walk | yes | yes | treadmill | Tall posture; Easy breathing; Smooth stride | two-position-original-svg | available | approved |
| leg-press | Leg Press | yes | yes | leg press | Mid-foot pressure; Knees track toes; No hip lift | two-position-original-svg | available | approved |
| rdl | Romanian Deadlift | yes | yes | barbell | Hips back; Soft knees; Lats tight | two-position-original-svg | available | approved |
| leg-curl | Seated Leg Curl | yes | yes | leg curl machine | Line knee with pivot; Curl smoothly; Control the return | two-position-original-svg | available | approved |
| bulgarian-split-squat | Bulgarian Split Squat | yes | yes | dumbbells, bench | Front foot planted; Torso controlled; Knee tracks toes | two-position-original-svg | available | approved |
| back-extension | Back Extension | yes | yes | back extension bench | Move through hips; Neutral neck; Squeeze glutes at top | two-position-original-svg | available | approved |
| standing-calf | Standing Calf Raise | yes | yes | calf raise machine | Full stretch; Rise tall; Pause at top | two-position-original-svg | available | approved |
| seated-calf | Seated Calf Raise | yes | yes | seated calf machine | Load over knees; Full stretch; Slow lower | two-position-original-svg | available | approved |
| incline-walk-thu | Incline Treadmill Walk | yes | yes | treadmill | Tall posture; Easy breathing; Smooth stride | two-position-original-svg | available | approved |
| incline-db-press | Incline Dumbbell Press | yes | yes | dumbbells, incline bench | Elbows under wrists; Press slightly inward; Control depth | two-position-original-svg | available | approved |
| chest-supported-row | Chest Supported Row | yes | yes | row machine | Chest stays planted; Pull elbows back; No neck strain | two-position-original-svg | available | approved |
| wide-pulldown | Wide Grip Pulldown | yes | yes | cable pulldown | Wide but comfortable grip; Elbows down; No swinging | two-position-original-svg | available | approved |
| superset-arms | Curl + Pushdown Superset | yes | yes | cable, dumbbells | Strict curl; Elbows still; Smooth pushdown | two-position-original-svg | available | approved |
| cable-crunch-fri | Cable Crunch | yes | yes | cable stack | Curl ribs toward pelvis; Hips stay quiet; Exhale into crunch | two-position-original-svg | available | approved |
| incline-walk-fri | Incline Treadmill Walk | yes | yes | treadmill | Tall posture; Easy breathing; Smooth stride | two-position-original-svg | available | approved |
| chin-tuck | Chin Tuck | yes | yes | bodyweight | Long neck; Slide chin back; Do not tilt head | two-position-original-svg | available | approved |
| thoracic-extension | Thoracic Extension | yes | yes | bench or chair | Extend upper back; Breathe slowly; Keep ribs controlled | two-position-original-svg | available | approved |
| hip-90-90 | 90/90 Hip Switch | yes | yes | bodyweight | Sit tall; Rotate under control; Use hands if needed | two-position-original-svg | available | approved |
| ankle-knee-to-wall | Knee-to-Wall Ankle Rock | yes | yes | wall | Heel stays down; Knee tracks toes; Gentle range | two-position-original-svg | available | approved |
| wall-slide | Wall Slide | yes | yes | wall | Ribs down; Slide smoothly; Keep wrists close | two-position-original-svg | available | approved |
| doorway-stretch | Doorway Stretch | yes | yes | doorway | Forearm on frame; Step through gently; No shoulder pinch | two-position-original-svg | available | approved |
| dead-bug-home | Dead Bug | yes | yes | bodyweight | Low back quiet; Opposite arm and leg; Slow exhale | two-position-original-svg | available | approved |
| dead-hang | Dead Hang | yes | yes | pull-up bar | Active shoulders if needed; Breathe calmly; Feet assist if needed | two-position-original-svg | available | approved |
| scapular-pull-up | Scapular Pull-Up | yes | yes | pull-up bar | Arms straight; Pull shoulder blades down; Small controlled range | two-position-original-svg | available | approved |
| bulgarian-split-squat-pump | Bulgarian Split Squat | yes | yes | two 10 kg dumbbells, bodyweight | Smooth tempo; Leave reps in reserve; Stable front foot | two-position-original-svg | available | approved |
| db-rdl-pump | Dumbbell Romanian Deadlift | yes | yes | two 10 kg dumbbells | Hips back; Dumbbells close; Soft knees | two-position-original-svg | available | approved |
| reverse-lunge-pump | Walking Lunge or Reverse Lunge | yes | yes | bodyweight, dumbbells | Long steady step; Push through front foot; Stay tall | two-position-original-svg | available | approved |
| single-leg-calf-pump | Standing Single-Leg Calf Raise | yes | yes | one dumbbell, step or floor | Use support; Full range; Last set near failure | two-position-original-svg | available | approved |
| glute-bridge-pump | Glute Bridge | yes | yes | bodyweight | Ribs down; Drive through heels; Hold top 2-3 seconds | two-position-original-svg | available | approved |
| walk-sat-optional | Optional Light Walk | yes | yes | outdoors or treadmill | Low intensity; Relaxed breathing; Stop if recovery needs priority | two-position-original-svg | available | approved |

Incomplete placeholders: none.

## Known limitations

- The current assets are original generated illustrations, not photographic/video demonstrations.
- They are two-position movement guides, not human-recorded video demonstrations.
- Future Phase 3+ work can replace individual generated SVGs with WebP/AVIF/video files while keeping the same descriptor contract.
