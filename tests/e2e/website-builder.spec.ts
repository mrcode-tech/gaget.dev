import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("builder entry, required project definition, empty canvases, and independent preview", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await page.getByRole("link", { name: "Website Design Builder" }).click();
  await expect(page).toHaveURL(new RegExp("/website-builder$"));
  await expect(page.getByRole("heading", { name: "Website Design Builder" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Search tools" })).toHaveCount(0);

  await page.getByLabel("Project name").fill("North Studio");
  await page.getByRole("button", { name: /Create my website/ }).click();
  await expect(page.locator('p[role="alert"]')).toContainText("Describe the website purpose");

  await page.getByLabel("Website purpose").fill("Introduce the studio and explain its services.");
  await page.getByRole("button", { name: /Create my website/ }).click();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByText("North Studio", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("note")).toContainText("refreshing or closing this page may discard unexported work");
  await page.screenshot({ path: testInfo.outputPath("website-builder-workspace-desktop-1440x1000-light.png"), fullPage: true });

  for (const breakpoint of ["Desktop", "Tablet", "Mobile"]) {
    await expect(page.getByRole("region", { name: breakpoint + " website canvas" })).toBeVisible();
  }
  await expect(page.getByText("0 sections", { exact: false })).toBeVisible();

  const previewTrigger = page.getByRole("button", { name: "Preview", exact: true }).first();
  await previewTrigger.focus();
  await previewTrigger.click();
  await expect(page.getByRole("dialog", { name: "Editorial split" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Editorial split" })).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Choose this design" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(previewTrigger).toBeFocused();
  await expect(page.getByText("0 sections", { exact: false })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const canvases = page.getByRole("region", { name: "Responsive website canvases" });
  await expect(canvases).toBeVisible();
  expect(await canvases.evaluate(element => (element as HTMLElement).scrollWidth > (element as HTMLElement).clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("website-builder-workspace-mobile-390x844-light.png"), fullPage: true });
  for (const breakpoint of ["Desktop", "Tablet", "Mobile"]) {
    await expect(page.getByRole("region", { name: breakpoint + " website canvas" })).toBeAttached();
  }
});

test("builder creation validation preserves entered values and communicates session-only state", async ({ page }) => {
  await page.goto("/website-builder");
  await page.getByRole("button", { name: /Create my website/ }).click();
  await expect(page.locator('p[role="alert"]')).toContainText("Add a project name");
  await page.getByLabel("Project name").fill("Field Notes");
  await page.getByRole("button", { name: /Create my website/ }).click();
  await expect(page.locator('p[role="alert"]')).toContainText("Describe the website purpose");
  await expect(page.getByLabel("Project name")).toHaveValue("Field Notes");
  await expect(page.getByText(/exist only in this browser session/i)).toBeVisible();
});

test("builder theme follows the host theme provider without rendering the GaGet shell", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/website-builder");
  await expect(page.getByRole("button", { name: "Light mode" })).toBeVisible();
  await page.getByLabel("Project name").fill("Night Studio");
  await page.getByLabel("Website purpose").fill("Create a calm dark-themed workspace preview.");
  await page.getByRole("button", { name: /Create my website/ }).click();
  await expect(page.locator("main").first()).toHaveAttribute("data-theme", "dark");
  await page.screenshot({ path: testInfo.outputPath("website-builder-workspace-dark-desktop-1440x900.png"), fullPage: true });
  await expect(page.getByRole("button", { name: "Light mode" })).toBeVisible();
  await page.getByRole("button", { name: "Light mode" }).click();
  await expect(page.getByRole("button", { name: "Dark mode" })).toBeVisible();
  await expect(page.locator("main").first()).toHaveAttribute("data-theme", "light");
});

test("localized builder route preserves RTL document direction and its own shell", async ({ page }) => {
  await page.goto("/fa/website-builder");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "Website Design Builder" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
});

test("project state is intentionally not restored after a page refresh", async ({ page }) => {
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("Session Only Studio");
  await page.getByLabel("Website purpose").fill("A temporary in-memory website project.");
  await page.getByRole("button", { name: /Create my website/ }).click();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Website Design Builder" })).toBeVisible();
  await expect(page.getByLabel("Project name")).toHaveValue("");
});

test("builder workspace remains viewport-contained across mobile, tablet, and desktop widths", async ({ page }, testInfo) => {
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("Responsive Studio");
  await page.getByLabel("Website purpose").fill("Verify the builder layout across target viewport sizes.");
  await page.getByRole("button", { name: /Create my website/ }).click();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  for (const width of [320, 360, 375, 390, 430, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator("main").first()).toBeVisible();
    const metrics = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    expect(metrics.document).toBeLessThanOrEqual(metrics.viewport + 1);
    expect(metrics.body).toBeLessThanOrEqual(metrics.viewport + 1);
    if (width === 320 || width === 430) {
      await page.screenshot({ path: testInfo.outputPath(`website-builder-workspace-mobile-${width}x900-light.png`), fullPage: true });
    }
  }
});


test("complete website journey creates pages, shared elements, local media, progression and verified exports", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("North Studio");
  await page.getByLabel("Website purpose").fill("Present the studio story, selected work and ways to get in touch.");
  await page.getByRole("button", { name: /Create my website/ }).click();

  await page.getByRole("button", { name: /Pages/ }).click();
  await page.getByLabel("New page name").fill("About");
  await page.getByLabel("New page route").fill("/about");
  await page.getByLabel("Page starter").selectOption("about");
  await page.getByRole("button", { name: "Preview starter" }).click();
  await expect(page.getByRole("dialog", { name: "About page starter" })).toBeVisible();
  await expect(page.getByText("Story with image", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Create page with this starter" }).click();
  await expect(page.getByRole("heading", { name: "About", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Pages · 2/ })).toBeVisible();

  await page.getByRole("region", { name: "Desktop website canvas" }).getByRole("button").filter({ hasText: "Less, but considered" }).click();
  await page.getByLabel("Choose local image").setInputFiles({
    name: "studio-story.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAFUlEQVR4nGOM6sn7z4AEmBjQAGEBAJioAlsr6J6uAAAAAElFTkSuQmCC", "base64"),
  });
  await expect(page.getByText("Attached: studio-story.png", { exact: true })).toBeVisible();
  await page.getByLabel("Image purpose").fill("A visual that introduces the studio's materials and craft.");
  await page.getByLabel("Image meaning for Image").selectOption("informative");
  await page.getByLabel("Alternative text for Image").fill("A close-up of carefully arranged studio materials");

  await page.getByRole("button", { name: /Pages/ }).click();
  await page.getByRole("button", { name: "Add shared header" }).click();
  await page.getByRole("button", { name: "Add shared footer" }).click();
  await expect(page.getByText("Referenced by 2 pages").first()).toBeVisible();
  await page.getByLabel("Primary action label").fill("Explore the studio");
  await page.getByLabel("Primary action intent").selectOption("learnMore");
  await page.getByLabel("Primary action applicability").selectOption("required");
  await page.getByLabel("Primary action destination type").selectOption("internalPage");
  await page.getByLabel("Primary action destination page").selectOption({ label: "Home (/)" });
  await page.getByLabel("Add About to navigation").click();

  const levelButtons = page.locator("nav.space-y-1 button");
  await expect(levelButtons).toHaveCount(11);
  for (let index = 0; index < 11; index += 1) {
    await levelButtons.nth(index).click();
    await page.getByRole("button", { name: "Complete mission" }).click();
    await page.getByRole("button", { name: "Complete level" }).click();
  }
  await expect(page.getByText("100%", { exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: /^Review/ }).click();
  await expect(page.getByRole("button", { name: "Confirm final review" })).toBeEnabled();
  await page.getByRole("button", { name: "Confirm final review" }).click();
  await page.getByRole("button", { name: "Export package" }).click();
  const exportDialog = page.getByRole("dialog", { name: "Review your design package" });
  await expect(exportDialog).toBeVisible();
  await expect(exportDialog.getByText("Complete", { exact: true })).toBeVisible();
  await exportDialog.getByLabel("studio-story.png").check();

  const jsonDownload = await Promise.all([
    page.waitForEvent("download"),
    exportDialog.getByRole("button", { name: "Download JSON" }).click(),
  ]).then(([download]) => download);
  const jsonPath = await jsonDownload.path();
  expect(jsonPath).toBeTruthy();
  const jsonText = await readFile(jsonPath!, "utf8");
  const blueprint = JSON.parse(jsonText) as {
    exportStatus: string;
    pages: Array<{ slug: string; instances: unknown[]; primaryVisitorAction?: { destinationPageId?: string } }>;
    sharedElements: unknown[];
    assets: Array<{ originalFileName: string; availability: string }>;
  };
  expect(blueprint.exportStatus).toBe("Complete");
  expect(blueprint.pages).toHaveLength(2);
  expect(blueprint.pages.find(item => item.slug === "/about")?.instances.length).toBeGreaterThan(0);
  expect(blueprint.pages.find(item => item.slug === "/about")?.primaryVisitorAction?.destinationPageId).toBeTruthy();
  expect(blueprint.sharedElements).toHaveLength(2);
  expect(blueprint.assets.some(asset => asset.originalFileName === "studio-story.png")).toBe(true);

  const markdownDownload = await Promise.all([
    page.waitForEvent("download"),
    exportDialog.getByRole("button", { name: "Download Markdown" }).click(),
  ]).then(([download]) => download);
  const markdownPath = await markdownDownload.path();
  const markdown = await readFile(markdownPath!, "utf8");
  expect(markdown).toContain("## Shared website elements");
  expect(markdown).toContain("Primary visitor action");

  const zipDownload = await Promise.all([
    page.waitForEvent("download"),
    exportDialog.getByRole("button", { name: "Download ZIP package" }).click(),
  ]).then(([download]) => download);
  const zipPath = await zipDownload.path();
  const zip = await readFile(zipPath!);
  expect(zip.readUInt32LE(0)).toBe(0x04034b50);
  expect(zip.includes(Buffer.from("manifest.json"))).toBe(true);
  expect(zip.includes(Buffer.from("project.json"))).toBe(true);
  expect(zip.includes(Buffer.from("handoff.md"))).toBe(true);
  expect(zip.includes(Buffer.from("studio-story.png"))).toBe(true);
  expect(zip.includes(Buffer.from("assets/"))).toBe(true);
});

test("catalogue comparison and explicit insertion preserve user control", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("North Studio");
  await page.getByLabel("Website purpose").fill("Introduce the studio and its work.");
  await page.getByRole("button", { name: /Create my website/ }).click();

  await page.getByLabel("Component category").selectOption({ label: "Introduction" });
  await page.getByLabel("Component type").selectOption("hero");
  await page.getByLabel("Compare Editorial split").check();
  await page.getByLabel("Compare Bold centered").check();
  await expect(page.getByText("2 designs selected for comparison")).toBeVisible();
  await page.getByRole("button", { name: "Compare selected designs" }).click();
  await expect(page.getByRole("dialog", { name: "Compare selected designs" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bold centered" })).toBeVisible();
  await page.getByRole("button", { name: "Close comparison" }).click();
  await expect(page.getByText(/Pairs a strong editorial headline/)).toBeVisible();

  const preview = page.getByRole("button", { name: "Preview", exact: true }).first();
  await preview.click();
  await expect(page.getByRole("dialog", { name: "Editorial split" })).toBeVisible();
  await page.getByLabel("Preview at").selectOption("mobile");
  await expect(page.getByText("Responsive sample preview")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("0 sections", { exact: false })).toBeVisible();

  await preview.click();
  await page.getByRole("button", { name: "Choose this design" }).click();
  await expect(page.getByRole("dialog", { name: "Add Editorial split" })).toBeVisible();
  await page.getByLabel("Insertion position").selectOption("end");
  await page.getByRole("button", { name: "Insert section" }).click();
  await expect(page.getByText("1 sections", { exact: false })).toBeVisible();

  await page.getByLabel("Title", { exact: true }).fill("Design with intention");
  await expect(page.getByText("Design with intention", { exact: true })).toHaveCount(3);
});

test("replacement is same-type, previewed, cancellable, and confirmation preserves the instance", async ({ page }) => {
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("Field Notes");
  await page.getByLabel("Website purpose").fill("Show selected writing and projects.");
  await page.getByRole("button", { name: /Create my website/ }).click();

  await page.getByRole("button", { name: "Preview", exact: true }).first().click();
  await page.getByRole("button", { name: "Choose this design" }).click();
  await page.getByRole("button", { name: "Insert section" }).click();
  await expect(page.getByText("Editorial split", { exact: true }).last()).toBeVisible();

  await page.getByLabel("Replace design").selectOption("hero-bold");
  await expect(page.getByRole("dialog", { name: "Replace with Bold centered" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel replacement" }).click();
  await expect(page.getByLabel("Replace design")).toHaveValue("hero-editorial");
  await expect(page.getByRole("dialog", { name: "Replace with Bold centered" })).toHaveCount(0);

  await page.getByLabel("Replace design").selectOption("hero-bold");
  await page.getByRole("button", { name: "Confirm replacement" }).click();
  await expect(page.getByText("Bold centered", { exact: true }).last()).toBeVisible();
  await expect(page.getByText(/Design replaced/)).toBeVisible();
});

test("composition supports independent duplicate, accessible move, and confirmed removal", async ({ page }) => {
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("Field Notes");
  await page.getByLabel("Website purpose").fill("Build a simple landing page.");
  await page.getByRole("button", { name: /Create my website/ }).click();
  await page.getByRole("button", { name: "Preview", exact: true }).first().click();
  await page.getByRole("button", { name: "Choose this design" }).click();
  await page.getByRole("button", { name: "Insert section" }).click();
  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(page.getByText("2 sections", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "↓ Move down" }).click();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("alertdialog", { name: "Remove this section?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep section" }).click();
  await expect(page.getByText("2 sections", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Remove section" }).click();
  await expect(page.getByText("1 sections", { exact: false })).toBeVisible();
});


test("insertion positions and drag-and-drop ordering update the active breakpoint only", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("Studio Portfolio");
  await page.getByLabel("Website purpose").fill("Show selected work and services.");
  await page.getByRole("button", { name: /Create my website/ }).click();

  const editorialCard = page.locator("article").filter({ has: page.getByRole("checkbox", { name: "Compare Editorial split" }) });
  await editorialCard.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Editorial split" })).toBeVisible();
  await page.getByRole("button", { name: "Choose this design" }).click();
  await page.getByRole("button", { name: "Insert section" }).click();

  const boldCard = page.locator("article").filter({ has: page.getByRole("checkbox", { name: "Compare Bold centered" }) });
  await boldCard.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Bold centered" })).toBeVisible();
  await page.getByRole("button", { name: "Choose this design" }).click();
  await page.getByLabel("Insertion position").selectOption("after");
  await page.getByLabel("Reference section").selectOption({ label: "Editorial split" });
  await page.getByRole("button", { name: "Insert section" }).click();
  await expect(page.getByText("2 sections", { exact: false })).toBeVisible();

  const desktop = page.getByRole("region", { name: "Desktop website canvas" });
  await desktop.getByLabel("Reorder Bold centered").dragTo(desktop.getByLabel("Reorder Editorial split"));
  await expect(desktop.locator("[data-section-sample]").first()).toHaveAttribute("data-section-sample", "hero-bold");
  await expect(desktop.locator("[data-section-sample]").first().getByRole("button").last()).toContainText("Make room for better ideas");
  const tablet = page.getByRole("region", { name: "Tablet website canvas" });
  await expect(tablet.locator("[data-section-sample]").first()).toHaveAttribute("data-section-sample", "hero-editorial");
  await expect(tablet.locator("[data-section-sample]").first().getByRole("button").last()).toContainText("Objects made to be lived with");
});


test("shared membership changes are disabled outside the desktop canvas", async ({ page }) => {
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("Responsive Studio");
  await page.getByLabel("Website purpose").fill("Keep shared structure consistent.");
  await page.getByRole("button", { name: /Create my website/ }).click();
  await page.getByRole("button", { name: "Tablet" }).first().click();
  await page.getByRole("button", { name: "Preview", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Switch to Desktop to insert" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Desktop" }).first().click();
  await page.getByRole("button", { name: "Preview", exact: true }).first().click();
  await page.getByRole("button", { name: "Choose this design" }).click();
  await page.getByRole("button", { name: "Insert section" }).click();
  await page.getByRole("button", { name: "Tablet" }).first().click();
  await expect(page.getByRole("button", { name: "Duplicate" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Remove" })).toBeDisabled();
  await expect(page.getByLabel("Replace design")).toBeDisabled();
});


test("sample-defined responsive options affect only the selected breakpoint", async ({ page }) => {
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("Common Ground");
  await page.getByLabel("Website purpose").fill("Present a considered product collection.");
  await page.getByRole("button", { name: /Create my website/ }).click();
  await page.getByLabel("Component category").selectOption({ label: "Products and services" });
  await page.getByLabel("Component type").selectOption("product-grid");
  await page.getByRole("button", { name: "Preview", exact: true }).first().click();
  await page.getByRole("button", { name: "Choose this design" }).click();
  await page.getByRole("button", { name: "Insert section" }).click();

  await page.getByRole("button", { name: "Tablet" }).first().click();
  const tabletColumns = page.getByLabel("Columns on Tablet");
  await expect(tabletColumns).toHaveValue("__shared__");
  await tabletColumns.selectOption("2");
  await expect(tabletColumns).toHaveValue("2");
  await page.getByRole("button", { name: "Mobile" }).first().click();
  await expect(page.getByLabel("Columns on Mobile")).toHaveValue("__shared__");
  await page.getByRole("button", { name: "Desktop" }).first().click();
  await expect(page.getByRole("combobox", { name: "Columns", exact: true })).toHaveValue("3");
});




test("image fields and purpose placeholders update every shared canvas preview", async ({ page }) => {
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("Image Studio");
  await page.getByLabel("Website purpose").fill("Present the studio with an editorial image.");
  await page.getByRole("button", { name: /Create my website/ }).click();
  await page.getByRole("button", { name: "Preview", exact: true }).first().click();
  await page.getByRole("button", { name: "Choose this design" }).click();
  await page.getByRole("button", { name: "Insert section" }).click();
  await page.getByLabel("Image purpose").fill("Wide photograph of the studio workspace");
  await expect(page.getByRole("img", { name: "Wide photograph of the studio workspace" })).toHaveCount(3);
  const imageUrl = "https://images.example.test/studio-workspace.jpg";
  await page.getByLabel("Image", { exact: true }).fill(imageUrl);
  await expect(page.locator('img[src="' + imageUrl + '"]')).toHaveCount(3);
});

test("all published component previews pass WCAG accessibility smoke checks", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("Catalogue review");
  await page.getByLabel("Website purpose").fill("Review all available sample designs.");
  await page.getByRole("button", { name: /Create my website/ }).click();

  const previews = page.getByRole("button", { name: "Preview", exact: true });
  const count = await previews.count();
  expect(count).toBeGreaterThanOrEqual(25);
  for (let index = 0; index < count; index += 1) {
    await previews.nth(index).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("This sample preview is currently unavailable.")).toHaveCount(0);
    const accessibility = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(accessibility.violations.map(violation => ({
      id: violation.id,
      impact: violation.impact,
      description: violation.help,
      nodes: violation.nodes.map(node => ({ target: node.target, failureSummary: node.failureSummary })),
    })), "Sample preview accessibility for catalogue item " + index).toEqual([]);
    await page.keyboard.press("Escape");
  }
});

test("keyboard users can select, insert, edit, duplicate, move, replace, and remove sections", async ({ page }) => {
  await page.goto("/website-builder");
  await page.getByLabel("Project name").fill("Keyboard Studio");
  await page.getByLabel("Website purpose").fill("Use the builder without a pointer.");
  await page.getByRole("button", { name: /Create my website/ }).click();

  const preview = page.getByRole("button", { name: "Preview", exact: true }).first();
  await preview.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Editorial split" })).toBeVisible();

  const choose = page.getByRole("button", { name: "Choose this design" });
  await choose.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Add Editorial split" })).toBeVisible();

  const position = page.getByLabel("Insertion position");
  await position.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  const insert = page.getByRole("button", { name: "Insert section" });
  await insert.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("1 sections", { exact: false })).toBeVisible();

  const title = page.getByLabel("Title", { exact: true });
  await title.focus();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("Keyboard composed title");
  await expect(page.getByText("Keyboard composed title", { exact: true })).toHaveCount(3);

  const duplicate = page.getByRole("button", { name: "Duplicate" });
  await duplicate.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("2 sections", { exact: false })).toBeVisible();

  const move = page.getByRole("button", { name: "↓ Move down" });
  await move.focus();
  await page.keyboard.press("Enter");

  const replacement = page.getByLabel("Replace design");
  await replacement.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Replace with Bold centered" })).toBeVisible();
  const confirmReplacement = page.getByRole("button", { name: "Confirm replacement" });
  await confirmReplacement.focus();
  await page.keyboard.press("Enter");

  const remove = page.getByRole("button", { name: "Remove" });
  await remove.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alertdialog", { name: "Remove this section?" })).toBeVisible();
  const confirmRemoval = page.getByRole("button", { name: "Remove section" });
  await confirmRemoval.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("1 sections", { exact: false })).toBeVisible();
});

for (const viewport of [
  { width: 1440, height: 900, label: "desktop" },
  { width: 768, height: 1024, label: "tablet" },
  { width: 390, height: 844, label: "mobile" },
]) {
  test("website builder shell has no WCAG A/AA violations at " + viewport.label, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/website-builder");
    await page.getByLabel("Project name").fill("Accessibility review");
    await page.getByLabel("Website purpose").fill("Review the responsive workspace.");
    await page.getByRole("button", { name: /Create my website/ }).click();
    const accessibility = await new AxeBuilder({ page })
      .include("main")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(accessibility.violations.map(violation => ({
      id: violation.id,
      impact: violation.impact,
      description: violation.help,
      nodes: violation.nodes.map(node => node.target),
    })), "Builder shell accessibility at " + viewport.width + "px").toEqual([]);
  });
}
