// Single source for the Content-Security-Policy. vite preview (used by the e2e suite) serves it as
// a header, index.html carries it as a <meta> fallback, and a unit test checks that
// deploy/Caddyfile.snippet is byte-identical, so what is tested is what IT deploys.
//
// 'wasm-unsafe-eval': pdf.js and qpdf-wasm compile WebAssembly; no 'unsafe-eval' is needed.
// worker-src blob:: pdf.js may start its worker from a blob URL as a fallback.
// style-src 'unsafe-inline': React sets style="" attributes (item positions); there is no inline <style>.
export const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self'; frame-ancestors 'none'";

// frame-ancestors is ignored (and logs a console error) when delivered by <meta>.
export const CSP_META = CSP.replace(/; frame-ancestors 'none'$/, '');
