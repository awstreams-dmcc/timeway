import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const web = path.resolve(__dirname, "..");

// t_df22981d: the login page used to render a static "Add to home screen" banner whose markup branched on
// window.matchMedia("(display-mode: standalone)") during render. The server always rendered the banner, the
// installed app rendered null, so hydration failed (React #418). The offer is gone; the page must not branch
// on window during render, and the service worker the push provider registers must exist at the site root.
describe("PWA install offer and service worker", () => {
  it("login view renders no home-screen banner", () => {
    const src = readFileSync(path.join(web, "modules/auth/login-view.tsx"), "utf8");
    expect(src).not.toMatch(/AddToHomescreen/);
    expect(existsSync(path.join(web, "components/AddToHomescreen.tsx"))).toBe(false);
  });

  it("serves the worker that WebPushProvider registers, and the manifest the layout links", () => {
    const push = readFileSync(path.join(web, "modules/notifications/components/WebPushContext.tsx"), "utf8");
    const registered = /register\("([^"]+)"\)/.exec(push)?.[1];
    expect(registered).toBe("/service-worker.js");
    expect(existsSync(path.join(web, "public", registered as string))).toBe(true);
    const manifest = JSON.parse(readFileSync(path.join(web, "public/site.webmanifest"), "utf8"));
    expect(manifest.name).toBe("Timeway");
    expect(manifest.start_url).toBe("/");
  });
});
