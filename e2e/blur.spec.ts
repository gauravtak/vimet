import { expect, test } from "@playwright/test";
import { host, newPerson, seesVideoOf } from "./people";

// Blur is made for a graphics chip, which CI machines lack. A slow camera keeps the work within reach.
test.use({
  launchOptions: {
    args: ["--use-fake-device-for-media-stream=fps=5", "--use-fake-ui-for-media-stream"],
  },
});

test("background blur survives restarting the camera and reaches the call", async ({ browser }) => {
  test.setTimeout(240_000);
  const asha = await host(browser);
  const ravi = await newPerson(browser);
  await ravi.goto(asha.url());
  await ravi.getByLabel("Your name").fill("Ravi");
  const blur = ravi.getByRole("button", { name: "Blur background" });
  await blur.click();
  await expect(blur).toHaveAttribute("aria-pressed", "true", { timeout: 60_000 });
  await ravi.getByRole("button", { name: "Turn off camera" }).click();
  await ravi.getByRole("button", { name: "Turn on camera" }).click();
  await expect(blur).toHaveAttribute("aria-pressed", "true", { timeout: 60_000 });
  await ravi.getByRole("button", { name: "Join call" }).click();
  await seesVideoOf(asha, "Ravi", 90_000);
  await ravi.getByRole("button", { name: "Settings" }).click();
  await expect(ravi.getByRole("button", { name: "Stop blurring background" })).toBeVisible();
});
