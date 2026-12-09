// ─────────────────────────────────────────────────────────────────────────────
// MARK: capture port — single default for the fixture-capture loop
// ─────────────────────────────────────────────────────────────────────────────
// * Both scripts (fixtures-capture launches it, fixtures-serve binds it) must agree on the
//   default loopback port. Keep the literal here only.

/** Default loopback port for the fixture ingest server. */
export const DEFAULT_CAPTURE_PORT = 4175;
