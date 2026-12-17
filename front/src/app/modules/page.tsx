"use client";

import { axiosClientWithAuth } from "@/app/integration/platform-api/client";
import { useAuthContext } from "@/hooks/use-auth-context";
import type {
  PlatformModuleStatus,
  PlatformStatus,
  ServiceHealth,
} from "@/platform/module-registry";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RefreshCw } from "lucide-react";
import { ModuleIcon } from "@/components/platform/module-icon";

const labels = {
  ready: "Disponível",
  unavailable: "Indisponível",
  "not-configured": "Não configurado",
};

function ModuleCard({ module }: { module: PlatformModuleStatus }) {
  const available =
    module.enabled && module.configured && module.state === "ready";
  const status = !module.enabled
    ? "Desabilitado"
    : !module.configured
      ? "Configuração pendente"
      : module.state === "not-configured"
        ? "Verificação não configurada"
        : available
          ? "Respondendo"
          : "Serviço indisponível";
  return (
    <article className="flex flex-col rounded-lg border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <ModuleIcon name={module.icon} className="h-6 w-6" />
          </span>
          <h2 className="font-semibold">{module.label}</h2>
        </div>
        <Badge variant={available ? "default" : "outline"}>{status}</Badge>
      </div>
      <p className="mt-3 flex-1 text-sm text-muted-foreground">
        {module.description}
      </p>
      {available ? (
        <a
          className="mt-5 inline-flex self-start rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          href={module.route}
        >
          Abrir {module.label}
        </a>
      ) : (
        <Button className="mt-5 self-start" variant="secondary" disabled>
          Abrir {module.label}
        </Button>
      )}
    </article>
  );
}

function Services({ services }: { services: ServiceHealth[] }) {
  return (
    <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {services.map((service) => (
        <li
          key={service.id}
          className="flex items-center justify-between gap-3 rounded-md border bg-card p-3 text-sm"
        >
          <span>{service.label}</span>
          <Badge variant={service.state === "ready" ? "default" : "outline"}>
            {labels[service.state]}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

export default function ModulesPage() {
  const { user } = useAuthContext();
  const cache = useQueryClient();
  const status = useQuery({
    queryKey: ["platform-module-status", user?.userId, user?.role],
    queryFn: async () =>
      (
        await axiosClientWithAuth.get<PlatformStatus>(
          "/platform/modules/status",
        )
      ).data,
    enabled: Boolean(user),
    refetchInterval: 15000,
    retry: false,
  });
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ["platform-module-status"] });
  };
  return (
    <div className="mx-auto max-w-6xl px-2 py-6 sm:px-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Módulos de aprendizagem</h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            Experiências especializadas integradas à sua sessão EEVEE.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={refresh}
          disabled={status.isFetching}
        >
          <RefreshCw className="mr-2 h-4 w-4" /> Atualizar status
        </Button>
      </div>
      {status.isPending && (
        <p className="mt-8" role="status">
          Consultando serviços…
        </p>
      )}
      {status.isError && (
        <p className="mt-8 text-destructive" role="alert">
          Não foi possível consultar os serviços. Verifique a conexão com a API
          e atualize o status.
        </p>
      )}
      {status.data && !status.isError && (
        <>
          <section className="mt-8" aria-label="Saúde dos serviços">
            <h2 className="text-lg font-semibold">Serviços da plataforma</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Atualização automática a cada 15 segundos. A execução de cada
              atividade também depende do runtime e de suas permissões.
            </p>
            <Services services={status.data.services} />
          </section>
          {!status.data.modules.some((module) => module.enabled) && (
            <p className="mt-6 rounded-md border p-4 text-muted-foreground">
              Os módulos são opcionais e estão desabilitados nesta instância. As
              migrações não habilitam os serviços. O EEVEE funciona
              independentemente deles.
            </p>
          )}
          <section
            className="mt-6 grid gap-4 md:grid-cols-2"
            aria-label="Módulos"
          >
            {status.data.modules.map((module) => (
              <ModuleCard key={module.id} module={module} />
            ))}
          </section>
        </>
      )}
    </div>
  );
}
