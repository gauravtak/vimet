import { expect, test, type Browser, type Page } from "@playwright/test";

/** Limits for browsers on the same machine, so they measure Vimet and not the network. */
const LIMITS = { firstVideoMs: 5000, roundTripMs: 50, bufferMs: 200 };

async function newPerson(browser: Browser): Promise<Page> {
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

async function host(browser: Browser): Promise<Page> {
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

async function guest(browser: Browser, link: string, name: string): Promise<Page> {
  const page = await newPerson(browser);
  await page.goto(link);
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join call" }).click();
  return page;
}

/** Resolves once new frames from this person are actually being shown. */
async function seesVideoOf(page: Page, name: string | RegExp) {
  const video = page.getByRole("group", { name }).locator("video");
  await expect(video).toBeVisible();
  await video.evaluate(
    (element: HTMLVideoElement) =>
      new Promise<void>((resolve) => {
        let frames = 0;
        const count = () => (++frames === 3 ? resolve() : element.requestVideoFrameCallback(count));
        element.requestVideoFrameCallback(count);
      }),
  );
}

const readTimings = (page: Page) =>
  page.evaluate(async () => {
    const { connections } = window as unknown as { connections: RTCPeerConnection[] };
    let roundTripMs = 0;
    let bufferMs = 0;
    let framesDecoded = 0;
    for (const connection of connections.filter((c) => c.connectionState === "connected")) {
      (await connection.getStats()).forEach((stat) => {
        if (stat.type === "candidate-pair" && stat.nominated && stat.currentRoundTripTime !== undefined) {
          roundTripMs = Math.max(roundTripMs, stat.currentRoundTripTime * 1000);
        }
        if (stat.type === "inbound-rtp" && stat.kind === "video" && stat.jitterBufferEmittedCount) {
          bufferMs = Math.max(bufferMs, (stat.jitterBufferDelay / stat.jitterBufferEmittedCount) * 1000);
          framesDecoded += stat.framesDecoded;
        }
      });
    }
    return { roundTripMs, bufferMs, framesDecoded };
  });

test("two people see each other quickly, chat, share a screen and leave", async ({ browser }) => {
  const asha = await host(browser);
  const ravi = await newPerson(browser);
  await ravi.goto(asha.url());
  await ravi.getByLabel("Your name").fill("Ravi");
  await expect(ravi.getByRole("button", { name: "Join call" })).toBeEnabled();

  const clicked = Date.now();
  await ravi.getByRole("button", { name: "Join call" }).click();
  await seesVideoOf(ravi, /^Asha/);
  const firstVideoMs = Date.now() - clicked;
  await seesVideoOf(asha, "Ravi");

  await ravi.waitForTimeout(5000);
  const timings = await readTimings(ravi);
  console.log("Timings on one machine:", { firstVideoMs, ...timings });
  expect(firstVideoMs).toBeLessThan(LIMITS.firstVideoMs);
  expect(timings.framesDecoded).toBeGreaterThan(0);
  expect(timings.roundTripMs).toBeLessThan(LIMITS.roundTripMs);
  expect(timings.bufferMs).toBeLessThan(LIMITS.bufferMs);

  await ravi.getByRole("button", { name: "Chat", exact: true }).click();
  await ravi.getByLabel("Message", { exact: true }).fill("Hello from Ravi");
  await ravi.getByRole("button", { name: "Send" }).click();
  await asha.getByRole("button", { name: "Chat (1 new)" }).click();
  await expect(asha.getByRole("log")).toContainText("Hello from Ravi");

  await asha.getByRole("button", { name: "Share screen" }).click();
  await expect(asha.getByText("Everyone can see your screen")).toBeVisible();
  await expect(ravi.getByText(/^Asha .* is sharing$/)).toBeVisible();
  await asha.getByRole("button", { name: "Stop sharing screen" }).click();
  await expect(ravi.getByText(/is sharing$/)).toBeHidden();

  await asha.getByRole("button", { name: "Turn off camera" }).click();
  await expect(ravi.getByRole("group", { name: /^Asha/ }).locator("video")).toBeHidden();

  await ravi.getByRole("button", { name: "Leave call" }).click();
  await expect(ravi.getByRole("heading", { name: "You left the call" })).toBeVisible();
  await expect(asha.getByText("Nobody else is here yet")).toBeVisible();
});

test("the host can remove a guest and lock the room behind them", async ({ browser }) => {
  const asha = await host(browser);
  const ravi = await guest(browser, asha.url(), "Ravi");
  await seesVideoOf(ravi, /^Asha/);
  await asha.getByRole("button", { name: "People" }).click();
  await asha.getByRole("button", { name: "Remove Ravi" }).click();
  await expect(ravi.getByRole("heading", { name: "The host removed you from the call" })).toBeVisible();

  await asha.getByRole("button", { name: "Lock room" }).click();
  await expect(asha.getByText("Nobody new can join, even with the link.")).toBeVisible();
  await ravi.getByRole("button", { name: "Rejoin" }).click();
  await ravi.getByLabel("Your name").fill("Someone else");
  await ravi.getByRole("button", { name: "Join call" }).click();
  await expect(ravi.getByRole("alert")).toContainText("The host has locked this room");

  await asha.getByLabel("People").getByRole("button", { name: "Unlock room" }).click();
  await expect(asha.getByRole("button", { name: "Lock room" })).toBeVisible();
  await ravi.getByRole("button", { name: "Join call" }).click();
  await seesVideoOf(ravi, /^Asha/);
});

test("a third person joins and everyone sees everyone", async ({ browser }) => {
  const asha = await host(browser);
  const ravi = await guest(browser, asha.url(), "Ravi");
  const mia = await guest(browser, asha.url(), "Mia");
  await seesVideoOf(mia, "Ravi");
  await seesVideoOf(mia, /^Asha/);
  await seesVideoOf(ravi, "Mia");
  await seesVideoOf(asha, "Mia");
});

test("background blur survives restarting the camera and reaches the call", async ({ browser }) => {
  const asha = await host(browser);
  const ravi = await newPerson(browser);
  await ravi.goto(asha.url());
  await ravi.getByLabel("Your name").fill("Ravi");
  const blur = ravi.getByRole("button", { name: "Blur background" });
  await blur.click();
  await expect(blur).toHaveAttribute("aria-pressed", "true");
  await ravi.getByRole("button", { name: "Turn off camera" }).click();
  await ravi.getByRole("button", { name: "Turn on camera" }).click();
  await expect(blur).toHaveAttribute("aria-pressed", "true");
  await ravi.getByRole("button", { name: "Join call" }).click();
  await seesVideoOf(asha, "Ravi");
  await ravi.getByRole("button", { name: "Settings" }).click();
  await expect(ravi.getByRole("button", { name: "Stop blurring background" })).toBeVisible();
});
