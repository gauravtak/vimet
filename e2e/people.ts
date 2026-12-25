import { expect, type Browser, type Page } from "@playwright/test";

export async function newPerson(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  // Keeps hold of the browser's connections, so their real timings can be read later.
  await page.addInitScript(() => {
    const connections: RTCPeerConnection[] = [];
    Object.assign(window, { connections });
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(config?: RTCConfiguration) {
        super(config);
        connections.push(this);
      }
    };
  });
  return page;
}

export async function host(browser: Browser): Promise<Page> {
  const page = await newPerson(browser);
  await page.goto("/signup");
  const unique = Date.now().toString(36);
  await page.getByLabel("Your name").fill(`Asha ${unique}`);
  await page.getByLabel("Email").fill(`asha-${unique}@example.com`);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Create your account" }).click();
  await page.getByLabel("New room").fill("Monday catch-up");
  await page.getByRole("button", { name: "Create room" }).click();
  await page.getByRole("link", { name: "Join" }).click();
  await page.getByRole("button", { name: "Join call" }).click();
  await expect(page.getByText("Nobody else is here yet")).toBeVisible();
  return page;
}

export async function guest(browser: Browser, link: string, name: string): Promise<Page> {
  const page = await newPerson(browser);
  await page.goto(link);
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join call" }).click();
  return page;
}

/** Resolves once new frames from this person are actually being shown. */
export async function seesVideoOf(page: Page, name: string | RegExp, timeout = 20_000) {
  const video = page.getByRole("group", { name }).locator("video");
  await expect(video).toBeVisible({ timeout });
  await video.evaluate(
    (element: HTMLVideoElement) =>
      new Promise<void>((resolve) => {
        let frames = 0;
        const count = () => (++frames === 3 ? resolve() : element.requestVideoFrameCallback(count));
        element.requestVideoFrameCallback(count);
      }),
  );
}
