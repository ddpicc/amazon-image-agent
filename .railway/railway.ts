import { defineRailway, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "amazon-image-agent";
export default defineRailway(() => {
  const amazonImageAgent = service("amazon-image-agent", {
    build: { buildCommand: "npm run build", buildEnvironment: "V3", builder: "RAILPACK" },
    start: "npm run start",
    healthcheck: "/api/health",
    healthcheckTimeout: 120,
    preDeploy: "npm run db:push && npm run db:seed",
    replicas: { "us-west2": 1 },
  });

  return project("amazon-image-agent", {
    variables: { managed: false },
    resources: [amazonImageAgent],
  });
});
