import { describe, expect, it } from "vitest";
import {
  activePage, CATALOGUE, createProject, insertSample, markMissionsForReview,
} from "@/lib/website-builder/model";
import {
  addSharedSiteElement, applyIdentityDraft, attachSessionAsset, buildBlueprintPayload, createIdentityDraft, createPage, createPageFromStarter, deletePageWithResolution, isValidContactDestination, validateNavigation,
  duplicatePage, evaluateIdentity, evaluateProjectQuality, findPageReferences, getReadinessSummary, getProgressSummary,
  normalizePageRoute, registerSessionAsset, removeSessionAsset, renderMarkdownHandoff, reorderPage,
  setContentPlaceholderPurpose, setContentStatus, stableSerialize, updateImageSlotMetadata,
  updatePageMetadata, updatePrimaryVisitorAction, updateSharedSiteElementContent, removeSharedSiteElement, validatePageRoute,
} from "@/lib/website-builder/advanced";

const input = { name: "North Studio", purpose: "Introduce the studio and its services.", businessType: "Studio", audience: "Clients" };

describe("website builder advanced domain contracts", () => {
  it("normalizes and validates unique, stable page routes", () => {
    let project = createProject(input);
    const about = createPage(project, "About", "/About", "Tell the studio story.");
    expect(about.ok).toBe(true);
    if (about.ok) project = about.value;
    expect(normalizePageRoute("//ABOUT/")).toBe("/about");
    expect(validatePageRoute(project, "/ABOUT")).toContain("Another page already uses this route.");
    expect(validatePageRoute(project, "/bad route")).toContain("Use a route with lowercase letters, numbers, and hyphens.");
  });

  it("updates page metadata atomically and preserves the home route", () => {
    const project = createProject(input);
    const home = project.pages[0];
    const invalid = updatePageMetadata(project, home.id, { slug: "/welcome" });
    expect(invalid).toMatchObject({ ok: false });
    const updated = updatePageMetadata(project, home.id, { name: "Home page", title: "North Studio — Home", metaDescription: "A considered studio." });
    expect(updated.ok).toBe(true);
    if (updated.ok) expect(updated.value.pages[0]).toMatchObject({
      name: "Home page", slug: "/", metadata: { title: "North Studio — Home", description: "A considered studio." },
    });
  });

  it("duplicates page and instance identities while preserving authored content and responsive state", () => {
    let project = createProject(input);
    const sourcePage = activePage(project);
    const populated = insertSample(sourcePage, CATALOGUE.find(sample => sample.id === "hero-editorial")!);
    project = { ...project, pages: [populated] };
    const duplicate = duplicatePage(project, populated.id);
    expect(duplicate.ok).toBe(true);
    if (!duplicate.ok) return;
    const copy = duplicate.value.pages[1];
    expect(copy.id).not.toBe(populated.id);
    expect(copy.slug).not.toBe(populated.slug);
    expect(copy.instances[0].id).not.toBe(populated.instances[0].id);
    expect(copy.instances[0].content).toEqual(populated.instances[0].content);
    expect(copy.layouts.desktop.order).toEqual([copy.instances[0].id]);
    expect(copy.sharedElementReferences).toEqual(populated.sharedElementReferences);
  });

  it("requires an explicit resolution for every incoming page reference before deletion", () => {
    let project = createProject(input);
    const aboutResult = createPage(project, "About", "/about");
    expect(aboutResult.ok).toBe(true);
    if (!aboutResult.ok) return;
    project = aboutResult.value;
    const home = project.pages[0];
    const populated = insertSample(home, CATALOGUE.find(sample => sample.id === "hero-editorial")!);
    const linked = { ...populated, instances: populated.instances.map(instance => ({
      ...instance, content: { ...instance.content, button: "page:" + project.pages[1].id },
    })) };
    project = { ...project, pages: [linked, project.pages[1]] };
    const refs = findPageReferences(project, project.pages[1].id);
    expect(refs).toHaveLength(1);
    expect(deletePageWithResolution(project, project.pages[1].id, {})).toMatchObject({ ok: false });
    const result = deletePageWithResolution(project, project.pages[1].id, {
      [refs[0].id]: { action: "retarget", targetPageId: project.pages[0].id },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.pages).toHaveLength(1);
      expect(result.value.pages[0].instances[0].content.button).toBe("page:" + project.pages[0].id);
    }
  });

  it("does not reorder pages when the requested page or target is invalid", () => {
    const project = createProject(input);
    expect(reorderPage(project, "missing", 0)).toBe(project);
    expect(reorderPage(project, project.pages[0].id, 0)).toBe(project);
  });

  it("requires a purpose for empty placeholder content and validates final content", () => {
    const page = insertSample(activePage(createProject(input)), CATALOGUE.find(sample => sample.id === "hero-editorial")!);
    const instance = page.instances[0];
    expect(setContentStatus(page, instance.id, "title", "final").ok).toBe(true);
    const emptyBody = { ...page, instances: page.instances.map(item => item.id === instance.id
      ? { ...item, content: { ...item.content, body: "" } } : item) };
    expect(setContentStatus(emptyBody, instance.id, "body", "placeholder")).toMatchObject({ ok: false });
    const purpose = setContentPlaceholderPurpose(emptyBody, instance.id, "body", "Draft the studio introduction.");
    expect(purpose.ok).toBe(true);
    if (purpose.ok) expect(setContentStatus(purpose.value, instance.id, "body", "placeholder").ok).toBe(true);
    expect(setContentStatus(page, instance.id, "title", "missing").ok).toBe(true);
  });

  it("validates local media metadata, alt text, and asset references without storing file bytes", () => {
    let project = createProject(input);
    const page = insertSample(activePage(project), CATALOGUE.find(sample => sample.id === "hero-editorial")!);
    project = { ...project, pages: [page] };
    const asset = {
      id: "asset-session-1", fileName: "studio.jpg", mimeType: "image/jpeg", size: 12000,
      width: 1600, height: 900, altText: "", createdAtSessionOrder: 1,
    };
    expect(registerSessionAsset(project, { ...asset, mimeType: "image/svg+xml" })).toMatchObject({ ok: false });
    const registered = registerSessionAsset(project, asset);
    expect(registered.ok).toBe(true);
    if (!registered.ok) return;
    project = registered.value;
    const attached = attachSessionAsset(page, page.instances[0].id, "image", asset.id, project);
    expect(attached.ok).toBe(true);
    if (!attached.ok) return;
    project = { ...project, pages: [attached.value] };
    expect(removeSessionAsset(project, asset.id)).toMatchObject({ ok: false });
    expect(updateImageSlotMetadata(attached.value, page.instances[0].id, "image", { meaning: "decorative", altText: "Not allowed" })).toMatchObject({ ok: false });
    const metadata = updateImageSlotMetadata(attached.value, page.instances[0].id, "image", { meaning: "informative", altText: "A sunlit studio workspace with a worktable." });
    expect(metadata.ok).toBe(true);
    if (metadata.ok) {
      project = { ...project, pages: [metadata.value] };
      expect(evaluateProjectQuality(project).some(finding => finding.ruleId === "media.alt.missing")).toBe(false);
    }
  });

  it("keeps image alt-text findings actionable until informative media is described", () => {
    let project = createProject(input);
    const page = insertSample(activePage(project), CATALOGUE.find(sample => sample.id === "hero-editorial")!);
    project = { ...project, pages: [page] };
    const asset = { id: "asset-1", fileName: "hero.webp", mimeType: "image/webp", size: 1000, width: 800, height: 600, altText: "", createdAtSessionOrder: 1 };
    const registered = registerSessionAsset(project, asset);
    if (!registered.ok) throw new Error(registered.error);
    const attached = attachSessionAsset(page, page.instances[0].id, "image", asset.id, registered.value);
    if (!attached.ok) throw new Error(attached.error);
    project = { ...registered.value, pages: [attached.value] };
    const unclassified = updateImageSlotMetadata(attached.value, page.instances[0].id, "image", { meaning: "informative" });
    if (!unclassified.ok) throw new Error(unclassified.error);
    project = { ...registered.value, pages: [unclassified.value] };
    expect(evaluateProjectQuality(project).some(finding => finding.ruleId === "media.alt.missing")).toBe(true);
    const summary = getReadinessSummary(project);
    expect(summary.readyForHandoff).toBe(false);
    expect(summary.blocking).toBeGreaterThan(0);
  });

  it("evaluates semantic color roles and sample-specific identity compatibility", () => {
    const project = createProject(input);
    const draft = createIdentityDraft(project.identity);
    expect(evaluateIdentity(draft)).toHaveLength(8);
    expect(evaluateIdentity({ ...draft, mutedText: "#ffffff" }).some(check => check.role.includes("Muted text") && !check.passes)).toBe(true);
    expect(evaluateIdentity({ ...draft, border: "#ffffff" }).some(check => check.role === "Border on surface" && !check.passes)).toBe(true);
    const hero = CATALOGUE.find(item => item.id === "hero-editorial")!;
    const footer = CATALOGUE.find(item => item.id === "footer-simple")!;
    expect(hero.identityCompatibility.imageDirection).toBe(true);
    expect(hero.identityCompatibility.buttonStyle).toBe(true);
    expect(footer.identityCompatibility.imageDirection).toBe(false);
  });

  it("applies a valid identity draft without changing page composition", () => {
    const project = createProject(input);
    const draft = createIdentityDraft(project.identity);
    const updated = applyIdentityDraft(project, { ...draft, direction: "editorial", headingFont: "Georgia", bodyFont: "Arial", typeScale: "expressive", imageDirection: "editorial", buttonStyle: "outline", spacing: "spacious" });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.value.identity).toMatchObject({ direction: "editorial", headingFont: "Georgia", bodyFont: "Arial", typeScale: "expressive", buttonStyle: "outline", spacing: "spacious" });
      expect(updated.value.pages).toEqual(project.pages);
      expect(updated.value.pages[0].layouts).toEqual(project.pages[0].layouts);
    }
    expect(evaluateIdentity(project.identity)).toHaveLength(8);
    expect(applyIdentityDraft(project, { ...draft, buttonStyle: "freeform" as "solid" })).toMatchObject({ ok: false });
  });

  it("calculates mission progress separately from user-declared level completion", () => {
    const project = createProject(input);
    const first = project.missions[0];
    const inProgress = { ...project, missions: project.missions.map(item => item.id === first.id ? { ...item, status: "In progress" as const } : item) };
    const summary = getProgressSummary(inProgress);
    expect(summary.overallPercent).toBe(0);
    expect(summary.levels[0].status).toBe("In progress");
    expect(summary.nextMission?.id).toBe(first.id);
    const levelOnly = { ...inProgress, completedLevels: [0] };
    expect(getProgressSummary(levelOnly).overallPercent).toBe(0);
    expect(getProgressSummary(levelOnly).levels[0].levelComplete).toBe(true);
    const complete = { ...levelOnly, missions: levelOnly.missions.map(item => item.id === first.id ? { ...item, status: "Complete" as const } : item) };
    expect(getProgressSummary(complete).overallPercent).toBeGreaterThan(0);
  });

  it("marks completed dependent missions Needs review without changing Not needed decisions", () => {
    const project = createProject(input);
    const withStatuses = { ...project, missions: project.missions.map((mission, index) => index === 2
      ? { ...mission, status: "Complete" as const, notNeeded: false }
      : index === 3 ? { ...mission, status: "Complete" as const, notNeeded: true } : mission) };
    const updated = markMissionsForReview(withStatuses, [2, 3]);
    expect(updated.missions[2].status).toBe("Needs review");
    expect(updated.missions[3].status).toBe("Complete");
    expect(updated.missions[3].notNeeded).toBe(true);
  });

  it("exports Complete only after all missions and final review, and excludes unconfirmed identity drafts", () => {
    const project = createProject(input);
    const draft = createIdentityDraft(project.identity);
    const withDraft = { ...project, identityDraft: { ...draft, direction: "minimal" } };
    const incomplete = buildBlueprintPayload(withDraft);
    expect(incomplete.status).toBe("Incomplete");
    expect((incomplete.project as { identityDraft?: unknown }).identityDraft).toBeUndefined();
    const completed = { ...project, missions: project.missions.map(mission => ({ ...mission, status: "Complete" as const })), finalReviewConfirmed: true };
    expect(buildBlueprintPayload(completed).status).toBe("Complete");
    expect(buildBlueprintPayload({ ...completed, missions: completed.missions.map((mission,index)=>index===0?{...mission,status:"Needs review" as const}:mission) }).status).toBe("Incomplete");
  });

  it("creates pages from explicit starters and attaches shared elements to every page", () => {
    let project = createProject(input);
    const starter = createPageFromStarter(project, "About", "/about", "about");
    expect(starter.ok).toBe(true);
    if (!starter.ok) return;
    project = starter.value;
    const about = project.pages.find(page => page.slug === "/about")!;
    expect(about.instances.map(instance => instance.sampleId)).toEqual(["hero-minimal", "story-split", "team-grid"]);
    const header = addSharedSiteElement(project, {
      role: "header", sampleId: "header-editorial", sampleVersion: "1.0.0",
      content: { brand: "North Studio" }, configuration: {},
    });
    expect(header.ok).toBe(true);
    if (!header.ok) return;
    expect(header.value.pages.every(page => page.sharedElementReferences?.length === 1)).toBe(true);
    const updated = updateSharedSiteElementContent(header.value, header.value.sharedElements![0].id, "brand", "North Studio Studio");
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.value.sharedElements![0].content.brand).toBe("North Studio Studio");
      expect(removeSharedSiteElement(updated.value, updated.value.sharedElements![0].id).pages.every(page => !page.sharedElementReferences?.length)).toBe(true);
    }
  });

  it("requires a valid primary visitor action only when the user marks it required", () => {
    const project = createProject(input);
    const page = project.pages[0];
    const optional = updatePrimaryVisitorAction(project, page.id, { label: "Explore", applicability: "optional", destinationKind: "externalUrl" });
    expect(optional.ok).toBe(true);
    if (!optional.ok) return;
    expect(evaluateProjectQuality(optional.value).some(finding => finding.ruleId === "homepage.primary-action.incomplete")).toBe(false);
    const required = updatePrimaryVisitorAction(optional.value, page.id, { applicability: "required" });
    expect(required.ok).toBe(true);
    if (required.ok) expect(evaluateProjectQuality(required.value).some(finding => finding.ruleId === "homepage.primary-action.incomplete")).toBe(true);
  });

  it("tracks primary-action page references and resolves them before deletion", () => {
    const project = createProject(input);
    const created = createPage(project, "About", "/about");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const about = created.value.pages.find(page => page.slug === "/about")!;
    const action = updatePrimaryVisitorAction(created.value, created.value.pages[0].id, {
      label: "Learn more", intent: "learnMore", applicability: "required",
      destinationKind: "internalPage", destinationPageId: about.id,
    });
    expect(action.ok).toBe(true);
    if (!action.ok) return;
    const refs = findPageReferences(action.value, about.id);
    expect(refs.some(ref => ref.kind === "primaryAction")).toBe(true);
    const ref = refs.find(item => item.kind === "primaryAction")!;
    const deleted = deletePageWithResolution(action.value, about.id, { [ref.id]: { action: "remove" } });
    expect(deleted.ok).toBe(true);
    if (deleted.ok) expect(deleted.value.pages[0].primaryVisitorAction?.applicability).toBe("notApplicable");
  });

  it("validates email and telephone contact destinations and reports invalid navigation drafts", () => {
    expect(isValidContactDestination("mailto:hello@example.com")).toBe(true);
    expect(isValidContactDestination("tel:+1 212 555 0199")).toBe(true);
    expect(isValidContactDestination("mailto:bad-address")).toBe(false);
    const project = createProject(input);
    const item = {
      id: "nav-invalid", label: "Contact", order: 0, destinationKind: "contact" as const,
      destinationValue: "mailto:bad-address", visibleOn: ["desktop" as const],
    };
    expect(validateNavigation({ ...project, navigationItems: [item] })).toHaveLength(1);
  });

  it("serializes deterministically and includes page, breakpoint, content, and media details in Markdown", () => {
    const project = createProject(input);
    const first = stableSerialize({ z: 1, a: { y: 2, x: 3 } });
    const second = stableSerialize({ a: { x: 3, y: 2 }, z: 1 });
    expect(first).toBe(second);
    const markdown = renderMarkdownHandoff(project);
    expect(markdown).toContain("## Visual identity");
    expect(markdown).toContain("#### Desktop");
    expect(markdown).toContain("## Session media");
    expect(markdown).toContain("This handoff does not publish or deploy a website.");
  });
});
