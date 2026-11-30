"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Activities } from "@/app/integration/platform-api/activity";
import { useClasses } from "@/hooks/use-classes";
import { AssignmentForm } from "@/components/assignment/form/assignment-form";
import { ModuleIcon } from "@/components/platform/module-icon";

export function ActivityCreation() {
  const params = useSearchParams();
  const [classId, setClassId] = useState(params.get("classId") ?? "");
  const classes = useClasses();
  const types = useQuery({
    queryKey: ["activity-types", classId],
    queryFn: () => Activities.types(Number(classId)),
    enabled: !!classId,
  });
  if (
    params.get("type") === "eevee" &&
    classId &&
    types.data?.some((type) => type.id === "eevee" && type.enabled)
  )
    return (
      <>
        <a href={`/admin/assignments/create?classId=${classId}`}>
          ← Escolher outro tipo de atividade
        </a>
        <AssignmentForm initialClassId={Number(classId)} />
      </>
    );
  return (
    <section className="mx-auto max-w-4xl space-y-6 py-6">
      <h1 className="text-3xl font-bold">Nova atividade</h1>
      <label className="block space-y-2">
        <span>Disciplina</span>
        <select
          className="w-full rounded border bg-background p-3"
          value={classId}
          onChange={(event) => setClassId(event.target.value)}
        >
          <option value="">Selecione a disciplina</option>
          {classes.data?.map((course) => (
            <option key={course.id} value={course.id}>
              {course.name}
            </option>
          ))}
        </select>
      </label>
      {(classes.isError || types.isError) && (
        <p role="alert">
          Não foi possível carregar os tipos de atividade. Atualize a página
          para tentar novamente.
        </p>
      )}
      {classId && (
        <>
          <h2 className="text-xl font-semibold">
            Que tipo de atividade deseja criar?
          </h2>
          <p>
            Escolha um dos módulos habilitados nesta disciplina. Cada módulo tem
            seu próprio formulário.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {types.data?.map((type) => (
              <a
                key={type.id}
                href={type.enabled ? type.createHref : undefined}
                aria-disabled={!type.enabled}
                className="rounded-xl border p-6 space-y-3 hover:bg-accent/20"
              >
                <strong className="flex items-center gap-3 text-xl">
                  <ModuleIcon name={type.icon} />
                  {type.label}
                </strong>
                <p>{type.description}</p>
                <p className="text-sm">
                  {type.enabled
                    ? `Criar no ${type.label} →`
                    : "Módulo indisponível nesta implantação"}
                </p>
              </a>
            ))}
          </div>
          {!types.isPending && !types.data?.length && (
            <p>
              Nenhum tipo de atividade habilitado. Configure os módulos na
              disciplina.
            </p>
          )}
          <a
            className="inline-block underline"
            href={`/admin/classes/${classId}`}
          >
            Configurar módulos da disciplina
          </a>
        </>
      )}
    </section>
  );
}
