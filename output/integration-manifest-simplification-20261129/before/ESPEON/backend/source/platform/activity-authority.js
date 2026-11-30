import contracts from "@cocsi-mg/eevee-learning-module-contracts";
import { uniqueCookie, securityError } from "./actor-security.js";
import { activityHostConfig } from "./activity-host-config.js";
const {
  createActivityHostClient,
  activityReference,
  createPublicContentProjector,
} = contracts;
export const SQL_CONTENT_SCHEMA = {
  type: "object",
  required: ["exerciseListId", "exercises"],
  properties: {
    exerciseListId: {
      type: "string",
      maxLength: 128,
    },
    exercises: {
      type: "array",
      maxItems: 200,
      items: {
        type: "object",
        required: ["id", "name", "description"],
        properties: {
          id: {
            type: "string",
            maxLength: 128,
          },
          name: {
            type: "string",
            maxLength: 500,
          },
          description: {
            type: "string",
            maxLength: 10000,
          },
        },
      },
    },
  },
};
let client;
function hostClient() {
  if (!client) {
    try {
      client = createActivityHostClient({
        ...activityHostConfig(),
        contentProjectors: new Map([
          ["espeon.sql/v1", createPublicContentProjector(SQL_CONTENT_SCHEMA)],
        ]),
      });
    } catch {
      throw securityError(503, "A integração de atividades está indisponível.");
    }
  }
  return client;
}
export function moduleAssertion(request) {
  const token = uniqueCookie(request.headers.cookie, "eevee_module_espeon");
  if (!token) throw securityError(401);
  return token;
}
export function requestActivity(request) {
  const value = request.body?.activity ?? {
    providerId: request.headers["x-eevee-activity-provider"],
    activityId: request.headers["x-eevee-activity-id"],
    classId: request.headers["x-eevee-class-id"],
  };
  try {
    const reference = activityReference(value);
    if (
      typeof value.classId !== "string" ||
      !/^[1-9][0-9]*$/.test(value.classId)
    )
      throw new TypeError();
    return { ...reference, classId: value.classId };
  } catch {
    throw securityError(400, "Abra esta atividade pela turma no EEVEE.");
  }
}
export async function authorizedActivity(request, reference, manage = false) {
  const context = await hostClient().context(
    { ...reference, manage },
    moduleAssertion(request),
  );
  if (
    context.activity.reference.providerId !== reference.providerId ||
    context.activity.reference.activityId !== reference.activityId ||
    context.activity.classId !== reference.classId ||
    context.content.schema !== "espeon.sql/v1"
  )
    throw securityError(503);
  if (!manage && context.activity.availability.state !== "available")
    throw securityError(403, "Atividade fora do período de acesso.");
  return {
    reference: { ...reference },
    exerciseListId: context.content.data.exerciseListId,
    context,
  };
}
export async function recordActivityProgress(
  request,
  reference,
  operationId,
  state,
) {
  return hostClient().progress(
    {
      reference: {
        providerId: reference.providerId,
        activityId: reference.activityId,
      },
      classId: reference.classId,
      operationId,
      state,
    },
    moduleAssertion(request),
  );
}
export async function refreshModulePrincipal(assertion) {
  return hostClient().principal(assertion);
}
