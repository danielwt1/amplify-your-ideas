# Shadowverse — Release acceptance and submission

Owner: Daniel / engineering collaboration. Category: Personal Expression. Target: January 14, 2027, Bogotá. This is the release gate, not a new feature backlog. See [official submission requirements](SUBMISSION.md).

## Scope freeze

Sculpture is the only entry mode. Preserve legacy painting data without advertising the old mode. No new SQL migration, destructive retention job, new paid service, AR or redesign at this stage. Keep #117 as post-release work. Prioritize bugs in the sculpture journey, reliable reveal, publication and the public experience. The existing finish and workshop enhancements can be used if they pass acceptance; do not promise shared surface painting or physically printed results before evidence exists. Daniel confirmed that a printer is not available; physical fabrication is deferred to a later milestone and is not a submission gate. Preserve #5 for that follow-up. Show digital preflight and export in the demo instead.

## Release gates

| ID | Acceptance test and evidence | Issues | State |
| --- | --- | --- | --- |
| R1 | Clean build, all automated tests, release STL sample with deterministic arrival order, artifact decode, bounded material ratio. Record commands and commit. | #120 #5 #100 | Automated evidence below |
| R2 | On desktop and a real phone (preferably iOS + Android), open local A/B. Select, move, duplicate, delete/undo, hold and drag Add/Carve/Hands for 10 seconds; pinch/orbit without editing; check dock, portrait and landscape. | #31 #35 #66 #122 #124 | Pending device QA |
| R3 | Invite independent guests in private 2-, 3-, and 4-seat rooms. Rename, recover draft after reload and network interruption, seal each contribution. No early reveal, no missing participant, identical automatic STL, next round and history. | #18 #19 #21 #100 | Domain/SQL tests; deployed E2E pending |
| R4 | Reproduce original user case (humans + edited clay and cup), cones/cylinder and one dissimilar shape pairing. Compare each original, automatic fusion, manual correction and final STL. No invented blocks, no silently disconnected result; recognizable shape and smooth finish. | #120 #35 | Synthetic regression passes; original mobile QA pending |
| R5 | Consent explicitly to a QA work in a real room; complete all author approvals. Open public URL without session, recent list and 3D museum, rotate and compare title/credits, vote with unrelated authenticated account. Remove QA work only after evidence, confirm no access. | #118 #43 #100 | Existing public work visible; fresh release E2E pending |
| R6 | Finish/lighting controls do not change geometry, originals or STL; confirm shared public preset from another session, no unsupported claim of synchronized free-form finish. | #115 #124 | Code available; device QA pending |
| R7 | Generate and decode artwork video; measure actual duration/cadence. Optional to release if disabled cleanly on unsupported devices, not a substitute for hackathon video. | #93 | Pending browser verification |
| R8 (optional follow-up) | Keep the reproducible STL and digital preflight. When a printer is available, verify layers, walls, seams and supports in its slicer, then print and document. | #5 | Digital evidence complete; physical fabrication deferred, not a submission blocker |
| R9 | Confirm Basic/free plan, deployed commit and public anonymous access; keep app reachable for judging. Publish English article, demo under 3 minutes, repo link, correct category and evidence of official skill. | Submission | Pending owner verification/publication |

Never close a hardware or deployed-backend issue solely on unit tests. A missing museum WebGL context is not by itself a backend failure. If 3D is unavailable, gallery and exact mesh raster must remain usable, and this limitation must be recorded.

## Repeatable local evidence

```sh
npm ci
npm test
npm run build
node scripts/prepare-release-sample.mjs /tmp/shadowverse-release-sample
```

The release sample uses the actual online composition function and the actual public mesh codec; exports two originals, one STL, the public mesh and a JSON report. No AWS requests. The fixture is a cylinder/cone; it is not a reproduction of Daniel's exact phone scene. Follow [device QA](validation/sculpture-real-device.md) for release acceptance. The [physical printing protocol](validation/print-sample.md) remains available for a later milestone.

Browser scripts should use an installed Chromium binary and the local Vite server with WebGL. In this executor the Chromium launcher is present but the real binary is missing; do not claim those tests passed. The remote browser can test public listing and fallback but not establish physical-device/GPU performance.

## Evidence log (one row per run)

| Gate | Date/commit | Browser, device or environment | Test and outcome | Evidence / issue | Pass or blocked |
| --- | --- | --- | --- | --- | --- |
| R5 | 2027-01-01, deployed SHA unknown | Remote browser | Menu and existing public artwork visible; 3D room fell back to gallery; exact raster and rotate present | #43 #118 | Partial |
| R2–R8 | — | Physical devices/printer/account | Execute outstanding steps | Related issues | Pending |

Do not publish private invitation secrets, personal credentials, deployment tokens, account identifiers or other users' unpublished drafts.

## Submission package

- [Article draft](SUBMISSION-ARTICLE.md) (English; replace all placeholders and verify claims).
- [Demo storyboard](DEMO-SCRIPT.md) (English spoken track, under 3 minutes).
- [AWS skill evidence](AMPLIFY.md).
- [Costs and account evidence](COSTS.md).
- [README](../README.md), public repo and MIT license.
- Owner confirms submission receipt and keeps URLs accessible throughout judging.

### R1 — Local acceptance, 1 January

Base: `8310bef2b108aae08b28709ff72388e70f4d1419` plus this release increment. Node 24.24.0, Linux. `npm run build` passed; `npm test`: 264/264, zero failures/omissions. Includes a regression that simulates WebGL initialization failure and verifies exactly one software rasterization, rotation and cleanup of the public sculpture preview. Successful WebGL now skips the software raster altogether; recovery disposes partially initialized GPU resources. No real GPU timing is claimed.

Release sample generated using `scripts/prepare-release-sample.mjs`:

| Metric | Result |
| --- | --- |
| Method | Automatic integrated online composition |
| New material / union occupied cells | 224 / 26,376 = **0.8493%** |
| Dimensions | 89.85 × 89.85 × 65 mm |
| Mesh triangles | 54,180 |
| Digital preflight | Pass, with support/thickness/stability warnings |
| STL SHA-256 | `7ddedd0a42c94f45dab8da55f39454d7baf1cdcd5583ec027f714450c90f4032` |
| Arrival order reversed | Identical STL |
| Public mesh codec | Exact indices, Float32 positions preserved |
| Physical print | Not verified |

This integrated result has an estimated downward surface ratio of 18.67%; do not claim that it needs no supports. The earlier organic fixture in [print-sample.md](validation/print-sample.md) is another candidate with lower indicated overhang, but the new fixture reproduces the online algorithm.

### R2 — CPU diagnostic, 1 January (partial)

`node scripts/benchmark-brush-input.mjs`, Node 24.24.0, AMD EPYC 9V74. 80 measured frames per size of a synthetic contact burst; 16 events in each frame. Existing bounded buffer and direct clay field versus repeated raycasts on the last mesh:

| Fixture | Mesh faces | Repeated raycasts p95 | Bounded contacts p95 |
| --- | ---: | ---: | ---: |
| Normal clay | 28,400 | 104.598 ms | 2.534 ms |
| Large clay | 176,036 | 545.856 ms | 1.301 ms |

Shared CPU environment, concurrent processes, no GPU, no real finger or mouse and no full surface-remeshing latency. These are diagnostic timings, not device FPS claims. Keep #31 open until the real browser benchmark and continuous stroke acceptance pass.

### R4 / R5 — Recovery without WebGL and publication preview consistency

- The online reveal uses a read-only raster of the **actual** valid joint mesh if the WebGL viewer cannot initialize. Rotation, frontal and lateral views are available, with an explicit retry. Switching away or starting a new round disposes the fallback; a failed fusion never gets a fake joint image. Individual originals can still be downloaded when WebGL is unavailable. STL and the publication artifact are unchanged.
- Public artwork details and the round reveal reuse the same exact-mesh raster. The original approval artifact is not substituted by a thumbnail.
- Concurrent publication polling and manual refresh no longer let an obsolete preview failure disable consent after a newer exact preview succeeds. Stale successful previews release their resources.
- Focused regression commands: `node --test tests/artwork-preview-fallback.test.mjs tests/online-reveal-fallback.test.mjs tests/publication-preview-race.test.mjs`. Simulated unavailable WebGL and image-decoding race; mock DOM/worker/RPC, no hosted backend or hardware claimed. Build validated. The fallback controls use wrapping and a 44 px minimum target; real viewport screenshots and device QA remain pending.
- Fabrication is explicitly deferred (no printer available). The digital sample report and the post-submission physical protocol remain; the demo and article do not present an unverified print.
