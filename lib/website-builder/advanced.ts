import {
  activePage, createAdditionalPage, getSampleById, reviewProject, validateFieldValue, LEVELS, exportReadiness, validateInternalNavigation, contrastRatio, insertSample,
  type Breakpoint, type CommandResult, type ContentStatus, type Identity, type NavigationItem,
  type Page, type Project, type SessionAssetMetadata, type SharedSiteElement, type WebsiteIdentityOptions,
} from "./model";

const id = (prefix: string) => prefix + "-" + (typeof crypto !== "undefined" && "randomUUID" in crypto
  ? crypto.randomUUID() : Math.random().toString(36).slice(2, 14));
const findingId = (rule: string, pageId: string, instanceId = "", fieldId = "") =>
  [rule, pageId, instanceId, fieldId].join(":");

export type PageStarter = { id: string; name: string; description: string; purpose: string; sampleIds: string[] };
export const PAGE_STARTERS: PageStarter[] = [
  { id: "about", name: "About", description: "Introduce the people, story and values behind the business.", purpose: "Explain who the business is and why it exists.", sampleIds: ["hero-minimal", "story-split", "team-grid"] },
  { id: "contact", name: "Contact", description: "Make it easy for visitors to reach the business.", purpose: "Help visitors choose a clear contact method.", sampleIds: ["hero-minimal", "contact-details", "contact-banner"] },
  { id: "collection", name: "Collection or listing", description: "Organize products, categories or work into a browsable collection.", purpose: "Help visitors explore the available collection.", sampleIds: ["hero-editorial", "category-tiles", "product-grid-editorial"] },
  { id: "detail", name: "Product or service detail", description: "Focus attention on one offer and its key information.", purpose: "Explain one product or service and its value.", sampleIds: ["hero-editorial", "featured-product", "trust-strip"] },
  { id: "faq", name: "FAQ", description: "Answer common questions and provide a clear next step.", purpose: "Resolve visitor questions before they contact the business.", sampleIds: ["hero-minimal", "faq-list", "contact-details"] },
  { id: "service", name: "Service", description: "Explain a service, process, proof and next action.", purpose: "Help visitors understand a service and request it.", sampleIds: ["hero-editorial", "features-grid", "process-steps", "testimonial-quote", "contact-banner"] },
  { id: "campaign", name: "Campaign", description: "Create a focused landing page for one promotion or announcement.", purpose: "Guide visitors toward one campaign action.", sampleIds: ["hero-bold", "features-grid", "stats-band", "cta-minimal"] },
];

export const SESSION_MEDIA_MAX_BYTES = 8 * 1024 * 1024;
export const SESSION_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const VISUAL_DIRECTIONS = [
  { id: "editorial", name: "Editorial", description: "Expressive typography, considered whitespace and image-led storytelling." },
  { id: "minimal", name: "Minimal", description: "Quiet hierarchy, restrained detail and a focused palette." },
  { id: "botanical", name: "Botanical", description: "Natural colors, warm surfaces and organic visual rhythm." },
  { id: "contemporary", name: "Contemporary", description: "Clear geometry, confident contrast and practical structure." },
] as const;

export const FONT_PAIRINGS = [
  { id: "modern", heading: "Arial", body: "Arial" },
  { id: "classic", heading: "Georgia", body: "Arial" },
  { id: "editorial", heading: "Georgia", body: "Georgia" },
  { id: "system", heading: "system-ui", body: "system-ui" },
] as const;

export type IdentityContrastFinding = { role: string; ratio: number | null; required: number; passes: boolean };
export type PageReference = {
  id: string; kind: "content" | "navigation" | "primaryAction"; pageId: string;
  instanceId?: string; fieldId?: string; navigationItemId?: string;
};
export type PageDeletionResolution = { action: "remove" | "retarget"; targetPageId?: string };
export type QualityFinding = {
  id: string; ruleId: string; severity: "blocking" | "warning" | "info";
  pageId: string; instanceId?: string; fieldId?: string; message: string;
  correctionTarget?: { pageId: string; instanceId?: string; fieldId?: string };
};
export type ReadinessSummary = {
  readyForHandoff: boolean; blocking: number; warnings: number; informational: number; findings: QualityFinding[];
};
export type LevelProgress = {
  level: number; title: string; completedMissions: number; totalMissions: number;
  percent: number; levelComplete: boolean; status: "Not started" | "In progress" | "Complete" | "Needs review";
  missions: Project["missions"];
};
export type ProgressSummary = {
  overallPercent: number; completedMissions: number; totalMissions: number;
  nextMission: Project["missions"][number] | null; levels: LevelProgress[];
};
export function getProgressSummary(project: Project): ProgressSummary {
  const completedMissions = project.missions.filter(mission => mission.status === "Complete").length;
  const totalMissions = project.missions.length;
  const levels = LEVELS.map((title, level) => {
    const missions = project.missions.filter(mission => mission.level === level);
    const completed = missions.filter(mission => mission.status === "Complete").length;
    const hasReview = missions.some(mission => mission.status === "Needs review");
    const hasProgress = missions.some(mission => mission.status === "In progress");
    const levelComplete = project.completedLevels.includes(level);
    return {
      level, title, completedMissions: completed, totalMissions: missions.length,
      percent: missions.length ? Math.round(completed / missions.length * 100) : 0,
      levelComplete,
      status: levelComplete ? "Complete" as const : hasReview ? "Needs review" as const : hasProgress ? "In progress" as const : "Not started" as const,
      missions,
    };
  });
  return {
    overallPercent: totalMissions ? Math.round(completedMissions / totalMissions * 100) : 0,
    completedMissions, totalMissions,
    nextMission: project.missions.find(mission => mission.status !== "Complete") ?? null,
    levels,
  };
}

export function normalizePageRoute(route: string): string {
  const trimmed = route.trim().replace(/\\/g, "/");
  const leading = trimmed.startsWith("/") ? trimmed : "/" + trimmed;
  const compact = leading.replace(/\/{2,}/g, "/").replace(/\/$/, "") || "/";
  return compact.toLowerCase();
}

export function validatePageRoute(project: Project, route: string, pageId?: string): string[] {
  const normalized = normalizePageRoute(route);
  const errors: string[] = [];
  if (!/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/.test(normalized)) {
    errors.push("Use a route with lowercase letters, numbers, and hyphens.");
  }
  if (project.pages.some(page => page.id !== pageId && normalizePageRoute(page.slug) === normalized)) {
    errors.push("Another page already uses this route.");
  }
  if (pageId && project.pages.find(page => page.id === pageId)?.kind === "home" && normalized !== "/") {
    errors.push("The homepage must keep the root route.");
  }
  if (pageId && project.pages.find(page => page.id === pageId)?.kind !== "home" && normalized === "/") {
    errors.push("Only the homepage can use the root route.");
  }
  return errors;
}

export function updatePageMetadata(project: Project, pageId: string, patch: {
  name?: string; slug?: string; purpose?: string; description?: string; title?: string; metaDescription?: string;
}): CommandResult<Project> {
  const page = project.pages.find(item => item.id === pageId);
  if (!page) return { ok: false, error: "The selected page no longer exists." };
  const name = patch.name === undefined ? page.name : patch.name.trim();
  const slug = patch.slug === undefined ? page.slug : normalizePageRoute(patch.slug);
  if (!name || name.length > 80) return { ok: false, error: "Page name must contain between 1 and 80 characters." };
  const routeErrors = validatePageRoute(project, slug, pageId);
  if (routeErrors.length) return { ok: false, error: routeErrors[0] };
  const purpose = patch.purpose === undefined ? page.purpose ?? "" : patch.purpose.trim();
  const description = patch.description === undefined ? page.description ?? "" : patch.description.trim();
  const title = patch.title === undefined ? page.metadata?.title ?? name : patch.title.trim();
  const metaDescription = patch.metaDescription === undefined ? page.metadata?.description ?? description : patch.metaDescription.trim();
  if (purpose.length > 240 || description.length > 500 || title.length > 70 || metaDescription.length > 320) {
    return { ok: false, error: "Page metadata exceeds its documented length limit." };
  }
  return { ok: true, value: {
    ...project, finalReviewConfirmed: false,
    pages: project.pages.map(item => item.id === pageId ? {
      ...item, name, slug, purpose, description, metadata: { title, description: metaDescription },
    } : item),
  } };
}

export function duplicatePage(project: Project, pageId: string): CommandResult<Project> {
  const source = project.pages.find(page => page.id === pageId);
  if (!source) return { ok: false, error: "The selected page no longer exists." };
  const pageIdCopy = id("page");
  const instanceMap = new Map(source.instances.map(instance => [instance.id, id("instance")]));
  const baseSlug = normalizePageRoute(source.slug === "/" ? "/home-copy" : source.slug + "-copy");
  let slug = baseSlug, suffix = 2;
  while (project.pages.some(page => normalizePageRoute(page.slug) === slug)) slug = baseSlug + "-" + suffix++;
  const copy: Page = {
    ...source, id: pageIdCopy, kind: "standard", name: source.name + " copy", slug,
    metadata: { ...(source.metadata ?? { title: source.name, description: "" }), title: source.name + " copy" },
    sharedElementReferences: [...(source.sharedElementReferences ?? [])],
    instances: source.instances.map(instance => ({
      ...instance, id: instanceMap.get(instance.id)!, content: { ...instance.content },
      contentStatus: instance.contentStatus ? { ...instance.contentStatus } : undefined,
      configuration: { ...instance.configuration }, placeholders: Object.fromEntries(Object.entries(instance.placeholders).map(([key, value]) => [key, { ...value }])),
      imageMetadata: instance.imageMetadata ? Object.fromEntries(Object.entries(instance.imageMetadata).map(([key, value]) => [key, { ...value }])) : undefined,
    })),
    layouts: Object.fromEntries((["desktop", "tablet", "mobile"] as Breakpoint[]).map(bp => [bp, {
      ...source.layouts[bp],
      order: source.layouts[bp].order.map(value => instanceMap.get(value) ?? value),
      hidden: source.layouts[bp].hidden.map(value => instanceMap.get(value) ?? value),
      presentation: Object.fromEntries(Object.entries(source.layouts[bp].presentation ?? {}).map(([key, value]) => [instanceMap.get(key) ?? key, { ...value }])),
    }])) as Page["layouts"],
  };
  return { ok: true, value: { ...project, pages: [...project.pages, copy], activePageId: copy.id, finalReviewConfirmed: false } };
}

export function reorderPage(project: Project, pageId: string, targetIndex: number): Project {
  const from = project.pages.findIndex(page => page.id === pageId);
  if (from < 0 || !Number.isInteger(targetIndex)) return project;
  const pages = [...project.pages], [page] = pages.splice(from, 1);
  pages.splice(Math.max(0, Math.min(targetIndex, pages.length)), 0, page);
  return pages.every((item, index) => item.id === project.pages[index].id)
    ? project : { ...project, pages, finalReviewConfirmed: false };
}

export function findPageReferences(project: Project, targetPageId: string): PageReference[] {
  const refs: PageReference[] = [];
  for (const page of project.pages) for (const instance of page.instances) {
    for (const [fieldId, value] of Object.entries(instance.content)) {
      if (value === "page:" + targetPageId) refs.push({
        id: "content:" + page.id + ":" + instance.id + ":" + fieldId,
        kind: "content", pageId: page.id, instanceId: instance.id, fieldId,
      });
    }
  }
  for (const item of project.navigationItems ?? []) if (item.destinationKind === "internalPage" && item.destinationPageId === targetPageId) {
    refs.push({ id: "navigation:" + item.id, kind: "navigation", pageId: targetPageId, navigationItemId: item.id });
  }
  for (const page of project.pages) if (page.primaryVisitorAction?.destinationKind === "internalPage" &&
      page.primaryVisitorAction.destinationPageId === targetPageId) {
    refs.push({ id: "primary-action:" + page.id, kind: "primaryAction", pageId: page.id });
  }
  return refs;
}

export function deletePageWithResolution(project: Project, pageId: string, resolutions: Record<string, PageDeletionResolution>): CommandResult<Project> {
  const page = project.pages.find(item => item.id === pageId);
  if (!page) return { ok: false, error: "The selected page no longer exists." };
  if (page.kind === "home" || page.slug === "/") return { ok: false, error: "The homepage cannot be deleted." };
  const refs = findPageReferences(project, pageId);
  for (const ref of refs) {
    const resolution = resolutions[ref.id];
    if (!resolution) return { ok: false, error: "Resolve every incoming page reference before deleting this page." };
    if (resolution.action === "retarget" && (!resolution.targetPageId || resolution.targetPageId === pageId ||
        !project.pages.some(candidate => candidate.id === resolution.targetPageId))) {
      return { ok: false, error: "Choose an existing page as the new destination for every retargeted reference." };
    }
  }
  const pages = project.pages.map(item => {
    let primaryVisitorAction = item.primaryVisitorAction;
    const primaryReference = refs.find(value => value.kind === "primaryAction" && value.pageId === item.id);
    if (primaryReference && primaryVisitorAction) {
      const resolution = resolutions[primaryReference.id];
      primaryVisitorAction = resolution.action === "remove"
        ? { ...primaryVisitorAction, applicability: "notApplicable", destinationPageId: undefined, destinationValue: undefined }
        : { ...primaryVisitorAction, destinationPageId: resolution.targetPageId };
    }
    return {
      ...item, primaryVisitorAction,
      instances: item.instances.map(instance => {
        const content = { ...instance.content };
        for (const ref of refs.filter(value => value.kind === "content" && value.instanceId === instance.id && value.pageId === item.id)) {
          const resolution = resolutions[ref.id];
          content[ref.fieldId!] = resolution.action === "remove" ? "" : "page:" + resolution.targetPageId;
        }
        return { ...instance, content };
      }),
    };
  }).filter(item => item.id !== pageId);
  const navigationItems = (project.navigationItems ?? []).flatMap(item => {
    if (item.destinationKind !== "internalPage" || item.destinationPageId !== pageId) return [item];
    const resolution = resolutions["navigation:" + item.id];
    if (resolution.action === "remove") return [];
    return [{ ...item, destinationPageId: resolution.targetPageId }];
  });
  return { ok: true, value: {
    ...project, pages, navigationItems,
    activePageId: project.activePageId === pageId ? pages[0].id : project.activePageId,
    finalReviewConfirmed: false,
  } };
}

export function isValidContactDestination(value: string): boolean {
  if (value.toLowerCase().startsWith("mailto:")) {
    const address = value.slice(7);
    const at = address.indexOf("@");
    return at > 0 && address.indexOf(".", at) > at + 1 &&
      !address.includes(" ") && !address.includes(String.fromCharCode(9)) && !address.includes(String.fromCharCode(10));
  }
  if (value.toLowerCase().startsWith("tel:")) {
    const number = value.slice(4);
    return number.length >= 6 && /^[+0-9 ()-]+$/.test(number);
  }
  return false;
}

export function createNavigationItem(project: Project, input: Omit<NavigationItem, "id" | "order">): CommandResult<Project> {
  const label = input.label.trim();
  if (!label || label.length > 60) return { ok: false, error: "Navigation labels must contain between 1 and 60 characters." };
  if (input.destinationKind === "internalPage" && (!input.destinationPageId || !project.pages.some(page => page.id === input.destinationPageId))) {
    return { ok: false, error: "Choose an existing page for this navigation item." };
  }
  if (input.destinationKind === "externalUrl" && !isValidExternalUrl(input.destinationValue ?? "")) {
    return { ok: false, error: "Enter a valid HTTPS or HTTP destination." };
  }
  if (input.destinationKind === "contact" && !/^(mailto:[^\s@]+@[^\s@]+\.[^\s@]+|tel:\+?[0-9 ()-]{6,})$/i.test(input.destinationValue ?? "")) {
    return { ok: false, error: "Enter a valid email or telephone contact destination." };
  }
  const item: NavigationItem = { ...input, id: id("nav"), label, order: (project.navigationItems ?? []).length };
  return { ok: true, value: { ...project, navigationItems: [...(project.navigationItems ?? []), item], finalReviewConfirmed: false } };
}

export function updateNavigationItem(project: Project, itemId: string, patch: Partial<Omit<NavigationItem, "id">>): CommandResult<Project> {
  const current = (project.navigationItems ?? []).find(item => item.id === itemId);
  if (!current) return { ok: false, error: "The navigation item no longer exists." };
  const next = { ...current, ...patch, label: patch.label === undefined ? current.label : patch.label.trim() };
  if (!next.label || next.label.length > 60) return { ok: false, error: "Navigation labels must contain between 1 and 60 characters." };
  if (next.destinationKind === "internalPage" && next.destinationPageId && !project.pages.some(page => page.id === next.destinationPageId)) {
    return { ok: false, error: "Choose an existing page for this navigation item." };
  }
  return { ok: true, value: { ...project, navigationItems: (project.navigationItems ?? []).map(item => item.id === itemId ? next : item), finalReviewConfirmed: false } };
}

export function removeNavigationItem(project: Project, itemId: string): Project {
  return { ...project, navigationItems: (project.navigationItems ?? []).filter(item => item.id !== itemId), finalReviewConfirmed: false };
}

export function isValidExternalUrl(value: string): boolean {
  try { const parsed = new URL(value); return (parsed.protocol === "https:" || parsed.protocol === "http:") && Boolean(parsed.hostname); }
  catch { return false; }
}

export function validateNavigation(project: Project): { itemId: string; message: string }[] {
  return (project.navigationItems ?? []).flatMap(item => {
    if (!item.label.trim()) return [{ itemId: item.id, message: "A navigation item needs a label." }];
    if (item.destinationKind === "internalPage" && !project.pages.some(page => page.id === item.destinationPageId)) {
      return [{ itemId: item.id, message: "This navigation item points to a page that no longer exists." }];
    }
    if (item.destinationKind === "externalUrl" && !isValidExternalUrl(item.destinationValue ?? "")) {
      return [{ itemId: item.id, message: "This navigation item has an invalid external URL." }];
    }
    if (item.destinationKind === "contact" && !isValidContactDestination(item.destinationValue ?? "")) {
      return [{ itemId: item.id, message: "This contact navigation item needs a valid email or telephone destination." }];
    }
    if (!item.visibleOn.length) return [{ itemId: item.id, message: "Choose at least one device size for this navigation item." }];
    return [];
  });
}

export function setContentStatus(page: Page, instanceId: string, fieldId: string, status: ContentStatus): CommandResult<Page> {
  const instance = page.instances.find(item => item.id === instanceId);
  if (!instance) return { ok: false, error: "The selected section no longer exists." };
  const sample = getSampleById(instance.sampleId);
  const field = sample?.fields.find(item => item.id === fieldId);
  if (!field) return { ok: false, error: "This content field is not supported by the selected design." };
  const value = instance.content[fieldId] ?? "";
  if (status === "final") {
    const error = validateFieldValue(field, value);
    if (error) return { ok: false, error };
  }
  if (status === "placeholder" && !value.trim() && !(instance.placeholderPurposes?.[fieldId]?.trim()) && !(instance.placeholders[fieldId]?.purpose?.trim())) {
    return { ok: false, error: "Add a purpose before marking an empty field as a placeholder." };
  }
  return { ok: true, value: {
    ...page, instances: page.instances.map(item => item.id === instanceId
      ? { ...item, contentStatus: { ...(item.contentStatus ?? {}), [fieldId]: status } } : item),
  } };
}

export function setContentPlaceholderPurpose(page: Page, instanceId: string, fieldId: string, purpose: string): CommandResult<Page> {
  const instance = page.instances.find(item => item.id === instanceId);
  const sample = instance ? getSampleById(instance.sampleId) : undefined;
  if (!instance || !sample?.fields.some(field => field.id === fieldId)) return { ok: false, error: "This content field is not available." };
  if (!purpose.trim() || purpose.trim().length > 160) return { ok: false, error: "Placeholder purpose must contain between 1 and 160 characters." };
  return { ok: true, value: { ...page, instances: page.instances.map(item => item.id === instanceId
    ? { ...item, placeholderPurposes: { ...(item.placeholderPurposes ?? {}), [fieldId]: purpose.trim() } } : item) } };
}

export function updateImageSlotMetadata(page: Page, instanceId: string, slotId: string, patch: {
  altText?: string; meaning?: "informative" | "decorative" | "notYetClassified";
}): CommandResult<Page> {
  const instance = page.instances.find(item => item.id === instanceId);
  const sample = instance ? getSampleById(instance.sampleId) : undefined;
  if (!instance || !sample?.fields.some(field => field.id === slotId && field.kind === "image")) {
    return { ok: false, error: "This image slot is not supported by the selected design." };
  }
  const current = instance.imageMetadata?.[slotId] ?? { altText: "", meaning: "notYetClassified" as const };
  const next = { ...current, ...patch, altText: patch.altText === undefined ? current.altText : patch.altText.trim() };
  if (next.altText.length > 250) return { ok: false, error: "Alternative text must be 250 characters or fewer." };
  if (next.meaning === "decorative" && next.altText) return { ok: false, error: "Decorative images must use empty alternative text." };
  return { ok: true, value: { ...page, instances: page.instances.map(item => item.id === instanceId
    ? { ...item, imageMetadata: { ...(item.imageMetadata ?? {}), [slotId]: next } } : item) } };
}

export function registerSessionAsset(project: Project, asset: SessionAssetMetadata): CommandResult<Project> {
  if (!(SESSION_MEDIA_TYPES as readonly string[]).includes(asset.mimeType)) return { ok: false, error: "Choose a JPEG, PNG, or WebP image." };
  if (asset.size <= 0 || asset.size > SESSION_MEDIA_MAX_BYTES) return { ok: false, error: "Images must be between 1 byte and 8 MB." };
  if (!Number.isInteger(asset.width) || !Number.isInteger(asset.height) || asset.width < 1 || asset.height < 1 || asset.width > 8000 || asset.height > 8000) {
    return { ok: false, error: "Image dimensions must be between 1 and 8000 pixels." };
  }
  if ((project.assets ?? []).some(item => item.id === asset.id)) return { ok: false, error: "This session asset identifier is already registered." };
  return { ok: true, value: { ...project, assets: [...(project.assets ?? []), { ...asset, fileName: asset.fileName.replaceAll("/", "_").replaceAll(String.fromCharCode(92), "_").replaceAll(String.fromCharCode(0), "_") }] } };
}

export function attachSessionAsset(page: Page, instanceId: string, slotId: string, assetId: string, project: Project): CommandResult<Page> {
  const instance = page.instances.find(item => item.id === instanceId);
  const sample = instance ? getSampleById(instance.sampleId) : undefined;
  if (!instance || !sample?.fields.some(field => field.id === slotId && field.kind === "image")) return { ok: false, error: "This image slot is not available." };
  if (!(project.assets ?? []).some(asset => asset.id === assetId)) return { ok: false, error: "The selected image is not available in this session." };
  return { ok: true, value: { ...page, instances: page.instances.map(item => item.id === instanceId
    ? { ...item, placeholders: { ...item.placeholders, [slotId]: { ...(item.placeholders[slotId] ?? { purpose: "Image" }), assetId } } } : item) } };
}

export function detachSessionAsset(page: Page, instanceId: string, slotId: string): CommandResult<Page> {
  const instance = page.instances.find(item => item.id === instanceId);
  const sample = instance ? getSampleById(instance.sampleId) : undefined;
  if (!instance || !sample?.fields.some(field => field.id === slotId && field.kind === "image")) {
    return { ok: false, error: "This image slot is not available." };
  }
  const placeholders = { ...instance.placeholders };
  const current = placeholders[slotId];
  if (current) placeholders[slotId] = { purpose: current.purpose };
  return { ok: true, value: { ...page, instances: page.instances.map(item => item.id === instanceId ? { ...item, placeholders } : item) } };
}

export function removeSessionAsset(project: Project, assetId: string): CommandResult<Project> {
  const used = project.pages.some(page => page.instances.some(instance => Object.values(instance.placeholders).some(slot => slot.assetId === assetId)));
  if (used) return { ok: false, error: "Detach this image from every page before removing it from the session." };
  return { ok: true, value: { ...project, assets: (project.assets ?? []).filter(asset => asset.id !== assetId) } };
}

export function evaluateIdentity(identity: Pick<Identity, "text" | "background" | "surface" | "mutedText" | "primary" | "accent" | "secondary" | "border">): IdentityContrastFinding[] {
  const roles: Array<{ role: string; foreground: string; background: string; required: number }> = [
    { role: "Body text on background", foreground: identity.text, background: identity.background, required: 4.5 },
    { role: "Body text on surface", foreground: identity.text, background: identity.surface, required: 4.5 },
    { role: "Muted text on background", foreground: identity.mutedText ?? identity.text, background: identity.background, required: 4.5 },
    { role: "Muted text on surface", foreground: identity.mutedText ?? identity.text, background: identity.surface, required: 4.5 },
    { role: "Primary button label on primary surface", foreground: "#ffffff", background: identity.primary, required: 4.5 },
    { role: "Body text on accent surface", foreground: identity.text, background: identity.accent, required: 4.5 },
    { role: "Secondary interface element on surface", foreground: identity.secondary ?? identity.primary, background: identity.surface, required: 3 },
    { role: "Border on surface", foreground: identity.border ?? identity.surface, background: identity.surface, required: 3 },
  ];
  return roles.map(item => {
    const ratio = contrastRatio(item.foreground, item.background);
    return { role: item.role, ratio, required: item.required, passes: ratio !== null && ratio >= item.required };
  });
}

export function createIdentityDraft(identity: Identity): WebsiteIdentityOptions {
  return {
    direction: identity.direction ?? "editorial",
    palette: identity.palette, primary: identity.primary, background: identity.background,
    surface: identity.surface, text: identity.text, accent: identity.accent,
    headingFont: identity.headingFont ?? identity.font,
    bodyFont: identity.bodyFont ?? identity.font,
    typeScale: identity.typeScale ?? "balanced",
    imageDirection: identity.imageDirection ?? "natural",
    buttonStyle: identity.buttonStyle ?? "solid",
    spacing: identity.spacing ?? "comfortable",
    secondary: identity.secondary ?? identity.accent,
    mutedText: identity.mutedText ?? "#59665c",
    border: identity.border ?? "#e5e2dc",
  };
}

export function validateIdentityDraft(draft: WebsiteIdentityOptions): string[] {
  const errors: string[] = [];
  if (!VISUAL_DIRECTIONS.some(item => item.id === draft.direction)) errors.push("Choose a published visual direction.");
  if (!FONT_PAIRINGS.some(pair => pair.heading === draft.headingFont && pair.body === draft.bodyFont)) errors.push("Choose a supported heading and body font pairing.");
  if (!["compact", "balanced", "expressive"].includes(draft.typeScale)) errors.push("Choose a supported typography scale.");
  if (!["natural", "editorial", "product", "illustrative"].includes(draft.imageDirection)) errors.push("Choose a supported image direction.");
  if (!["solid", "outline", "text"].includes(draft.buttonStyle)) errors.push("Choose a supported button style.");
  if (!["compact", "comfortable", "spacious"].includes(draft.spacing)) errors.push("Choose a supported spacing preset.");
  if (!draft.palette.trim()) errors.push("Choose a published color palette.");
  for (const [label, value] of [["primary", draft.primary], ["background", draft.background], ["surface", draft.surface],
    ["text", draft.text], ["accent", draft.accent], ["secondary", draft.secondary], ["muted text", draft.mutedText], ["border", draft.border]] as const) {
    if (!/^#[0-9a-f]{6}$/i.test(value)) errors.push("The " + label + " color must be a six-digit hex value.");
  }
  return errors;
}

export function applyIdentityDraft(project: Project, draft: WebsiteIdentityOptions): CommandResult<Project> {
  const errors = validateIdentityDraft(draft);
  if (errors.length) return { ok: false, error: errors[0] };
  const direction = VISUAL_DIRECTIONS.find(item => item.id === draft.direction)!;
  return { ok: true, value: {
    ...project, identity: {
      ...project.identity, palette: draft.palette, primary: draft.primary, background: draft.background,
      surface: draft.surface, text: draft.text, accent: draft.accent,
      direction: direction.id, headingFont: draft.headingFont, bodyFont: draft.bodyFont,
      font: draft.bodyFont, typeScale: draft.typeScale, imageDirection: draft.imageDirection,
      buttonStyle: draft.buttonStyle, spacing: draft.spacing, secondary: draft.secondary,
      mutedText: draft.mutedText, border: draft.border,
    },
    identityDraft: undefined, finalReviewConfirmed: false,
  } };
}

export function evaluateProjectQuality(project: Project): QualityFinding[] {
  const findings: QualityFinding[] = [];
  for (const finding of reviewProject(project)) findings.push({
    id: findingId("content.required-or-invalid", finding.pageId, finding.instanceId, finding.fieldId), ruleId: "content.required-or-invalid", severity: finding.severity === "error" ? "blocking" : "warning",
    pageId: finding.pageId, instanceId: finding.instanceId, fieldId: finding.fieldId,
    message: finding.message, correctionTarget: { pageId: finding.pageId, instanceId: finding.instanceId, fieldId: finding.fieldId },
  });
  const routeMap = new Map<string, Page>();
  for (const page of project.pages) {
    const route = normalizePageRoute(page.slug);
    const previous = routeMap.get(route);
    if (previous) findings.push({
      id: findingId("page.route.duplicate", page.id), ruleId: "page.route.duplicate", severity: "blocking", pageId: page.id,
      message: "This route is already used by " + previous.name + ".", correctionTarget: { pageId: page.id },
    });
    else routeMap.set(route, page);
    const action = page.primaryVisitorAction;
    if (action?.destinationKind === "internalPage" && action.destinationPageId && !project.pages.some(candidate => candidate.id === action.destinationPageId)) {
      findings.push({ id: findingId("homepage.primary-action.destination", page.id), ruleId: "homepage.primary-action.destination",
        severity: "blocking", pageId: page.id, message: "The primary visitor action points to a page that no longer exists.",
        correctionTarget: { pageId: page.id } });
    }
    if (action?.applicability === "required") {
      const destinationValid = action.destinationKind === "internalPage"
        ? Boolean(action.destinationPageId && project.pages.some(candidate => candidate.id === action.destinationPageId))
        : action.destinationKind === "externalUrl" ? isValidExternalUrl(action.destinationValue ?? "")
        : action.destinationKind === "contact" ? isValidContactDestination(action.destinationValue ?? "")
        : Boolean(action.destinationValue?.trim());
      if (!action.label.trim() || !destinationValid) findings.push({
        id: findingId("homepage.primary-action.incomplete", page.id), ruleId: "homepage.primary-action.incomplete",
        severity: "blocking", pageId: page.id, message: "Complete the required primary visitor action label and destination.",
        correctionTarget: { pageId: page.id },
      });
    }
    if (!page.name.trim() || !page.metadata?.title.trim()) findings.push({
      id: findingId("page.metadata.missing", page.id), ruleId: "page.metadata.missing", severity: "warning", pageId: page.id,
      message: "Add a meaningful page name and title.", correctionTarget: { pageId: page.id },
    });
    for (const instance of page.instances) {
      const sample = getSampleById(instance.sampleId);
      if (!sample) continue;
      for (const field of sample.fields) {
        const status = instance.contentStatus?.[field.id] ?? ((instance.content[field.id] ?? "").trim() ? "draft" : "missing");
        if (status === "missing" && field.required) findings.push({
          id: findingId("content.required.missing", page.id, instance.id, field.id), ruleId: "content.required.missing", severity: "blocking", pageId: page.id,
          instanceId: instance.id, fieldId: field.id, message: field.label + " is required.",
          correctionTarget: { pageId: page.id, instanceId: instance.id, fieldId: field.id },
        });
        if (status === "placeholder") findings.push({
          id: findingId("content.placeholder", page.id, instance.id, field.id), ruleId: "content.placeholder", severity: "warning", pageId: page.id,
          instanceId: instance.id, fieldId: field.id, message: field.label + " is still a placeholder.",
          correctionTarget: { pageId: page.id, instanceId: instance.id, fieldId: field.id },
        });
        if (field.kind === "image") {
          const slot = instance.placeholders[field.id];
          const asset = slot?.assetId ? project.assets?.find(item => item.id === slot.assetId) : undefined;
          if (slot?.assetId && !asset) findings.push({
            id: findingId("media.asset.unavailable", page.id, instance.id, field.id), ruleId: "media.asset.unavailable", severity: "blocking", pageId: page.id,
            instanceId: instance.id, fieldId: field.id, message: "The selected image is no longer available in this session.",
            correctionTarget: { pageId: page.id, instanceId: instance.id, fieldId: field.id },
          });
          if (asset) {
            const metadata = instance.imageMetadata?.[field.id] ?? { altText: "", meaning: "notYetClassified" as const };
            if (metadata.meaning === "informative" && !metadata.altText.trim()) findings.push({
              id: findingId("media.alt.missing", page.id, instance.id, field.id), ruleId: "media.alt.missing", severity: "blocking", pageId: page.id,
              instanceId: instance.id, fieldId: field.id, message: "Add alternative text for this informative image.",
              correctionTarget: { pageId: page.id, instanceId: instance.id, fieldId: field.id },
            });
            if (metadata.meaning === "notYetClassified") findings.push({
              id: findingId("media.meaning.unclassified", page.id, instance.id, field.id), ruleId: "media.meaning.unclassified", severity: "warning", pageId: page.id,
              instanceId: instance.id, fieldId: field.id, message: "Choose whether this image is informative or decorative.",
              correctionTarget: { pageId: page.id, instanceId: instance.id, fieldId: field.id },
            });
          }
        }
      }
    }
  }
  for (const issue of validateNavigation(project)) findings.push({
    id: findingId("navigation.invalid", project.activePageId, issue.itemId), ruleId: "navigation.invalid", severity: "blocking",
    pageId: project.activePageId, message: issue.message,
  });
  for (const issue of validateInternalNavigation(project)) findings.push({
    id: findingId("navigation.internal.invalid", issue.pageId, issue.instanceId, issue.fieldId),
    ruleId: "navigation.internal.invalid", severity: "blocking", pageId: issue.pageId,
    instanceId: issue.instanceId, fieldId: issue.fieldId, message: issue.message,
    correctionTarget: { pageId: issue.pageId, instanceId: issue.instanceId, fieldId: issue.fieldId },
  });
  for (const issue of evaluateIdentity(project.identity).filter(item => !item.passes)) findings.push({
    id: findingId("identity.contrast", project.pages[0]?.id ?? "", issue.role), ruleId: "identity.contrast", severity: "warning", pageId: project.pages[0]?.id ?? "",
    message: issue.role + " contrast is " + (issue.ratio?.toFixed(2) ?? "unavailable") + ":1; target " + issue.required + ":1.",
  });
  return findings;
}

export function getReadinessSummary(project: Project): ReadinessSummary {
  const findings = evaluateProjectQuality(project);
  const blocking = findings.filter(item => item.severity === "blocking").length;
  const warnings = findings.filter(item => item.severity === "warning").length;
  return {
    readyForHandoff: blocking === 0, blocking, warnings,
    informational: findings.filter(item => item.severity === "info").length, findings,
  };
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, entry]) => [key, stableValue(entry)]));
  }
  return value;
}

export function stableSerialize(value: unknown): string {
  return JSON.stringify(stableValue(value), null, 2);
}

export function renderMarkdownHandoff(project: Project): string {
  const lines = [
    "# " + project.name, "",
    "> Session-only website design blueprint. This is a design handoff, not a published website.", "",
    "## Website definition", "- Business type: " + project.businessType, "- Purpose: " + project.purpose,
    "- Audience: " + (project.audience || "Not specified"), "",
    "## Visual identity", "- Direction: " + (project.identity.direction ?? project.identity.palette),
    "- Palette: " + project.identity.palette, "- Primary: " + project.identity.primary,
    "- Background: " + project.identity.background, "- Surface: " + project.identity.surface,
    "- Text: " + project.identity.text, "- Accent: " + project.identity.accent,
    "- Heading font: " + (project.identity.headingFont ?? project.identity.font),
    "- Body font: " + (project.identity.bodyFont ?? project.identity.font),
    "- Type scale: " + (project.identity.typeScale ?? "balanced"),
    "- Image direction: " + (project.identity.imageDirection ?? "natural"),
    "- Button style: " + (project.identity.buttonStyle ?? "solid"),
    "- Spacing: " + (project.identity.spacing ?? "comfortable"), "",
    "## Pages",
  ];
  for (const page of project.pages) {
    lines.push("", "### " + page.name + " (" + page.slug + ")");
    if (page.purpose) lines.push("- Purpose: " + page.purpose);
    if (page.metadata?.title) lines.push("- Page title: " + page.metadata.title);
    if (page.metadata?.description) lines.push("- Description: " + page.metadata.description);
    if (page.primaryVisitorAction) lines.push("- Primary visitor action: " + (page.primaryVisitorAction.label || "[not labelled]")
      + " · " + page.primaryVisitorAction.intent + " · " + page.primaryVisitorAction.applicability
      + " · " + (page.primaryVisitorAction.destinationKind === "internalPage"
        ? project.pages.find(candidate => candidate.id === page.primaryVisitorAction?.destinationPageId)?.slug ?? "[unresolved page]"
        : page.primaryVisitorAction.destinationValue ?? page.primaryVisitorAction.destinationKind));
    if (page.primaryVisitorAction) lines.push("- Primary visitor action: " + (page.primaryVisitorAction.label || "[not labelled]")
      + " · " + page.primaryVisitorAction.intent + " · " + page.primaryVisitorAction.applicability
      + " · " + (page.primaryVisitorAction.destinationKind === "internalPage"
        ? project.pages.find(candidate => candidate.id === page.primaryVisitorAction?.destinationPageId)?.slug ?? "[unresolved page]"
        : page.primaryVisitorAction.destinationValue ?? page.primaryVisitorAction.destinationKind));
    for (const breakpoint of ["desktop", "tablet", "mobile"] as const) {
      lines.push("", "#### " + breakpoint[0].toUpperCase() + breakpoint.slice(1));
      for (const instanceId of page.layouts[breakpoint].order) {
        const instance = page.instances.find(item => item.id === instanceId);
        if (!instance) { lines.push("- [Missing component reference: " + instanceId + "]"); continue; }
        const sample = getSampleById(instance.sampleId);
        lines.push("- **" + (sample?.name ?? instance.sampleId) + "** (" + instance.sampleId + "@" + instance.sampleVersion + ")");
        for (const [fieldId, value] of Object.entries(instance.content)) {
          lines.push("  - " + fieldId + ": " + (value || "[empty]") + " — " + (instance.contentStatus?.[fieldId] ?? "draft"));
        }
        if (page.layouts[breakpoint].hidden.includes(instanceId)) lines.push("  - Visibility: hidden");
      }
    }
  }
  lines.push("", "## Shared website elements");
  for (const element of project.sharedElements ?? []) {
    const definition = getSampleById(element.sampleId);
    lines.push("- **" + element.role + "**: " + (definition?.name ?? element.sampleId) + " (" + element.sampleId + "@" + element.sampleVersion + ")");
    for (const [fieldId, value] of Object.entries(element.content)) lines.push("  - " + fieldId + ": " + (value || "[empty]"));
  }
  lines.push("", "## Shared website elements");
  for (const element of project.sharedElements ?? []) {
    const definition = getSampleById(element.sampleId);
    lines.push("- **" + element.role + "**: " + (definition?.name ?? element.sampleId) + " (" + element.sampleId + "@" + element.sampleVersion + ")");
    for (const [fieldId, value] of Object.entries(element.content)) lines.push("  - " + fieldId + ": " + (value || "[empty]"));
  }
  lines.push("", "## Navigation");
  for (const item of [...(project.navigationItems ?? [])].sort((a, b) => a.order - b.order)) {
    lines.push("- " + item.label + " → " + (item.destinationKind === "internalPage"
      ? project.pages.find(page => page.id === item.destinationPageId)?.slug ?? "[unresolved page]"
      : item.destinationValue ?? item.destinationKind));
  }
  lines.push("", "## Session media", ...(project.assets ?? []).map(asset =>
    "- " + asset.fileName + " (" + asset.mimeType + ", " + asset.width + "×" + asset.height + ", " + asset.size + " bytes)"));
  const readiness = getReadinessSummary(project);
  const status = readiness.readyForHandoff && exportReadiness(project).status === "Complete" ? "Complete" : "Incomplete";
  lines.push("", "## Handoff status", "- Status: **" + status + "**",
    "- Completed missions: " + getProgressSummary(project).completedMissions + "/" + getProgressSummary(project).totalMissions,
    "- Final review confirmed: " + (project.finalReviewConfirmed ? "Yes" : "No"),
    "", "## Quality findings");
  if (!readiness.findings.length) lines.push("- No current findings.");
  for (const finding of readiness.findings) lines.push("- [" + finding.severity.toUpperCase() + "] " + finding.message);
  lines.push("", "## Limitations", "- Project data and selected media exist only in the current browser session.",
    "- Binary media is not embedded in standalone JSON or Markdown; use the ZIP package to include selected available files.",
    "- This handoff does not publish or deploy a website.");
  return lines.join("\n");
}

export function buildBlueprintPayload(
  project: Project, assetPackagePaths: Record<string, string> = {}, missingAssetIds: string[] = [],
): Record<string, unknown> {
  const readiness = getReadinessSummary(project);
  const exportStatus = readiness.readyForHandoff && exportReadiness(project).status === "Complete" ? "Complete" : "Incomplete";
  const assets = (project.assets ?? []).map(asset => {
    const packagedPath = assetPackagePaths[asset.id];
    const referencedBy = project.pages.flatMap(page => page.instances.flatMap(instance =>
      Object.entries(instance.placeholders).filter(([, placeholder]) => placeholder.assetId === asset.id)
        .map(([slotId]) => ({ pageId: page.id, instanceId: instance.id, slotId }))));
    return {
      assetId: asset.id, originalFileName: asset.fileName, mediaType: asset.mimeType, byteSize: asset.size,
      dimensions: { width: asset.width, height: asset.height }, referencedBy,
      availability: packagedPath ? "available" : missingAssetIds.includes(asset.id) ? "missing" : "notIncluded",
      ...(packagedPath ? { packagedPath } : {}),
    };
  });
  const progressionSummary = getProgressSummary(project);
  const qualityFindings = readiness.findings;
  return {
    schemaId: "https://gaget.dev/schemas/website-design-blueprint",
    schemaVersion: "1.0.0",
    exportStatus,
    status: exportStatus,
    project: { ...project, identityDraft: undefined },
    websiteIdentity: project.identity,
    sharedElements: project.sharedElements ?? [],
    pages: project.pages.map((page, pageOrder) => ({ ...page, pageOrder })),
    navigation: [...(project.navigationItems ?? [])].sort((left, right) => left.order - right.order),
    progressionSummary,
    contentAndMediaManifest: assets,
    qualityFindings,
    limitations: [
      "Project data and media exist only in the current browser session.",
      "Standalone JSON and Markdown do not embed binary media.",
      "This package is a design handoff, not a published or deployed website.",
    ],
    exportOptions: { packagedAssetCount: Object.keys(assetPackagePaths).length },
    assets,
    quality: { blocking: readiness.blocking, warnings: readiness.warnings, findings: qualityFindings },
  };
}

export function getActivePage(project: Project): Page {
  return activePage(project);
}

export function createPage(project: Project, name: string, slug: string, purpose = ""): CommandResult<Project> {
  const normalized = normalizePageRoute(slug);
  if (validatePageRoute(project, normalized).length) return { ok: false, error: validatePageRoute(project, normalized)[0] };
  const created = createAdditionalPage(project, name, normalized);
  if (created === project) return { ok: false, error: "Enter a page name and a unique route." };
  const page = created.pages[created.pages.length - 1];
  const updated = { ...page, purpose: purpose.trim(), metadata: { title: name.trim(), description: "" },
    sharedElementReferences: (project.sharedElements ?? []).map(element => element.id) };
  return { ok: true, value: { ...created, pages: created.pages.map(item => item.id === page.id ? updated : item) } };
}

export function createPageFromStarter(project: Project, name: string, slug: string, starterId: string): CommandResult<Project> {
  const starter = PAGE_STARTERS.find(item => item.id === starterId);
  if (!starter) return { ok: false, error: "Choose a published page starter." };
  const created = createPage(project, name, slug, starter.purpose);
  if (!created.ok) return created;
  let next = created.value;
  let page = activePage(next);
  for (const sampleId of starter.sampleIds) {
    const definition = getSampleById(sampleId);
    if (!definition) return { ok: false, error: "The selected page starter references an unavailable catalogue design." };
    page = insertSample(page, definition);
  }
  next = { ...next, pages: next.pages.map(item => item.id === page.id ? page : item) };
  return { ok: true, value: next };
}

export function updatePrimaryVisitorAction(project: Project, pageId: string, patch: Partial<NonNullable<Page["primaryVisitorAction"]>>): CommandResult<Project> {
  const page = project.pages.find(item => item.id === pageId);
  if (!page) return { ok: false, error: "The selected page no longer exists." };
  const current = page.primaryVisitorAction ?? {
    label: "", intent: "other" as const, applicability: "optional" as const, destinationKind: "externalUrl" as const,
  };
  const next = { ...current, ...patch, label: patch.label === undefined ? current.label : patch.label.trim() };
  if (next.label.length > 60) return { ok: false, error: "Primary action labels must be 60 characters or fewer." };
  if (next.destinationKind === "internalPage" && next.destinationPageId && !project.pages.some(item => item.id === next.destinationPageId)) {
    return { ok: false, error: "Choose an existing page as the action destination." };
  }
  return { ok: true, value: {
    ...project, finalReviewConfirmed: false,
    pages: project.pages.map(item => item.id === pageId ? { ...item, primaryVisitorAction: next } : item),
  } };
}

export function updateSharedSiteElementContent(project: Project, elementId: string, fieldId: string, value: string): CommandResult<Project> {
  const element = (project.sharedElements ?? []).find(item => item.id === elementId);
  const sample = element ? getSampleById(element.sampleId) : undefined;
  const field = sample?.fields.find(item => item.id === fieldId);
  if (!element || !field) return { ok: false, error: "This shared element field is unavailable." };
  const error = validateFieldValue({ ...field, required: false }, value);
  if (error) return { ok: false, error };
  return { ok: true, value: {
    ...project, finalReviewConfirmed: false,
    sharedElements: (project.sharedElements ?? []).map(item => item.id === elementId
      ? { ...item, content: { ...item.content, [fieldId]: value } } : item),
  } };
}

export function updateSharedSiteElementConfiguration(project: Project, elementId: string, optionId: string, value: string): CommandResult<Project> {
  const element = (project.sharedElements ?? []).find(item => item.id === elementId);
  const sample = element ? getSampleById(element.sampleId) : undefined;
  const option = sample?.configuration?.find(item => item.id === optionId);
  if (!element || !option || !option.options.includes(value)) return { ok: false, error: "Choose a supported shared-element setting." };
  return { ok: true, value: {
    ...project, finalReviewConfirmed: false,
    sharedElements: (project.sharedElements ?? []).map(item => item.id === elementId
      ? { ...item, configuration: { ...item.configuration, [optionId]: value } } : item),
  } };
}

export function removeSharedSiteElement(project: Project, elementId: string): Project {
  return {
    ...project, finalReviewConfirmed: false,
    sharedElements: (project.sharedElements ?? []).filter(item => item.id !== elementId),
    pages: project.pages.map(page => ({ ...page, sharedElementReferences: (page.sharedElementReferences ?? []).filter(id => id !== elementId) })),
  };
}

export function addSharedSiteElement(project: Project, element: Omit<SharedSiteElement, "id">): CommandResult<Project> {
  const definition = getSampleById(element.sampleId);
  if (!definition) return { ok: false, error: "Choose a published catalogue sample." };
  if ((element.role === "header" && definition.type !== "header") || (element.role === "footer" && definition.type !== "footer")) {
    return { ok: false, error: "Choose a catalogue design that matches the shared element role." };
  }
  if ((project.sharedElements ?? []).some(item => item.role === element.role)) return { ok: false, error: "A shared element already exists for this role." };
  const created: SharedSiteElement = {
    ...element, id: id("shared-element"), content: { ...element.content }, configuration: { ...element.configuration },
    placeholders: element.placeholders ? { ...element.placeholders } : {},
    imageMetadata: element.imageMetadata ? { ...element.imageMetadata } : {},
  };
  return { ok: true, value: {
    ...project, finalReviewConfirmed: false, sharedElements: [...(project.sharedElements ?? []), created],
    pages: project.pages.map(page => ({ ...page, sharedElementReferences: [...new Set([...(page.sharedElementReferences ?? []), created.id])] })),
  } };
}
