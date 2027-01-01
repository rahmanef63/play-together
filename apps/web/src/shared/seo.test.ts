import { describe, expect, it } from "vitest";
import { isPrivateSeoRoute, syncRouteRobots } from "./seo";

describe("route-level SEO robots policy", () => {
  it("marks private and room/game-instance routes as non-indexable", () => {
    for (const path of [
      "/room/ABCD2345",
      "/room/ABCD2345?tab=members",
      "/play/ABCD2345/controller",
      "/play/ABCD2345/display",
      "/device",
      "/ops",
      "/embed",
      "/embed/room/ABCD2345",
      "/api/health",
    ]) {
      expect(isPrivateSeoRoute(path), path).toBe(true);
    }
  });

  it("keeps the public landing and lobby-facing pages indexable", () => {
    for (const path of ["/", "/rooms", "/developers", "/templates", "/tv.html"]) {
      expect(isPrivateSeoRoute(path), path).toBe(false);
    }
  });

  it("updates the robots meta tag when the active route changes", () => {
    const attributes: Record<string, string> = { content: "index, follow" };
    const fakeDocument = {
      querySelector: () => ({
        setAttribute: (name: string, value: string) => {
          attributes[name] = value;
        },
      }),
    } as unknown as Pick<Document, "querySelector">;
    syncRouteRobots("/room/ABCD2345", fakeDocument);
    expect(attributes.content).toBe("noindex, nofollow");
    syncRouteRobots("/", fakeDocument);
    expect(attributes.content).toBe("index, follow");
  });
});
