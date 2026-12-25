/** Only the Mac app ships today. Other platforms can use the browser demo. */
export function demoLabel(userAgent: string, touchPoints: number): string | null {
  // iPadOS can request desktop pages with a Macintosh user agent.
  if (/Android|Mobile|iPhone|iPad|CrOS/iu.test(userAgent)) return "Try the demo";
  if (/Macintosh/iu.test(userAgent) && touchPoints === 0) return null;
  if (/Windows NT/iu.test(userAgent)) return "Try demo on Windows";
  if (/Linux/iu.test(userAgent)) return "Try demo on Linux";
  return "Try the demo";
}
