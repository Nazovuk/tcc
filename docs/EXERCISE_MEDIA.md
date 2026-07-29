# Exercise Media System

Date: 2026-07-29

## Scope

Every exercise in the active TCC programme has a media descriptor in `lib/exercise-media.ts`.

Current covered exercise count: 42.

## Source and licence

The current production asset set is original generated SVG artwork produced from in-repository vector templates. No third-party fitness images or scraped demonstrations are used.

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

## Known limitations

- The current assets are original generated illustrations, not photographic/video demonstrations.
- They are movement-specific and larger than the previous primitive icons, but they are not yet human-recorded demonstrations.
- Future Phase 3+ work can replace individual generated SVGs with WebP/AVIF/video files while keeping the same descriptor contract.
