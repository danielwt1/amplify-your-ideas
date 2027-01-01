# Shadowverse: different hands, one sculpture

**Draft for AWS Builder Center — Personal Expression. Do not publish until the release checklist and placeholders are verified.**

## Why create art together?

When friends create digital art remotely, the experience can feel more like sharing files than making something together. Many collaborative editors show everybody's changes immediately, and traditional 3D modeling tools can be intimidating for people who simply want to experiment. I wanted to build something that makes the creative tension between two people's different ideas part of the experience itself.

Shadowverse is a browser-based cooperative sculpture game for two to four artists. Everyone receives a personal studio and starts with their own interpretation. One person can build a geometric composition while another models clay with local tools. Their work remains private until all participating artists confirm they are finished. The reveal is the moment when their individual works meet. Rather than ask a model to generate a sculpture, the application gives the artists control of the creative process and uses geometry to form a collaborative result.

The target audience is friends, creative hobbyists and beginners who want a shared activity without installing a professional modeling application. The local A/B workshop gives someone a way to explore alone before inviting another artist.

## How the application works

The frontend is built in TypeScript and Vite. Three.js handles the interactive scene, camera and visual manipulation. The sculpture representation is separate from the renderer: simple primitives can retain analytical descriptions, while editable clay uses sampled volumetric fields. Tools support local deformation, adding and removing material, selection and grouping, and composition. Expensive geometry work is offloaded from the primary interaction thread where appropriate.

The cooperative flow uses AWS Amplify Gen 3. Amplify hosts the frontend and the managed backend provides authentication, PostgreSQL and the data API used for room and publication operations. Private drafts and sealed contributions have different lifecycles. The server controls who belongs to a room and when a round can be revealed. Participants can compare their original works with the resulting mesh. Public museum entries contain the approved artwork and credits, not the private editing data.

The AWS Amplify skill from the official AWS Agent Toolkit was installed into Codex during the build, and its guidance was used to scaffold and configure the Amplify frontend. The repository documents the installation command, CLI version and actual initialization result. Amplify also made it possible to test the connected experience using its local backend tooling before deploying the preview.

## The aha moment: proximity is not fusion

The hardest problem was not displaying two sculptures at the same time. It was making them genuinely meet without destroying the parts that each artist created.

An early regression made a figure and an edited cup look like they had been combined with large invented rectangular masses. The field used in the blend was treating empty padding around editable clay as nearby material. Increasing visual smoothing would not solve the underlying geometry problem. We corrected the distance calculation and introduced an adaptive seam budget: the automatic integrated fusion uses a local smooth minimum and selects its transition width according to the number of new occupied cells it would generate. It checks real overlap and connectedness before treating a candidate as a success.

In a synthetic regression resembling the reported scene, the latest transition added 0.877 percent relative to the union of occupied samples, down from the preceding correction. That is a discretized material metric, not a guarantee that physical volume or visual appearance is preserved to the same percentage. If a suitable contact cannot be found, the app retains the original contributions and lets the artist adjust the fit instead of declaring an invalid result successful.

This was an important lesson: an image can look plausible while the underlying mesh is unusable. We needed measurable checks, reproducible fixtures and user observation, not only a rendered preview.

## From a shared moment to a lasting object

The resulting mesh can be explored and exported to STL when its digital validation passes. A group can choose to make an artwork public with the consent of its authors. The public museum introduces a second creative activity: discovering what other groups made, viewing credits and participating in exhibitions. A software-raster fallback keeps public sculpture details accessible even when a WebGL context cannot be created.

For this submission, the digital preflight and STL export are verified on a reproducible integrated fusion sample. Physical fabrication has not been tested because a printer is not currently available. A closed mesh is not enough to guarantee manufacturability: wall thickness, supports, build orientation and the actual print still need verification.

My advice to builders is to test the product's distinctive interaction before investing heavily in the surrounding platform. For Shadowverse, geometry and the reveal mattered more than adding another feature to a gallery. The official Amplify documentation and the ability to validate backend behavior locally were useful resources: both helped separate the creative engine from identity and shared state. If I started again, I would establish physical-device performance and a printer-specific test fixture earlier, because a simulator or a successful mesh check cannot tell us how a real artist's hands experience latency or how a part prints.

## Costs and what comes next

The prototype avoids recurring generative-model costs: sculpture creation and fusion run in the browser. The planned hosting configuration assumes Amplify Basic and usage within its included quotas. Under that assumption the estimated service cost is USD 0 per month, not a measurement of this account. [Replace with confirmed current plan, actual usage and incurred cost as of submission; explain any charges and distinguish estimates.]

The next improvement is not simply more tools, but a more natural experience for small touchscreens and stronger evidence from first-time artists. Shadowverse's central promise is that individual creative choices can become one shared object. The aim is that a session ends with a surprise that nobody would have created alone.

- Category: Personal Expression — #personal-expression
- Play: https://preview-brky--shadowverse.amplify.app/#menu [verify final deployment URL]
- Code: https://github.com/danielwt1/amplify-your-ideas
- Demo video: [public video URL]
- Official skill evidence: https://github.com/danielwt1/amplify-your-ideas/blob/main/docs/AMPLIFY.md
