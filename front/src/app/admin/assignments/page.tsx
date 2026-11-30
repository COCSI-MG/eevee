"use client";
import { useState } from 'react';
import { useClasses } from '@/hooks/use-classes';
import { ClassActivityCatalog } from '@/components/learning/class-activity-catalog';

export default function AssignmentsAdminPage() {
  const [classId, setClassId] = useState('');
  const classes = useClasses();
  return <main className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-3xl font-bold">Atividades</h1><a className="rounded border px-5 py-3" href={'/admin/assignments/create' + (classId ? '?classId=' + classId : '')}>Nova atividade</a></div>
    <label className="block space-y-2"><span>Disciplina</span><select className="block w-full max-w-xl rounded border bg-background p-3" value={classId} onChange={e => setClassId(e.target.value)}><option value="">Selecione a disciplina</option>{classes.data?.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}</select></label>
    {classes.isError && <p role="alert">Não foi possível carregar as disciplinas.</p>}
    {classId ? <ClassActivityCatalog classId={Number(classId)} /> : <p>Selecione uma disciplina para ver as atividades de todos os seus módulos.</p>}
  </main>;
}
