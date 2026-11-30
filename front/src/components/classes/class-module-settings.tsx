"use client";
import { useQuery } from "@tanstack/react-query";
import { Activities } from "@/app/integration/platform-api/activity";

export function ClassModuleSettings({
  value,
  onChange,
}: {
  value: string[];
  onChange(value: string[]): void;
}) {
  const query = useQuery({
    queryKey: ["activity-types"],
    queryFn: () => Activities.types(),
  });
  return (
    <fieldset className="rounded-xl border p-5 space-y-4">
      <legend className="px-2 text-lg font-semibold">
        Módulos desta disciplina
      </legend>
      <p className="text-sm text-muted-foreground">
        Selecione os tipos de atividade que serão usados nesta disciplina. A
        plataforma EEVEE continua disponível para gerenciar a turma.
      </p>
      {query.isError && (
        <p role="alert">Não foi possível carregar os módulos.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {query.data?.map((module) => (
          <label
            key={module.id}
            className="flex items-start gap-3 rounded-lg border p-4 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={value.includes(module.id)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...value, module.id]
                    : value.filter((id) => id !== module.id),
                )
              }
            />
            <span>
              <strong className="block">{module.label}</strong>
              <span className="text-sm">{module.description}</span>
              {!module.enabled && (
                <span className="block text-xs">
                  A implantação precisa habilitar este módulo para usá-lo.
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Desabilitar um módulo preserva as atividades e os resultados existentes.
      </p>
    </fieldset>
  );
}
