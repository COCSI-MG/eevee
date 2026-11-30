import ClassesTable from "@/components/classes/classes-table";
import Link from "next/link";

export default function ClassPage() {
  return (
    <div className="container mx-auto py-8 px-4">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold text-foreground mb-2">Suas turmas</h1>
          <p className="text-muted-foreground text-lg">
            Acesse as tarefas, provas, práticas e questionários de cada turma.
          </p>
        </div>
        <Link
          className="rounded-md border px-4 py-2 text-sm font-medium transition-colors hover:bg-accent"
          href="/modules"
        >
          Explorar módulos
        </Link>
      </div>

      <ClassesTable />
    </div>
  );
}
