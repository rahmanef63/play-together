const privatePrefixes = ["/room/", "/play/", "/api/", "/embed/"];
const privateExact = new Set(["/room", "/play", "/device", "/ops", "/healthz", "/game-frame.html"]);

export function isPrivateSeoPath(pathname) {
  if (privateExact.has(pathname) || pathname === "/embed") return true;
  return privatePrefixes.some((prefix) => pathname.startsWith(prefix));
}
