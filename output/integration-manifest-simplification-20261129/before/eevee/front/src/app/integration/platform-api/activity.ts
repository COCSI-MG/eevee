import { axiosClientWithAuth as api } from "./client";
import type { ActivitySummaryV1 } from "@cocsi-mg/eevee-learning-module-contracts";
export const Activities = {
  catalog: async (classId: number): Promise<ActivitySummaryV1[]> =>
    (await api.get("/platform/activities/catalog", { params: { classId } }))
      .data,
  providers: async (): Promise<
    Array<{ id: string; label: string; enabled: boolean }>
  > => (await api.get("/platform/activities/providers")).data,
  experiences: async (params?: {
    providerId?: string;
    workerType?: string;
  }): Promise<Array<{ id: string; label: string; enabled: boolean; authoringHref?: string }>> =>
    (await api.get("/platform/activities/experiences", { params })).data,
  sourceCatalog: async (
    providerId: string,
    classId: number,
  ): Promise<Array<{ id: string; title: string }>> =>
    (
      await api.get(
        `/platform/activities/providers/${encodeURIComponent(providerId)}/catalog`,
        { params: { classId } },
      )
    ).data,
  bind: async (body: {
    providerId: string;
    externalId: string;
    classId: number;
    published: boolean;
  }) => (await api.post("/platform/activities/bindings", body)).data,
};
