import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("opens the mobile docs menu without moving the article", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/docs/quickstart");
  const title = page.getByRole("heading", { name: "Quickstart", exact: true });
  const before = await title.boundingBox();

  await page.getByText("Documentation menu", { exact: true }).click();
  const exampleLink = page
    .getByRole("navigation", { name: "Documentation", exact: true })
    .getByRole("link", { name: "Full Next.js project" });
  await expect(exampleLink).toBeVisible();
  expect((await title.boundingBox())?.y).toBe(before?.y);

  await exampleLink.click();
  await expect(
    page.getByRole("heading", { name: "Full Next.js project", exact: true }),
  ).toBeVisible();
  await expect(exampleLink).toBeHidden();
  await page
    .locator("summary")
    .filter({ hasText: "app/api/assistant/route.ts" })
    .click();
  await expect(
    page.getByLabel("app/api/assistant/route.ts code sample"),
  ).toContainText("createAgentRuntime");
});

test("runs the production demo and replays its lifecycle with the keyboard", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const response = await page.goto("/playground");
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
  await page.goto("/playground");
  await page.getByRole("combobox", { name: "Choose a scenario" }).click();
  await page
    .getByRole("option", { name: "Generative UI", exact: true })
    .click();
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

test("navigates the public site, searches docs, and reviews a mock action", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Build AI agents for React",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Search docs" }).click();
  const search = page.getByRole("dialog", { name: "Search documentation" });
  await search.getByRole("searchbox").fill("human approvals");
  await search.getByRole("link", { name: /Human approvals/ }).click();
  await expect(
    page.getByRole("heading", { name: "Human approvals", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Playground" })
    .click();
  await page.getByRole("button", { name: "Approvals", exact: true }).click();
  const review = page.getByRole("region", { name: "Review a tool action" });
  await review
    .getByRole("textbox", { name: "Draft title" })
    .fill("Stage 17 release notes");
  await review.getByRole("button", { name: "Request approval" }).click();
  await expect(review.getByRole("status")).toHaveText("Waiting for review…");
  await review.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(review.getByRole("status")).toHaveText(
    "Saved locally: Stage 17 release notes",
  );
});

for (const path of ["/", "/docs/nextjs-example"]) {
  test(`checks WCAG A and AA rules on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await expect(page.getByRole("main")).toBeVisible();

    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      violations.map(({ id, nodes }) => ({
        id,
        nodes: nodes.map(({ target }) => target),
      })),
    ).toEqual([]);
  });
}
