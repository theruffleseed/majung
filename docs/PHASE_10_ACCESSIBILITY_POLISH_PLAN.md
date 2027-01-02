# Phase 10 — Voice captions, accessibility and social polish plan

## Rationale

Phase 8 added Mandarin voice cues with clearly marked placeholder audio. To make those social moments understandable to
players who cannot hear the clips (or do not speak Mandarin), and to improve accessibility without changing gameplay
authority, this phase adds independent voice captions, accessible announcements and small social polish around the
existing reaction pipeline.

## Work items

- **Voice captions setting:** add persisted `voiceCaptions` (default on), independent from `avatarVoice` and
  `voiceVolume`. Settings copy notes captions show the intended Mandarin lines and translations while audio clips are
  placeholder tones.
- **Caption pipeline:** `AvatarVoiceManager.play` returns the selected voice line even when muted/blocked so captions can
  still render without creating audio elements when voice is off. `useAvatarReactions` keeps a small, expiring
  per-seat caption list (bounded, timer-cleaned, cleared on reconnect/hand reset) and returns it alongside active
  performances.
- **Caption UI:** `VoiceCaptionLayer` overlays short captions near each seat in both 3D and 2D tables (Mandarin text +
  English translation, polite live-region semantics, pointer-events-none, non-blocking). Works in GameScreen and Solo.
- **Social polish:** ensure captions work with manual emotes and event reactions, keep `ReactionLayer` chat bubbles
  separate, and document accessibility behavior.
- **Tests:** muted voice still returns caption line, disabled voice creates no audio elements, caption setting
  persistence/clamping, caption layer SSR rendering/relative seat labels, bounded/expiring caption reducer helper.
- Update docs/testing/roadmap.

## Constraints

- Presentation only; no engine/protocol/scoring changes; no production deployment in this phase.

## Implementation status

Delivered in `lib/voiceCaptions.ts`, `components/VoiceCaptionLayer.tsx`, `lib/useAvatarReactions.ts`, `lib/avatarVoice.ts`, `lib/storage.ts`, `components/SettingsSheet.tsx`, `components/GameScreen.tsx`, `components/SoloClient.tsx`, `tests/voiceCaptions.test.tsx`, `tests/avatarVoice.test.ts`, `tests/helpers.test.ts` and documentation. All 63 web tests pass; no engine/server/rule changes.

## Follow-up fix after live review

- Moved `VoiceCaptionLayer` out of the 3D canvas overlay into a reserved non-overlapping caption strip between the HUD and table (GameScreen + SoloClient), updated tests to enforce no `absolute` positioning.
- Synthetic placeholder WAVs are muted by default in `AvatarVoiceManager` (`reason: "placeholder"`) and excluded from preload/unlock; captions still display the intended Mandarin/translation. Tests opt in via `allowPlaceholderAudio` for playback mechanics.
