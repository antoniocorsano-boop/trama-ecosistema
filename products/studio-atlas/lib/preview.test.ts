import { test } from "node:test";
import assert from "node:assert/strict";
import { createMuseoZeroPilotProject } from "./canonical/museo-zero";
import { buildStudioAtlasPreviewSnapshot, buildStudioAtlasReviewPreviewSnapshot } from "./preview";

for (const [mode, build] of [
  ["learner", buildStudioAtlasPreviewSnapshot],
  ["review", buildStudioAtlasReviewPreviewSnapshot],
] as const) {
  test(`${mode} preview does not transfer the teacher's authoring idea`, async () => {
    const project = createMuseoZeroPilotProject();
    project.storyReview = { decision: "PASS" };
    project.worldReview = { ...project.worldReview, decision: "PASS" };
    project.storyboardReady = true;
    project.productReview = { ...project.productReview, decision: "PASS" };
    const privateIdea = "NOTA RISERVATA: svelare la risposta solo al termine.";
    project.idea = privateIdea;

    const snapshot = await build(project);

    assert.ok(snapshot.description.trim(), "Atlas requires a non-empty description");
    assert.ok(!JSON.stringify(snapshot).includes(privateIdea));
    assert.equal(project.idea, privateIdea, "authoring text must be preserved");
    assert.equal(snapshot.studentAuthorized, false);
    assert.equal(snapshot.runtimeAuthorized, false);
    assert.equal(snapshot.scenes[0].visibleSituation, project.scenes[0].visibleSituation);
  });
}
