"use client";
import { MarkdownContent } from "@/components/shared/markdown-content";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activities } from "@/app/integration/platform-api/activity";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/utils/date";
import type { ActivitySummaryV1 } from "@cocsi-mg/eevee-learning-module-contracts";

const progressStates: Record<ActivitySummaryV1["progress"]["state"], string> = {
  "not-started": "Ainda não iniciada",
  "in-progress": "Em andamento",
  submitted: "Enviada",
  completed: "Concluída",
  failed: "Execução com falha",
};
const states: Record<ActivitySummaryV1["availability"]["state"], string> = {
  available: "Disponível",
  upcoming: "Em breve",
  closed: "Prazo encerrado",
  suspended: "Acesso suspenso",
  draft: "Rascunho",
  unavailable: "Temporariamente indisponível",
};
export function ActivityCards({
  activities,
}: {
  activities: ActivitySummaryV1[];
}) {
  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {activities.map((activity) => (
        <Card
          key={`${activity.reference.providerId}:${activity.reference.activityId}`}
        >
          <CardHeader>
            <p className="text-sm text-muted-foreground">
              {activity.assessment.mode === "practice"
                ? "Prática · sem nota"
                : "Atividade avaliada"}{" "}
              · {states[activity.availability.state]}
            </p>
            <CardTitle>{activity.title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <MarkdownContent content={activity.description} />
            <p className="text-sm text-muted-foreground">
              {progressStates[activity.progress.state]}
            </p>
            {activity.availability.dueAt && (
              <p className="text-sm">
                Entrega: {formatDateTime(activity.availability.dueAt)}
              </p>
            )}
            {activity.progress.score !== null && (
              <p className="font-medium">
                Último resultado: {Math.round(activity.progress.score * 100)}%
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {activity.actions.map((action) =>
                action.disabled ? (
                  <Button key={action.id} disabled variant="outline">
                    {action.label}
                  </Button>
                ) : (
                  <a
                    key={action.id}
                    href={action.href}
                    className="inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent focus-visible:outline focus-visible:outline-2"
                  >
                    {action.label}
                  </a>
                ),
              )}
            </div>
            {!activity.actions.length && (
              <p className="text-sm text-muted-foreground">
                O ambiente desta atividade está indisponível.
              </p>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
export function ClassActivityCatalog({
  classId,
  manage = false,
}: {
  classId: number;
  manage?: boolean;
}) {
  const query = useQuery({
    queryKey: ["activity-catalog", classId],
    queryFn: () => Activities.catalog(classId),
    refetchInterval: 10_000,
  });
  const [filter, setFilter] = useState<"all" | "practice" | "graded">("all");
  if (query.isPending) return <p>Carregando atividades…</p>;
  if (query.isError)
    return (
      <p role="alert">
        Não foi possível carregar as atividades.{" "}
        <button onClick={() => query.refetch()}>Tentar novamente</button>
      </p>
    );
  const activities = query.data.filter(
    (a) => filter === "all" || a.assessment.mode === filter,
  );
  return (
    <section className="space-y-5" aria-label="Atividades da turma">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", "Todas"],
            ["practice", "Práticas"],
            ["graded", "Com nota"],
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            variant={filter === id ? "default" : "outline"}
            onClick={() => setFilter(id)}
          >
            {label}
          </Button>
        ))}
      </div>
      {manage && <ModuleActivityPicker classId={classId} />}
      {!activities.length ? (
        <p>Nenhuma atividade disponível nesta turma.</p>
      ) : (
        <ActivityCards activities={activities} />
      )}
    </section>
  );
}
export function ModuleActivityPicker({ classId }: { classId: number }) {
  const experiences = useQuery({queryKey:['activity-experiences'],queryFn:()=>Activities.experiences()});
  const providers = useQuery({
    queryKey: ["activity-providers"],
    queryFn: Activities.providers,
  });
  const [providerId, setProvider] = useState(""),
    [externalId, setExternal] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const source = useQuery({
    queryKey: ["activity-provider-catalog", providerId, classId],
    queryFn: () => Activities.sourceCatalog(providerId, classId),
    enabled: !!providerId,
  });
  const cache = useQueryClient();
  return (
    <div className="rounded-lg border p-4 space-y-3">
      <h3 className="font-semibold">Adicionar atividade de um módulo</h3>
      <div className="flex flex-wrap gap-2">
        {experiences.data?.filter(e=>e.enabled&&e.authoringHref).map(e=><a key={e.id} className="rounded border px-4 py-2" href={`${e.authoringHref}?classId=${classId}`}>Criar ou vincular · {e.label}</a>)}
      </div>
      <label className="block">
        Módulo{" "}
        <select
          className="ml-2 rounded border bg-background p-2"
          value={providerId}
          onChange={(e) => {
            setProvider(e.target.value);
            setExternal("");
          }}
        >
          <option value="">Selecione</option>
          {providers.data
            ?.filter((p) => p.enabled)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
        </select>
      </label>
      {providerId && (
        <label className="block">
          Atividade{" "}
          <select
            className="ml-2 rounded border bg-background p-2"
            value={externalId}
            onChange={(e) => setExternal(e.target.value)}
          >
            <option value="">Selecione</option>
            {source.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>
        </label>
      )}
      {(source.isError || error) && (
        <p role="alert">
          {error || "O catálogo deste módulo está indisponível."}
        </p>
      )}
      <Button
        disabled={!externalId || busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await Activities.bind({
              providerId,
              externalId,
              classId,
              published: true,
            });
            await cache.invalidateQueries({
              queryKey: ["activity-catalog", classId],
            });
            setExternal("");
          } catch {
            setError("Não foi possível adicionar a atividade.");
          } finally {
            setBusy(false);
          }
        }}
      >
        Adicionar à turma
      </Button>
    </div>
  );
}
