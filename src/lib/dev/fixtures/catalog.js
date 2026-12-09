// @ts-check
/**
 * Fixture-catalog logic shared by three runtimes: the in-page capture engine (Vite bundle), the
 * local ingest server (plain Node, no build step) and the check/scaffold scripts.
 *
 * ! Written in JavaScript on purpose: a TypeScript module cannot be imported by the Node scripts
 *   without a build step, and duplicating the rules would let the catalog drift. Types live in
 *   `types.ts` and are referenced through JSDoc; `checkJs` typechecks this file.
 */

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ORIGINS = new Set(["captured", "synthetic"]);
const MODES = new Set(["preset", "none"]);
const ACTION_TYPES = new Set(["scroll", "click", "wait", "search"]);

/**
 * @typedef {import("./types").SceneCatalog} SceneCatalog
 * @typedef {import("./types").Scene} Scene
 * @typedef {import("./types").SceneVariant} SceneVariant
 * @typedef {import("./types").CaptureSelection} CaptureSelection
 * @typedef {import("./types").CaptureTarget} CaptureTarget
 */

/**
 * True for a valid scene/variant id.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidId(value) {
    return typeof value === "string" && ID_RE.test(value);
}

/**
 * Fixture stem for a scene/variant pair: `scene` or `scene--variant`.
 *
 * @param {string} sceneId
 * @param {string | null} variantId
 * @returns {string}
 */
export function fixtureStem(sceneId, variantId) {
    if (!isValidId(sceneId)) throw new Error(`invalid scene id: ${JSON.stringify(sceneId)}`);
    if (variantId === null) return sceneId;
    if (!isValidId(variantId)) throw new Error(`invalid variant id: ${JSON.stringify(variantId)}`);
    return `${sceneId}--${variantId}`;
}

/**
 * Finds a scene by id.
 *
 * @param {SceneCatalog} catalog
 * @param {string} id
 * @returns {Scene | undefined}
 */
export function findScene(catalog, id) {
    return catalog.scenes.find((scene) => scene.id === id);
}

/**
 * True when the batch may recapture this scene.
 *
 * @param {Scene} scene
 * @returns {boolean}
 */
export function isCaptureable(scene) {
    return scene.capture === "preset";
}

/**
 * Parses a raw catalog document (JSON string or object) and validates it.
 *
 * @param {string | unknown} value
 * @param {string} [source] - Label used in error messages.
 * @returns {SceneCatalog}
 * @throws {Error} When the JSON is malformed or the catalog violates the contract.
 */
export function parseCatalog(value, source = "scenes.json") {
    /** @type {unknown} */
    let parsed = value;
    if (typeof value === "string") {
        try {
            parsed = JSON.parse(value);
        } catch (error) {
            throw new Error(`${source}: invalid JSON (${error instanceof Error ? error.message : String(error)})`);
        }
    }
    const errors = validateCatalog(parsed);
    if (errors.length > 0) {
        throw new Error(`${source}: invalid catalog\n- ${errors.join("\n- ")}`);
    }
    return /** @type {SceneCatalog} */ (parsed);
}

/**
 * Validates an unknown value against the catalog contract.
 *
 * @param {unknown} catalog
 * @returns {string[]} Human-readable violations; empty = valid.
 */
export function validateCatalog(catalog) {
    /** @type {string[]} */
    const errors = [];
    if (!isRecord(catalog)) {
        return ["catalog must be an object"];
    }
    if (catalog.version !== 1) errors.push(`catalog.version must be 1 (got ${JSON.stringify(catalog.version)})`);
    if (!Array.isArray(catalog.scenes) || catalog.scenes.length === 0) {
        errors.push("catalog.scenes must be a non-empty array");
        return errors;
    }

    /** @type {Set<string>} */
    const seen = new Set();
    catalog.scenes.forEach((scene, index) => {
        const at = `scenes[${index}]`;
        if (!isRecord(scene)) {
            errors.push(`${at} must be an object`);
            return;
        }
        if (!isValidId(scene.id)) {
            errors.push(`${at}.id must match ${ID_RE.source} (got ${JSON.stringify(scene.id)})`);
        } else if (seen.has(scene.id)) {
            errors.push(`${at}.id duplicates "${scene.id}"`);
        } else {
            seen.add(scene.id);
        }
        if (typeof scene.label !== "string" || scene.label.trim() === "") errors.push(`${at}.label is required`);
        if (typeof scene.origin !== "string" || !ORIGINS.has(scene.origin)) {
            errors.push(`${at}.origin must be one of ${[...ORIGINS].join(", ")}`);
        }
        if (typeof scene.capture !== "string" || !MODES.has(scene.capture)) {
            errors.push(`${at}.capture must be one of ${[...MODES].join(", ")}`);
        }
        if (scene.note !== undefined && typeof scene.note !== "string") errors.push(`${at}.note must be a string`);
        if (scene.manual !== undefined && typeof scene.manual !== "boolean")
            errors.push(`${at}.manual must be a boolean`);

        errors.push(...validateNav(scene.nav, `${at}.nav`));
        errors.push(...validateRequirements(scene.requires, `${at}.requires`));
        errors.push(...validateActions(scene.actions, `${at}.actions`));
        errors.push(...validateWait(scene.waitFor, `${at}.waitFor`));
        errors.push(...validateSettle(scene.settleMs, `${at}.settleMs`));
        errors.push(...validateTargets(scene.targets, `${at}.targets`));

        if (scene.capture === "preset" && (!Array.isArray(scene.targets) || scene.targets.length === 0)) {
            errors.push(`${at}.targets is required when capture is "preset"`);
        }

        if (scene.variants !== undefined) {
            if (!Array.isArray(scene.variants)) {
                errors.push(`${at}.variants must be an array`);
            } else {
                /** @type {Set<string>} */
                const variantIds = new Set();
                scene.variants.forEach((variant, vIndex) => {
                    const vAt = `${at}.variants[${vIndex}]`;
                    if (!isRecord(variant)) {
                        errors.push(`${vAt} must be an object`);
                        return;
                    }
                    if (!isValidId(variant.id)) {
                        errors.push(`${vAt}.id must match ${ID_RE.source} (got ${JSON.stringify(variant.id)})`);
                    } else if (variantIds.has(variant.id)) {
                        errors.push(`${vAt}.id duplicates "${variant.id}" within the scene`);
                    } else {
                        variantIds.add(variant.id);
                    }
                    if (typeof variant.label !== "string" || variant.label.trim() === "") {
                        errors.push(`${vAt}.label is required`);
                    }
                    errors.push(...validateRequirements(variant.requires, `${vAt}.requires`));
                    errors.push(...validateActions(variant.actions, `${vAt}.actions`));
                    errors.push(...validateWait(variant.waitFor, `${vAt}.waitFor`));
                    errors.push(...validateSettle(variant.settleMs, `${vAt}.settleMs`));
                    errors.push(...validateTargets(variant.targets, `${vAt}.targets`));
                });
            }
        }
    });
    return errors;
}

/**
 * Resolves CLI selection tokens to capture jobs.
 *
 * - No tokens: every `capture: "preset"` scene that is not `manual`, base variant only.
 * - Token `scene`: that scene, base variant.
 * - Token `scene:variant`: that exact state variant (must exist; variants are opt-in).
 *
 * ! `manual` scenes need state the batch cannot reach (no SPA anchor, membership content) and are
 *   therefore excluded from the implicit "all" selection; an explicit token still runs them.
 *
 * @param {SceneCatalog} catalog
 * @param {string[]} [tokens]
 * @returns {CaptureSelection[]}
 * @throws {Error} When a token is empty, unknown or not recapturable.
 */
export function resolveSelection(catalog, tokens = []) {
    if (tokens.length === 0) {
        return catalog.scenes
            .filter((scene) => isCaptureable(scene) && !scene.manual)
            .map((scene) => ({
                sceneId: scene.id,
                variantId: null,
                key: scene.id,
            }));
    }

    /** @type {CaptureSelection[]} */
    const selection = [];
    /** @type {Set<string>} */
    const seen = new Set();
    for (const raw of tokens) {
        const token = raw.trim();
        if (token === "") throw new Error("empty scene selection token");
        const [sceneId, variantId = null, ...rest] = token.split(":");
        if (rest.length > 0) throw new Error(`invalid selection token "${token}" (expected scene[:variant])`);

        const scene = findScene(catalog, sceneId);
        if (!scene) throw new Error(`unknown scene "${sceneId}"`);
        if (!isCaptureable(scene)) {
            throw new Error(`scene "${sceneId}" is manifest-only (capture: "none") and cannot be captured`);
        }
        if (variantId !== null) {
            const variantExists = (scene.variants ?? []).some((variant) => variant.id === variantId);
            if (!variantExists) throw new Error(`unknown variant "${variantId}" for scene "${sceneId}"`);
        }
        const key = fixtureStem(sceneId, variantId);
        if (seen.has(key)) continue;
        seen.add(key);
        selection.push({ sceneId, variantId, key });
    }
    return selection;
}

/**
 * Effective targets for a selection (variant override wins).
 *
 * @param {Scene} scene
 * @param {string | null} variantId
 * @returns {CaptureTarget[]}
 */
export function resolveTargets(scene, variantId) {
    const variant = variantId === null ? undefined : (scene.variants ?? []).find((v) => v.id === variantId);
    return variant?.targets ?? scene.targets ?? [];
}

/**
 * Human label for a selection (overlay/report).
 *
 * @param {Scene} scene
 * @param {string | null} variantId
 * @returns {string}
 */
export function selectionLabel(scene, variantId) {
    if (variantId === null) return scene.label;
    const variant = (scene.variants ?? []).find((v) => v.id === variantId);
    return variant?.label ?? `${scene.label} (${variantId})`;
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Field validators
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {unknown} value
 * @param {string} at
 * @returns {string[]}
 */
function validateNav(value, at) {
    if (value === undefined) return [];
    if (!isRecord(value) || typeof value.url !== "string") return [`${at}.url is required`];
    try {
        const url = new URL(value.url);
        if (url.protocol !== "https:") return [`${at}.url must use https`];
        if (url.hostname !== "www.youtube.com") return [`${at}.url must target www.youtube.com`];
    } catch {
        return [`${at}.url is not a valid URL`];
    }
    return [];
}

/**
 * @param {unknown} value
 * @param {string} at
 * @returns {string[]}
 */
function validateRequirements(value, at) {
    if (value === undefined) return [];
    if (!Array.isArray(value)) return [`${at} must be an array`];
    /** @type {string[]} */
    const errors = [];
    value.forEach((req, index) => {
        const reqAt = `${at}[${index}]`;
        if (!isRecord(req)) {
            errors.push(`${reqAt} must be an object`);
            return;
        }
        if (typeof req.selector !== "string" || req.selector.trim() === "")
            errors.push(`${reqAt}.selector is required`);
        if (typeof req.label !== "string" || req.label.trim() === "") errors.push(`${reqAt}.label is required`);
        if (req.minCount !== undefined && !isCount(req.minCount))
            errors.push(`${reqAt}.minCount must be a non-negative integer`);
        if (req.maxCount !== undefined && !isCount(req.maxCount))
            errors.push(`${reqAt}.maxCount must be a non-negative integer`);
        if (isCount(req.minCount) && isCount(req.maxCount) && req.minCount > req.maxCount) {
            errors.push(`${reqAt}.minCount must be <= maxCount`);
        }
    });
    return errors;
}

/**
 * @param {unknown} value
 * @param {string} at
 * @returns {string[]}
 */
function validateActions(value, at) {
    if (value === undefined) return [];
    if (!Array.isArray(value)) return [`${at} must be an array`];
    /** @type {string[]} */
    const errors = [];
    value.forEach((action, index) => {
        const actAt = `${at}[${index}]`;
        if (!isRecord(action) || typeof action.type !== "string" || !ACTION_TYPES.has(action.type)) {
            errors.push(`${actAt}.type must be one of ${[...ACTION_TYPES].join(", ")}`);
            return;
        }
        switch (action.type) {
            case "scroll":
                if (!isCount(action.times) || action.times < 1) errors.push(`${actAt}.times must be an integer >= 1`);
                if (action.amount !== undefined && !isCount(action.amount))
                    errors.push(`${actAt}.amount must be a non-negative integer`);
                break;
            case "click":
                if (typeof action.selector !== "string" || action.selector.trim() === "") {
                    errors.push(`${actAt}.selector is required`);
                }
                if (action.waitAfterMs !== undefined && !isCount(action.waitAfterMs)) {
                    errors.push(`${actAt}.waitAfterMs must be a non-negative integer`);
                }
                if (
                    action.ifSelectorMissing !== undefined &&
                    (typeof action.ifSelectorMissing !== "string" || action.ifSelectorMissing.trim() === "")
                ) {
                    errors.push(`${actAt}.ifSelectorMissing must be a non-empty string`);
                }
                if (
                    action.ifSelectorPresent !== undefined &&
                    (typeof action.ifSelectorPresent !== "string" || action.ifSelectorPresent.trim() === "")
                ) {
                    errors.push(`${actAt}.ifSelectorPresent must be a non-empty string`);
                }
                break;
            case "wait":
                if (!isCount(action.ms)) errors.push(`${actAt}.ms must be a non-negative integer`);
                break;
            case "search":
                if (typeof action.query !== "string" || action.query.trim() === "")
                    errors.push(`${actAt}.query is required`);
                break;
            default:
                break;
        }
    });
    return errors;
}

/**
 * @param {unknown} value
 * @param {string} at
 * @returns {string[]}
 */
function validateWait(value, at) {
    if (value === undefined) return [];
    if (!isRecord(value)) return [`${at} must be an object`];
    /** @type {string[]} */
    const errors = [];
    if (typeof value.selector !== "string" || value.selector.trim() === "") errors.push(`${at}.selector is required`);
    if (value.minCount !== undefined && (!isCount(value.minCount) || value.minCount < 1)) {
        errors.push(`${at}.minCount must be an integer >= 1`);
    }
    if (value.timeoutMs !== undefined && (!isCount(value.timeoutMs) || value.timeoutMs < 1)) {
        errors.push(`${at}.timeoutMs must be an integer >= 1`);
    }
    return errors;
}

/**
 * @param {unknown} value
 * @param {string} at
 * @returns {string[]}
 */
function validateSettle(value, at) {
    if (value === undefined) return [];
    if (!isCount(value) || value < 0) return [`${at} must be a non-negative integer`];
    return [];
}

/**
 * @param {unknown} value
 * @param {string} at
 * @returns {string[]}
 */
function validateTargets(value, at) {
    if (value === undefined) return [];
    if (!Array.isArray(value)) return [`${at} must be an array`];
    /** @type {string[]} */
    const errors = [];
    value.forEach((target, index) => {
        const targetAt = `${at}[${index}]`;
        if (!isRecord(target)) {
            errors.push(`${targetAt} must be an object`);
            return;
        }
        if (typeof target.root !== "string" || target.root.trim() === "") errors.push(`${targetAt}.root is required`);
        if (target.limit !== undefined && !isCount(target.limit))
            errors.push(`${targetAt}.limit must be a non-negative integer`);
        if (target.stylesOnly !== undefined && typeof target.stylesOnly !== "boolean")
            errors.push(`${targetAt}.stylesOnly must be a boolean`);
        errors.push(...validateStringArray(target.probes, `${targetAt}.probes`));
        errors.push(...validateStringArray(target.requiredProbes, `${targetAt}.requiredProbes`));
    });
    return errors;
}

/**
 * @param {unknown} value
 * @param {string} at
 * @returns {string[]}
 */
function validateStringArray(value, at) {
    if (value === undefined) return [];
    if (!Array.isArray(value)) return [`${at} must be an array`];
    /** @type {string[]} */
    const errors = [];
    value.forEach((entry, index) => {
        if (typeof entry !== "string" || entry.trim() === "") errors.push(`${at}[${index}] must be a non-empty string`);
    });
    return errors;
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
    return typeof value === "number" && Number.isInteger(value) && value >= 0;
}
