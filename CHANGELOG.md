# Changelog

## v1.2.0 — Copilot Chat

### Added
- Responsive Copilot chat panel injected by `app.js`.
- Copilot Studio Direct Line connection using a Token Endpoint.
- Optional backend proxy mode for Microsoft 365 Agents SDK.
- IFC model and selected-element context transfer.
- Suggested actions, citations, connection status, request timeout, token refresh, conversation reset, and local non-secret settings.
- Keyboard support, accessible labels, mobile full-screen layout, and safe text rendering.

### Fixed
- Moved `initializationPromise` before the first `initialize()` call in `ifc.worker.js`.
- Assigns `ifcApi` only after WebIFC initialization succeeds.
- Added IFC Worker initialization/request timeouts and pending-request cleanup.
- Added `ResizeObserver` fallback.

### Security
- No secret or token is embedded in source.
- Direct Line tokens remain in memory only.
- HTTPS is required except for localhost development.
- Agent output is rendered with `textContent`; external links are restricted to HTTP(S).
