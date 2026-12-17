"use client";
import {useParams} from 'next/navigation';
import {useQuery} from '@tanstack/react-query';
import {Activities} from '@/app/integration/platform-api/activity';
import {axiosClientWithAuth as api} from '@/app/integration/platform-api/client';
import type {ActivityContextV1} from '@cocsi-mg/eevee-learning-module-contracts';

/** Keeps historical exercise URLs useful without loading a subsystem runtime. */
export function LegacyActivityLink({manage=false}:{manage?:boolean}){
 const {id,activityId}=useParams<{id:string;activityId:string}>();
 const query=useQuery({queryKey:['legacy-activity-link',id,activityId,manage],queryFn:async()=>{
   if(activityId==='new')return (await Activities.experiences({providerId:'learning'})).filter(e=>e.enabled&&e.authoringHref).map(e=>({id:e.id,label:e.label,href:`${e.authoringHref}?classId=${id}`,disabled:false}));
   const {data}=await api.get<ActivityContextV1>(`/platform/activities/learning/${activityId}/context`,{params:{classId:id,manage}});
   return data.activity.actions.filter(a=>manage?a.id.startsWith('manage-'):!a.id.startsWith('manage-'));
 }});
 if(query.isPending)return <p>Carregando atividade…</p>;
 if(query.isError)return <p role="alert">Não foi possível abrir esta atividade nesta turma.</p>;
 return <main className="space-y-4 p-6"><a href={manage?`/admin/classes/${id}`:`/classes/${id}`}>← Voltar à turma</a><h1 className="text-xl font-semibold">Abrir atividade no módulo</h1>{query.data.filter(a=>!a.disabled).map(a=><p key={a.id}><a className="rounded border px-4 py-2" href={a.href}>{a.label}</a></p>)}{!query.data.some(a=>!a.disabled)&&<p>O ambiente desta atividade está indisponível. Consulte o professor.</p>}</main>;
}
