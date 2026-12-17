import { Suspense } from 'react';
import { ActivityCreation } from '@/components/learning/activity-creation';
export default function CreateAssignmentPage() {
  return <Suspense fallback={<p>Carregando tipos de atividade…</p>}><ActivityCreation /></Suspense>;
}
