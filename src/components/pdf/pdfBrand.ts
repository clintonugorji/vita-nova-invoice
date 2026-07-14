import type jsPDF from 'jspdf'

// PDF brand palette — print counterpart of the app design system
// (src/config/branding.ts + globals.css). Ink primary, muted ink for
// secondary text/lines, and the Reycord accent gradient.
export const BRAND_DARK: [number, number, number] = [25, 25, 69]     // ink #191945
export const BRAND_MID: [number, number, number] = [92, 92, 138]     // muted ink #5c5c8a
export const BRAND_LIGHT: [number, number, number] = [243, 244, 246] // #f3f4f6
export const WHITE: [number, number, number] = [255, 255, 255]
export const ACCENT: [number, number, number] = [255, 138, 0]        // gradient orange #ff8a00
export const GREEN: [number, number, number] = [21, 128, 61]
export const RED: [number, number, number] = [185, 28, 28]

// Accent gradient stops: amber → orange → rose → violet
const GRADIENT_STOPS: { at: number; rgb: [number, number, number] }[] = [
  { at: 0.0, rgb: [255, 197, 61] },  // #ffc53d
  { at: 0.35, rgb: [255, 138, 0] },  // #ff8a00
  { at: 0.7, rgb: [240, 66, 107] },  // #f0426b
  { at: 1.0, rgb: [139, 92, 246] },  // #8b5cf6
]

/** Draw a rounded white tile then the logo on top. The logo PNG has a
 *  white background, so a deliberate white tile makes it sit cleanly on
 *  the ink header instead of reading as a stray white square. */
export function drawLogoOnTile(doc: jsPDF, dataUrl: string, x: number, y: number, size: number) {
  const pad = 1.5
  doc.setFillColor(...WHITE)
  doc.roundedRect(x - pad, y - pad, size + pad * 2, size + pad * 2, 2.5, 2.5, 'F')
  doc.addImage(dataUrl, 'PNG', x, y, size, size)
}

/** Draw the brand accent gradient as a horizontal stripe (jsPDF has no
 *  native gradients, so it is approximated with thin solid segments). */
export function drawAccentStripe(doc: jsPDF, y: number, width: number, height: number, segments = 64) {
  const segW = width / segments
  for (let i = 0; i < segments; i++) {
    const t = i / (segments - 1)
    let lo = GRADIENT_STOPS[0]
    let hi = GRADIENT_STOPS[GRADIENT_STOPS.length - 1]
    for (let s = 0; s < GRADIENT_STOPS.length - 1; s++) {
      if (t >= GRADIENT_STOPS[s].at && t <= GRADIENT_STOPS[s + 1].at) {
        lo = GRADIENT_STOPS[s]
        hi = GRADIENT_STOPS[s + 1]
        break
      }
    }
    const f = hi.at === lo.at ? 0 : (t - lo.at) / (hi.at - lo.at)
    const r = Math.round(lo.rgb[0] + (hi.rgb[0] - lo.rgb[0]) * f)
    const g = Math.round(lo.rgb[1] + (hi.rgb[1] - lo.rgb[1]) * f)
    const b = Math.round(lo.rgb[2] + (hi.rgb[2] - lo.rgb[2]) * f)
    doc.setFillColor(r, g, b)
    // slight overlap between segments avoids hairline gaps in some viewers
    doc.rect(i * segW, y, segW + 0.2, height, 'F')
  }
}
