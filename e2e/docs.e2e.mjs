import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("aligns home page actions and examples with the mobile content", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  await page.getByText("View the knowledge assistant example").click();
  const layout = await page.locator("main").evaluate((main) => {
    const left = (selector) =>
      main.querySelector(selector).getBoundingClientRect().left;
    const width = (selector) =>
      main.querySelector(selector).getBoundingClientRect().width;
    const root = main.ownerDocument.documentElement;
    return {
      heroAligned:
        left(".hero-copy") === left(".trace-card") &&
        width(".hero-copy") === width(".trace-card") &&
        width(".hero-copy") === width(".hero-actions a:first-child") &&
        width(".hero-copy") === width(".hero-actions a:last-child"),
      exampleAligned:
        left(".home-use-case-link") ===
          left(".home-use-case-example summary") &&
        width(".home-use-cases") ===
          width(".home-use-case-example .code-sample"),
      overflow: root.scrollWidth > root.clientWidth,
    };
  });
  expect(layout).toEqual({
    heroAligned: true,
    exampleAligned: true,
    overflow: false,
  });
});

test("keeps the playground footer at the bottom of short pages", async ({
  page,
}) => {
  const height = 1800;
  await page.setViewportSize({ width: 1600, height });
  await page.goto("/playground");

  const footer = page.getByRole("contentinfo");
  await expect(footer).toBeVisible();
  await expect
    .poll(async () => {
      const box = await footer.boundingBox();
      return box ? Math.round(box.y + box.height) : null;
    })
    .toBe(height);

  await page.setViewportSize({ width: 390, height: 600 });
  await expect(footer).not.toBeInViewport();
  await footer.scrollIntoViewIfNeeded();
  await expect(footer).toBeInViewport();
});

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

test("switches between npm and repository setup without showing both", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const slug of ["quickstart", "nextjs-example"]) {
    await page.goto(`/docs/${slug}`);
    const npmTab = page.getByRole("tab", { name: "Install with npm" });
    const repoTab = page.getByRole("tab", { name: "Clone the repo" });
    const workspaceFile = page
      .locator("summary")
      .filter({ hasText: /^package\.json$/ });

    await expect(npmTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toContainText(
      "npm install react-agent-runtime",
    );
    await expect(page.getByRole("tabpanel")).not.toContainText("pnpm install");
    await expect(workspaceFile).toBeHidden();

    await npmTab.press("ArrowRight");
    await expect(repoTab).toBeFocused();
    await expect(repoTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toContainText(
      "pnpm install --frozen-lockfile",
    );
    await expect(page.getByRole("tabpanel")).not.toContainText(
      "npm install react-agent-runtime",
    );
    if (slug === "nextjs-example") await expect(workspaceFile).toBeVisible();

    await npmTab.click();
    await expect(npmTab).toHaveAttribute("aria-selected", "true");
    await expect(workspaceFile).toBeHidden();
  }
});

test("package examples stay in the viewport and use only npm instructions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/docs/nextjs-packages");
  await expect(
    page.getByRole("heading", {
      name: "Next.js package examples",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole("tablist")).toHaveCount(0);
  const commands = page
    .locator("pre")
    .filter({ hasText: "npm install @react-agent-runtime/" });
  await expect(commands).toHaveCount(21);
  await expect(
    page.locator("pre").filter({ hasText: /pnpm install|git clone/ }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Protocols and integrations" }).click();
  await expect(page).toHaveURL(/#protocols-and-integrations$/);
  await expect(
    page.getByRole("heading", { name: "MCP", exact: true }),
  ).toBeVisible();
  expect(
    await page
      .locator("html")
      .evaluate((html) => html.scrollWidth <= html.clientWidth),
  ).toBe(true);
});

for (const path of [
  "/",
  "/docs/nextjs-packages",
  "/docs/api-reference",
  "/playground",
]) {
  test(`keeps the header and content within the viewport on ${path}`, async ({
    page,
  }) => {
    await page.goto(path);

    for (const width of [
      280, 320, 390, 570, 700, 701, 780, 781, 1024, 1440, 2560,
    ]) {
      await page.setViewportSize({ width, height: 800 });
      const header = await page
        .locator(".site-header-inner")
        .evaluate((element) => {
          const [brand, nav, actions] = Array.from(element.children, (child) =>
            child.getBoundingClientRect(),
          );
          const overlap = (first, second) =>
            first.left < second.right &&
            first.right > second.left &&
            first.top < second.bottom &&
            first.bottom > second.top;
          const pieces = element.querySelectorAll(
            ".search-trigger span, .search-trigger kbd",
          );
          const wrapped = Array.from(pieces).some((piece) => {
            const range = piece.ownerDocument.createRange();
            range.selectNodeContents(piece);
            return range.getClientRects().length > 1;
          });
          return {
            overlap:
              overlap(brand, nav) ||
              overlap(brand, actions) ||
              overlap(nav, actions),
            wrapped,
            overflow:
              element.ownerDocument.documentElement.scrollWidth >
              element.ownerDocument.documentElement.clientWidth,
          };
        });
      expect(header, `Viewport width ${width}`).toEqual({
        overlap: false,
        wrapped: false,
        overflow: false,
      });
    }
  });
}

test("keeps the search field visible while scrolling results in a short viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 701, height: 320 });
  await page.goto("/docs/nextjs-packages");
  await page.getByRole("button", { name: "Search docs" }).click();
  const dialog = page.getByRole("dialog", { name: "Search documentation" });
  const input = dialog.getByRole("searchbox");
  await input.fill("agent");
  await expect(dialog.getByRole("link").first()).toBeVisible();
  const results = dialog.locator(".search-results");
  await expect
    .poll(() =>
      results.evaluate(
        (element) => element.scrollHeight > element.clientHeight,
      ),
    )
    .toBe(true);
  const before = await input.boundingBox();
  await results.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  expect((await input.boundingBox())?.y).toBe(before?.y);
});
