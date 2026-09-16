# Hyperframes Composition Brief: Reycord

## Objective
Create a short, polished launch-style brag video for Reycord — a client-management, invoicing and payment platform for property-sales teams.

## Output
- Composition directory: `brag-output/composition/`
- Rendered video: `brag-output/brag.mp4`
- Format: landscape — 1920x1080
- Duration: 22.0s

## Source Material
- Project root: `/home/user/vita-nova-invoice`
- Primary files read: `README.md`, `src/config/branding.ts`, `src/app/globals.css`, `src/app/(dashboard)/page.tsx`, `src/components/dashboard/StatCard.tsx`, `src/components/layout/Sidebar.tsx`, `src/app/(auth)/login/page.tsx`, `src/lib/utils.ts`
- Product name: Reycord
- Tagline / strongest claim: **Track Clients. Record Payments.**
- Key UI or visual moment to recreate: the real dashboard (ink sidebar with active pill, four white rounded-2xl stat cards with colored icon chips, revenue bar chart) and the real happy-path workflow (Client → Property → Sale → Payment → Invoice → Receipt) with a payment progress bar and an auto-numbered receipt.
- Copy that must appear verbatim:
  - Reycord
  - Track Clients. Record Payments.
  - Total Clients / Properties Sold / Total Revenue / Outstanding
  - RCP-2026-0184 (receipt no. format RCP-YYYY-NNNN), INV-2026-0231 (invoice no. format INV-YYYY-NNNN)
  - Currency is Naira, en-NG: ₦482,500,000 style (abbreviated ₦482.5M on cards is fine)

## Creative Direction
- Tone preset: polished
- Creative direction: quiet premium fintech product film for a real-estate sales desk
- Interpretation: fewer scenes, longer holds, disciplined color and motion. Soft crossfades/slides, tight ink type, the accent gradient used as seasoning. No jokes, no hype — the calm is the pitch.
- Angle: A property-sales desk normally runs on scattered spreadsheets and "who paid what?" threads. Reycord replaces that with one clean ledger. Rather than list features, show the actual product being calm and in control: the real dashboard, then the real workflow completing end to end.
- Hook: Ink screen, tagline "Track Clients. Record Payments." lands with the accent gradient sweeping beneath the wordmark.
- Outro / punchline: "Your whole sales desk. One ledger." → tagline → reycord.com, music fading under a soft bell.
- Avoid:
  - Generic SaaS language
  - Abstract filler visuals
  - Unrelated visual redesign (stay true to the app's real look)

## Visual Identity
- Background: `#f6f6fa` (light surface) and `#191945` (ink) for brand screens
- Text: `#191945` on light; `#f6f6fa`/white on ink
- Accent: linear-gradient(135deg, `#ffc53d`, `#ff8a00`, `#f0426b`, `#8b5cf6`)
- Display font: system UI stack (-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif), headings tracking -0.02em
- Body font: same system stack, -0.011em
- Visual references from the project: white rounded-2xl stat cards w/ soft shadow + colored icon chips; ink sidebar active pill; uppercase tracked stat labels; revenue bar chart; accent gradient underline; auth aurora glow

## Storyboard
Use the storyboard in `brag-output/brag-plan.md` as the creative contract.

Scene summary:
1. Hook / brand promise — 4.8s — ink screen, "Reycord" + "Track Clients. Record Payments." + gradient sweep + "Every client. Every plot. Every naira."
2. The dashboard — 7.0s — real dashboard; 4 stat cards pop in one by one; revenue chart draws in.
3. The workflow in motion — 6.0s — 6-node pipeline lights up; payment progress bar fills; receipt RCP-2026-0184 pops with "Paid".
4. Outro / payoff — 4.2s — logo + wordmark, "Your whole sales desk. One ledger.", tagline, reycord.com; bell + music fade.

## Audio
- Audio role: sparse professional accents over one clean bed
- Audio arc: bed fades in under the promise → carries dashboard + workflow with soft motion-matched pops/slides → fades out under a single soft bell on the logo land
- Music: `assets/music/happy-beats-business-moves-vol-12-by-ende-dot-app.mp3`
- Music treatment: `data-start="0"`, volume 0.30, gentle fade-in ~0.6s, fade out under the final logo (last ~1.5s). Never above the reveals.
- Music cue guidance: bundled preset `assets/music/cues/happy-beats-business-moves-vol-12-by-ende-dot-app.music-cues.json` (~110 BPM). Strong cues: 8.74 / 9.29 (chart), 13.11 (pipeline complete), 17.47 (receipt), 18.56 (logo). Beat grid ~0.53s — snap stat cards on every-other-beat for readability.
- Audio-reactive treatment: subtle; ink-screen aurora glow + dashboard card presence breathe with RMS/bass. No waveform/equalizer visuals. (If extraction unavailable, skip — do not block render.)
- Audio-coupled moments:
  - Scene 1 tagline settle — soft drop (`interface/drop_002`)
  - Scene 2 stat cards — sequential soft drops (`interface/drop_001`); revenue card / chart — soft bell (`interface/bong_001`)
  - Scene 3 pipeline nodes — card-slide (`casino/card-slide-1`, thinned); progress fill — chips-stack (`casino/chips-stack-1`); receipt land — soft impact (`impact/impactSoft_medium_000`)
  - Scene 4 logo land — soft heavy bell (`impact/impactBell_heavy_000`) + music fade-out
- SFX selection guidance: keep it sparse and polished; match motion; softer volumes (0.45–0.7). Accent first/last of a sequence rather than every item when it gets busy.
- SFX analysis guidance: `~/.claude/skills/brag/assets/sfx/sfx-analysis.md` — prefer low HF-risk files for repeated pops.
- Exact SFX choice: final filenames/timestamps/volumes chosen to match the implemented animation.
- Audio files: copied into `brag-output/composition/assets/` (music + SFX already staged).

## Hyperframes Instructions
Single self-contained composition HTML at `brag-output/composition/index.html`, per the Hyperframes contract: root `data-composition-id` at 1920x1080; GSAP timelines created `{ paused: true }` and registered on `window.__timelines["root"]`; scene clips timed with `data-start`/`data-duration`; audio via `<audio>` elements with `data-start`/`data-duration`/`data-volume`, music on a low track and each SFX on its own ascending track index; assets referenced by paths relative to `composition/`.

Requirements:
- Show at least one real UI element from the source project (the dashboard + workflow — done).
- Keep all text readable in the final render (hold every read to its floor; stat numbers ≥0.8s settled).
- Keep the video within 15-25 seconds (target 22.0s).
- Include the planned music/SFX layer.
- Beat-lock 1–3 major tweens to strong cues (chart draw, receipt pop, logo land) within ±0.15s; snap sequential stat cards to the beat grid within ±0.10s but not faster than reading allows.
- Subtle audio-reactive glow if extraction is available; otherwise document and skip.
- Run `npx hyperframes check` before render — brag's single gate.
