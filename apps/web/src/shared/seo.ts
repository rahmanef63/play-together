const privateExact = new Set(["/room", "/play", "/device", "/ops", "/embed", "/healthz"]);
const privatePrefixes = ["/room/", "/play/", "/api/", "/embed/"];

export function isPrivateSeoRoute(path: string): boolean {
  const pathname = path.split(/[?#]/)[0] || "/";
  if (privateExact.has(pathname)) return true;
  return privatePrefixes.some((prefix) => pathname.startsWith(prefix));
}

export function syncRouteRobots(
  path: string,
  doc: Pick<Document, "querySelector"> = document,
): void {
  const meta = doc.querySelector('meta[name="robots"]');
  if (!meta) return;
  meta.setAttribute("content", isPrivateSeoRoute(path) ? "noindex, nofollow" : "index, follow");
}
