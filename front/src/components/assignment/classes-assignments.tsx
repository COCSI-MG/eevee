"use client";

import { useParams, useRouter } from "next/navigation";
import { Button } from "../ui/button";
import { ArrowLeft } from "lucide-react";
import { ClassActivityCatalog } from '../learning/class-activity-catalog';

export default function ClassesAssignments() {
  const { id } = useParams();
  const { back } = useRouter();

  return (
    <>
      <div className="mb-8">
        <Button variant="outline" className="mb-4" onClick={() => back()}>
          <ArrowLeft className="mr-2" />
          Voltar
        </Button>
        <h1 className="text-3xl font-bold tracking-tight mb-2">
          Atividades da turma
        </h1>
        <p className="text-muted-foreground mt-1">
          Aqui você pode ver todas as tarefas atribuídas a esta turma.
        </p>
      </div>

      <ClassActivityCatalog classId={Number(id)} />
    </>
  );
}
