# Visual Progress Architecture

## Scope

Visual Progress is a private, manual photo check-in feature with a separate, opt-in AI comparison flow. Numeric TCC calculations remain code-owned; the provider may return only cautious observations about visible differences and never estimates body fat, posture metrics, or physique measurements.

## Canonical model

`AppState.bodyMeasurements` remains the one dated check-in collection. New private photos are represented only by `BodyMeasurement.visualPhotos[front|side|back]`, containing the view, opaque storage path, capture time, dimensions, file size, MIME type, and optional capture-condition metadata. `visualProgress.baselineCheckInId` is a separate, explicit, reversible baseline selection. `initialAssessment` is not used as a visual baseline.

Legacy photo fields remain readable for migration compatibility. New uploads never write image bytes, data URLs, public URLs, signed URLs, or credentials to AppState, localStorage, cloud payloads, or backups.

## Capture and processing

The editor offers optional Front, Side, and Back slots. Guidance asks the user to stand naturally, keep the full body visible, use similar lighting/clothing/camera height/distance, avoid a training pump, and not pull the stomach in. The acknowledgement is local UI state only and does not grant AI-analysis consent. Visual Progress AI is disabled by default and requires a separate confirmation immediately before each analysis.

The browser uses an EXIF-aware canvas to cap the longest edge at 1600px, encode JPEG at quality 0.88, and remove source metadata before upload. The server validates MIME type, signature, dimensions, and a 10MB limit. SVG is rejected. No visual alteration or generative edit is performed.

## Private storage

Migration `20260801130000_visual_progress_private_photos.sql` creates the private `body-checkin-photos` bucket with JPEG/PNG/WebP and a 10MB limit. The server checks the authenticated owner against `body_measurements` before using the service-role Storage client. Paths are opaque and user-scoped: `{user-id}/{check-in-id}/{view}/{opaque-id}`. The path is never shown to users.

Routes are `POST`, `GET`, and `DELETE /api/body-checkins/{checkInId}/photos/{view}`. Upload replaces only after a new object succeeds; GET returns a five-minute signed URL without persisting it; DELETE preserves the check-in. Account deletion removes every object below the user prefix before deleting the account.

## Body and comparison UI

Body uses one canonical check-in flow: `Add Check-in` opens the responsive editor for measurements, notes and optional camera-first Front/Side/Back capture before one final save. Existing check-ins use the same editor and preserve their stable IDs. Camera capture is preferred; a permission-aware `Choose photo instead` fallback is available only when camera capture cannot run. Zero photographed check-ins, one check-in, and two-or-more check-ins have explicit states. The comparison dialog supports Baseline to Latest, Front/Side/Back switching, signed-url loading, dates, and recorded weight/waist context. It does not generate findings or judgement. Measurement History remains the primary record list and does not expose a second photo/check-in form.

## Cloud and backup boundary

Cloud sync carries only `visual_photos` metadata and never image bytes or signed URLs. Backups carry safe metadata only; local legacy data URLs are excluded from new canonical exports. Signed URLs are regenerated on demand and expire quickly.

## Future vision integration

The current provider integration is deliberately narrow: it receives only matched private photo pairs and sanitized recorded context through the authenticated server route. It cannot change programme, body, progression or health data. Future providers must preserve the same explicit opt-in, consent, server-side boundary and validated report schema.
