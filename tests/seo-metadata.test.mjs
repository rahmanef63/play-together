import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createWebServer } from "../apps/web/server.mjs";

const cleanups = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()?.();
});

describe("SEO, GEO, AEO and AIO metadata", () => {
  it("ships crawler directives that keep private routes out of search", async () => {
    const robots = await readFile("apps/web/public/robots.txt", "utf8");
    expect(robots).toContain("User-agent: *");
    expect(robots).toContain("Allow: /");
    expect(robots).toContain("Sitemap: https://game.rahmanef.com/sitemap.xml");
    for (const path of ["/room/", "/play/", "/device", "/ops", "/api/", "/embed", "/healthz"]) {
      expect(robots).toContain(`Disallow: ${path}`);
    }
    const sitemap = await readFile("apps/web/public/sitemap.xml", "utf8");
    expect(sitemap).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(sitemap).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(sitemap).toContain("<loc>https://game.rahmanef.com/</loc>");
  });

  it("publishes complete landing metadata and accurate structured data", async () => {
    const html = await readFile("apps/web/index.html", "utf8");
    const registry = JSON.parse(await readFile("apps/web/public/game-registry.json", "utf8"));
    expect(html).toContain('<html lang="en">');
    expect(html).toContain(
      "<title>Play Together 2.0 — Multiplayer Browser Games With Phones as Controllers</title>",
    );
    expect(html).toMatch(/<meta\s+name="description"/);
    expect(html).toContain('<meta name="robots" content="index, follow" />');
    expect(html).toContain('<link rel="canonical" href="https://game.rahmanef.com/" />');
    for (const property of [
      'property="og:type"',
      'property="og:title"',
      'property="og:description"',
      'property="og:url"',
      'property="og:image"',
      'name="twitter:card"',
      'name="twitter:title"',
      'name="twitter:description"',
      'name="twitter:image"',
    ]) {
      expect(html).toContain(property);
    }
    const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(match).toBeTruthy();
    const ld = JSON.parse(match[1]);
    const graph = ld["@graph"];
    expect(graph.map((item) => item["@type"])).toEqual(["WebSite", "WebApplication", "ItemList"]);
    const list = graph[2].itemListElement.map((entry) => entry.item);
    expect(list).toHaveLength(registry.games.length);
    for (const game of registry.games) {
      const linkedGame = list.find((item) => item.name === game.title);
      expect(linkedGame?.description).toBe(game.description);
      expect(linkedGame?.["@type"]).toBe("VideoGame");
    }
    const serializedLd = JSON.stringify(ld);
    for (const forbidden of ["aggregateRating", '"review"', "FAQPage", '"offers"', '"price"']) {
      expect(serializedLd).not.toContain(forbidden);
    }
    expect(html).not.toContain("FAQPage");
    const root = html.slice(html.indexOf('<div id="root">'), html.indexOf("<script src="));
    expect(root).toContain("Play Together 2.0 is a browser-based multiplayer game platform");
    for (const game of registry.games) expect(root).toContain(game.title);
    expect(html).toContain("<noscript>");
    const frame = await readFile("apps/web/game-frame.html", "utf8");
    expect(frame).toContain('<meta name="robots" content="noindex, nofollow" />');
  });

  it("serves robots, sitemap, shell metadata, and noindex headers on private routes", async () => {
    const root = await mkdtemp(join(tmpdir(), "play-together-seo-"));
    await mkdir(root, { recursive: true });
    await copyFile("apps/web/index.html", join(root, "index.html"));
    await copyFile("apps/web/game-frame.html", join(root, "game-frame.html"));
    await copyFile("apps/web/public/robots.txt", join(root, "robots.txt"));
    await copyFile("apps/web/public/sitemap.xml", join(root, "sitemap.xml"));
    await writeFile(join(root, "tv.html"), "<!doctype html><title>tv</title>");
    const server = createWebServer({ root });
    await new Promise((resolvePromise, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolvePromise);
    });
    cleanups.push(async () => {
      await new Promise((resolvePromise) => server.close(resolvePromise));
      await rm(root, { recursive: true, force: true });
    });
    const port = server.address().port;
    const robots = await rawRequest(port, "/robots.txt");
    expect(robots.status).toBe(200);
    expect(robots.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(robots.body).toContain("Sitemap: https://game.rahmanef.com/sitemap.xml");
    const sitemap = await rawRequest(port, "/sitemap.xml");
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers["content-type"]).toBe("application/xml; charset=utf-8");
    expect(sitemap.body).toContain("<loc>https://game.rahmanef.com/</loc>");
    const landing = await rawRequest(port, "/");
    expect(landing.status).toBe(200);
    expect(landing.headers["x-robots-tag"]).toBeUndefined();
    expect(landing.body).toContain("application/ld+json");
    expect(landing.body).toContain('<link rel="canonical" href="https://game.rahmanef.com/" />');
    for (const route of [
      "/room/ABCD2345",
      "/play/ABCD2345/controller",
      "/device",
      "/ops",
      "/embed",
      "/game-frame.html",
    ]) {
      const response = await rawRequest(port, route);
      expect(response.status, route).toBe(200);
      expect(response.headers["x-robots-tag"], route).toBe("noindex, nofollow");
    }
    for (const route of ["/developers", "/tv.html"]) {
      const response = await rawRequest(port, route);
      expect(response.headers["x-robots-tag"], route).toBeUndefined();
    }
  });
});

function rawRequest(port, path) {
  return new Promise((resolvePromise, reject) => {
    const outgoing = request({ hostname: "127.0.0.1", port, path, method: "GET" }, (incoming) => {
      let body = "";
      incoming.setEncoding("utf8");
      incoming.on("data", (chunk) => {
        body += chunk;
      });
      incoming.on("end", () =>
        resolvePromise({ status: incoming.statusCode, headers: incoming.headers, body }),
      );
    });
    outgoing.once("error", reject);
    outgoing.end();
  });
}
