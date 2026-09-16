# Brag Plan: Reycord

## What is this app?
Reycord is a client-management, invoicing and payment platform for property-sales teams — track every client, every plot, and every naira collected in one ledger, from first sale to final receipt.

## The angle
A property-sales desk is normally run on scattered spreadsheets and "who paid what?" WhatsApp threads. Reycord replaces that with one clean ledger. The brag isn't a feature list — it's the *calm* of a real dashboard and a real workflow doing the messy job for you. We show the actual product: the dashboard stat cards, the revenue chart, and the real happy-path pipeline (Client → Property → Sale → Payment → Invoice → Receipt) lighting up end to end. Premium fintech restraint, not hype.

## Hook (first 2-3 seconds)
Deep ink (#191945) screen. The product's real tagline lands hard: **"Track Clients. Record Payments."** — wordmark above it, the amber→violet accent gradient sweeping underneath. It states the promise before it proves it.

## Key moments (the middle)
- The real Reycord **dashboard** materializes on its light surface — four stat cards arrive one by one: **Total Clients 128**, **Properties Sold 74**, **Total Revenue ₦482.5M**, **Outstanding ₦96.2M** — each with its real colored icon chip.
- The **revenue chart** draws in beneath them (6 months of bars climbing), the way the live Recharts dashboard renders it.
- The **workflow pipeline** lights up node by node — *Client → Property → Sale → Payment → Invoice → Receipt* — then a **payment progress bar fills** and a real-format receipt chip **RCP-2026-0184** pops. This is the product *doing its thing*, not describing it.

## Outro / punchline
Back to ink. Wordmark + logo settle center. Payoff: **"Your whole sales desk. One ledger."** then the tagline **"Track Clients. Record Payments."** and a quiet **reycord.com**. Music fades under a single soft bell.

## User flow worth showing
Entry → key action → result, straight from the README workflow (`Add Client → Add Property → Create Sale → Record Payments → Generate Invoice → Download PDF`):
1. **Entry** — the dashboard overview (stat cards + revenue chart) — the operator's home base.
2. **Key action** — the sale pipeline advancing and a payment being recorded (progress bar filling).
3. **Result** — an auto-numbered receipt (`RCP-2026-0184`) appears, balance moves toward paid.

## Tone
- Preset: polished
- Creative direction: quiet premium fintech product film for a real-estate sales desk
- Interpretation: fewer scenes, longer holds, confident restraint. Motion is smooth and deliberate (soft crossfades, slides), type is tight and ink-toned, color is disciplined — the accent gradient is a seasoning, never a wash. No jokes, no hype; the calm *is* the pitch.

## Format: landscape — 1920x1080
## Duration: 22.0s

## Visual identity (from the project)
- Background: `#f6f6fa` (surface) and `#191945` (ink) for the brand screens
- Accent: gradient `#ffc53d → #ff8a00 → #f0426b → #8b5cf6`
- Text: `#191945` (ink) on light, `#f6f6fa`/white on ink
- Display font: system UI stack (-apple-system, Segoe UI, Roboto) — matches the app; tight tracking (-0.02em headings)
- Body font: same system stack, -0.011em tracking
- Strongest visual element: the real dashboard (white rounded-2xl stat cards with colored icon chips + the revenue chart), the ink sidebar active pill, and the accent gradient underline

## Share copy (draft)
Built Reycord — every client, every plot, every naira in one ledger. Track clients, record payments, auto-generate the receipt. 👉

## Audio direction
- Role: sparse professional accents over one clean bed
- Music: `happy-beats-business-moves-vol-12-by-ende-dot-app.mp3` (steady, clean — the polished/cinematic pick)
- Music treatment: start at 0, volume ~0.30, gentle fade-in over 0.6s, fade out under the final logo (last ~1.5s). Never competes with the reveals.
- Music cue guidance: bundled preset `assets/music/cues/…vol-12….music-cues.json` (≈110 BPM). Strong cues to target: **8.74s / 9.29s** (chart draw), **13.11s** (pipeline complete), **17.47s** (receipt pop), **18.56s** (logo land). Beat grid ~0.53s apart for stat-card sequencing — snap every other beat so numbers stay readable.
- Audio-reactive treatment: subtle; use music RMS/bass to make the ink-screen aurora glow and the dashboard card presence breathe. No waveform/equalizer visuals.
- SFX posture: sparse, motion-matched, professional restraint (2-5 cues total). Soft drops on card pop-ins, one soft bell on the revenue card, card-slide on pipeline nodes, chips-stack on the progress fill, one heavy soft bell on the logo land.
- Audio-coupled moments: stat cards (sequential drop pops), pipeline nodes (card-slide per node), progress bar (chips-stack), receipt chip (soft bell), final logo (bell + music fade).
- Restraint rule: audio must never get busy or novelty — no glitch, no error, no dense stacking. If in doubt, drop a cue.

## Storyboard

### Scene 1 — Hook / brand promise — 4.8s
Ink `#191945` full-bleed with two soft aurora glows (amber/violet) breathing in the corners. "Reycord" wordmark fades up (0.4s). The tagline **"Track Clients. Record Payments."** rises and settles by ~1.4s and HOLDS; the accent gradient underline sweeps left→right beneath it (~1.0–1.8s). At ~3.0s a reframe line fades in and holds: **"Every client. Every plot. Every naira."**
Sequential/interaction: none (two held text beats)
Audio intent: a confident, quiet open — the bed fades in, one soft drop as the tagline settles
Audio-coupled idea: soft `interface/drop_002` as the tagline settles (~1.4s)
Music: steady bed, fading in
Transition mood: soft crossfade → Scene 2

### Scene 2 — The dashboard (show the thing) — 7.0s
Cut to the real Reycord dashboard on `#f6f6fa`: left ink sidebar with the "Dashboard" item as an ink active pill (Clients / Properties / Sales / Invoices below), topbar, "Dashboard — Welcome back, here's your overview". Four stat cards arrive one by one (white rounded-2xl, soft shadow, colored icon chip): **Total Clients 128** (blue), **Properties Sold 74** (violet), **Total Revenue ₦482.5M** (green), **Outstanding ₦96.2M** (red). Then the **revenue chart** draws in below (6 climbing bars, ink/gradient), locking to a strong cue.
Sequential/interaction: yes — 4 stat cards pop in one by one (snap every other beat ~0.5–0.6s apart, then hold the full set); chart bars grow left→right
Audio intent: each card lands with a soft, satisfying pop; the chart draw gets one soft bell
Audio-coupled idea: `interface/drop_001` per card; `interface/bong_001` (soft) as the revenue card lands / chart begins
Music: steady bed
Transition mood: clean slide → Scene 3

### Scene 3 — The workflow in motion — 6.0s
The real happy path as a horizontal pipeline that lights node by node, ink → accent gradient: **Client → Property → Sale → Payment → Invoice → Receipt**. As the last two light, a **payment progress bar fills** (₦ collected vs contract) and a receipt chip **RCP-2026-0184** pops with a green "Paid" tick; an invoice tag **INV-2026-0231** sits beside it.
Sequential/interaction: yes — 6 pipeline nodes activate on consecutive beats; progress bar fills 0→78%; receipt chip pops on a strong cue (~17.47s)
Audio intent: crisp forward motion, then a clean payoff on the receipt
Audio-coupled idea: `casino/card-slide-1` per node (thinned — accent first/last), `casino/chips-stack-1` on the progress fill, `impact/impactSoft_medium_000` as the receipt lands
Music: steady bed
Transition mood: soft crossfade → Scene 4

### Scene 4 — Outro / payoff — 4.2s
Back to ink. Logo + "Reycord" wordmark settle center (lock to strong cue ~18.56s). Payoff line **"Your whole sales desk. One ledger."** fades up, then the tagline **"Track Clients. Record Payments."** beneath, and a quiet **reycord.com**. Aurora glow breathes once; music fades out under a single soft bell.
Sequential/interaction: none (settle + hold)
Audio intent: resolve — one soft heavy bell on the logo land, music fades to silence
Audio-coupled idea: `impact/impactBell_heavy_000` on logo land (~18.6s), music fade-out over last ~1.5s
Music: fading out
Transition mood: hold to black-ink end

**Music mood for this video:** cinematic-clean / polished
**Audio summary:** One steady clean bed fades in under the promise, carries the dashboard and workflow with sparse motion-matched pops and slides, then fades out under a single soft bell as the logo lands — calm, premium, never busy.
