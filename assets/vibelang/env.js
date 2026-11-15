/**
 * WASM environment shim for wasm-bindgen.
 *
 * Provides the required imports for WASM modules that need timing functions.
 * The `now` function is used by the `web-time` crate for Instant::now() support.
 */

/**
 * Returns the current time in milliseconds since page load.
 * This is used by the `web-time` crate for timing operations.
 * @returns {number} Current time in milliseconds
 */
export function now() {
  return performance.now();
}

// Default export for compatibility
export default { now };
