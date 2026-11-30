import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { loadIntegrations } from "./load.mjs";
import { registerIntegration } from "./registration.mjs";
const api = fileURLToPath(new URL("../platform-api/", import.meta.url));
const require = createRequire(
  new URL("../platform-api/package.json", import.meta.url),
);

test("the simple manifests compile into usable registrations without duplicate native experiences", () => {
  require("ts-node").register({
    transpileOnly: true,
    project: api + "tsconfig.json",
  });
  const paths = require("tsconfig-paths").register({
    baseUrl: api,
    paths: { "src/*": ["src/*"] },
  });
  try {
    const { ActivityService } = require(
      api + "src/platform/activities/activity.service.ts",
    );
    const catalog = loadIntegrations();
    const values = {
      ENV: "local",
      ACTIVITY_ALLOW_LOCAL_HTTP: "true",
      PLATFORM_MODULES_ENABLED: "ninetails,espeon,learning-exercises",
      PLATFORM_MODULE_DEFINITIONS_JSON: JSON.stringify(
        catalog.moduleDefinitions,
      ),
      ACTIVITY_PROVIDERS_JSON: JSON.stringify(catalog.activityProviders),
      ACTIVITY_EXPERIENCES_JSON: JSON.stringify(catalog.activityExperiences),
    };
    const service = new ActivityService(
      { get: (key) => values[key] },
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
    );
    const context = (providerId, activityId) => ({
      activity: { reference: { providerId, activityId }, classId: "101" },
    });
    assert.equal(
      service.registry
        .experience("ninetails")
        .launch(context("assignments", "11")),
      "/ninetails/assignment/11",
    );
    assert.equal(
      service.registry
        .experience("espeon")
        .launch(context("espeon", "binding-1")),
      "/modules/espeon/home?activity=binding-1&classId=101",
    );
    assert.equal(
      service.registry
        .experience("learning-exercises")
        .launch(context("learning", "21")),
      "/modules/learning-exercises/activity/21?classId=101",
    );
    const supports = service.registry.experience("ninetails").supports;
    const activity = {
      reference: { providerId: "assignments" },
      capabilities: [
        "eevee.assignment/v1",
        "programming.source/v1",
        "runtime.node/v1",
      ],
    };
    assert.equal(supports(activity), true);
    assert.equal(
      supports({
        ...activity,
        capabilities: [
          "eevee.assignment/v1",
          "programming.source/v1",
          "runtime.java/v1",
        ],
      }),
      false,
    );
    assert.equal(
      supports({ ...activity, reference: { providerId: "foreign" } }),
      false,
    );
  } finally {
    paths();
  }
});

test("task type selects a standard contract independently of the module ID", () => {
  for (const taskType of ["project", "sql", "exercise"]) {
    const registration = registerIntegration({ version: 1, id: "sample", label: "Sample", description: "Sample", icon: "puzzle", taskType, launch: "activity/{activityId}" });
    assert.equal(registration.moduleDefinition.taskType, taskType);
    if (taskType === "sql") assert.equal(registration.provider.moduleId, "sample");
    else assert.deepEqual(registration.experience.providerIds, [taskType === "project" ? "assignments" : "learning"]);
  }
});
