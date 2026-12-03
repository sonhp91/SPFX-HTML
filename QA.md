# QA — IFC Viewer v1.2.0 Copilot Chat

## Automated checks performed

- ECMAScript module syntax check for `src/app.js`.
- ECMAScript module syntax check for `src/ifc.worker.js`.
- Verified `initializationPromise` is declared before the first `initialize()` call.
- Scanned release source for embedded Direct Line/client secret patterns.
- Scanned for `TODO`, `FIXME`, `debugger`, and `console.log`.
- Verified chat integration hooks and IFC context update hooks are present.
- Verified release ZIP and SHA-256 manifest.

## Manual smoke-test checklist

1. Open the existing IFC Viewer page; confirm the 3D viewer still initializes.
2. Confirm the **Copilot** button appears at the bottom-right.
3. Open/close the chat on desktop and mobile widths.
4. Open Settings; verify Direct Line and Backend API modes.
5. Confirm invalid HTTP endpoints are rejected except localhost.
6. Paste a real Copilot Studio Token Endpoint and connect.
7. Send a basic message; confirm the reply and suggested actions render.
8. Load an IFC file; confirm the context bar shows the file and element count.
9. Select an IFC element; confirm the context bar shows the selected object.
10. Ask Copilot to explain the selected element; confirm the request contains IFC context.
11. Start a new conversation; confirm the old Direct Line conversation is discarded.
12. Reload; confirm non-secret endpoint settings persist but tokens do not.
13. Test CORS and tenant access from the deployed GitHub Pages origin.
14. Re-test IFC upload, Turbo cache, selection, properties, view controls, and cache clearing.

## Environment limitation

A complete browser smoke test with WebGL, WebIFC WASM, a real IFC file, and the user's Copilot Studio Agent could not be executed in the packaging container because it has no browser runtime, Agent endpoint, tenant authentication, or representative IFC model. These steps must be completed after deployment.
