import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("runs the production demo and replays its lifecycle with the keyboard", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  const demo = page.getByRole("region", { name: "Mock agent demo" });
  const devtools = page.getByRole("region", { name: "Agent DevTools" });
  await demo.getByRole("button", { name: "Run mock agent" }).click();
  await expect(demo.getByRole("status")).toHaveText(
    "completed. Hello from the mock agent.",
  );
  await expect(devtools.getByText(/run\.completed/)).toBeVisible();

  const replay = devtools.getByRole("slider", { name: "Replay position" });
  await replay.press("Home");
  await expect(devtools.getByText("No events at this position.")).toBeVisible();
  await replay.press("ArrowRight");
  await expect(devtools.getByText(/run\.initializing/)).toBeVisible();
  await expect(devtools.getByText(/run\.completed/)).toHaveCount(0);
  await devtools.getByRole("button", { name: "Live" }).click();
  await expect(devtools.getByText(/run\.completed/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("updates the generated dashboard at a narrow viewport and passes the accessibility scan", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const dashboard = page.getByRole("region", { name: "Generative UI demo" });
  const update = dashboard.getByRole("button", { name: "Apply mock update" });
  await expect(dashboard.getByText("182 ms", { exact: true })).toBeVisible();
  await update.focus();
  await expect(update).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dashboard.getByText("146 ms", { exact: true })).toBeVisible();
  await expect(dashboard.getByRole("status")).toHaveText(
    "API latency updated to 146 ms.",
  );

  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    scan.violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.map(({ target }) => target),
    })),
  ).toEqual([]);

  await dashboard.getByRole("button", { name: "Reset demo" }).click();
  await expect(dashboard.getByText("182 ms", { exact: true })).toBeVisible();
});
