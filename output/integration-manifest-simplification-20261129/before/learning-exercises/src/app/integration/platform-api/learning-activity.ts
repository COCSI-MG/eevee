import type {LearningActivity,QuizAttempt} from '@/app/interface/platform-api/learning-activity';
import {createModuleBrowserSession} from '@cocsi-mg/eevee-learning-module-contracts';
const session=createModuleBrowserSession({moduleId:'learning-exercises'});
export async function call<T>(operation:string,body:Record<string,unknown>={}):Promise<T>{
 await session.ensure();
 const response=await fetch('/modules/learning-exercises/api/'+operation,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!response.ok)throw new Error(response.status===403?'Sem permissão para esta atividade.':response.status===409?'Esta operação conflita com dados existentes. Revise antes de continuar.':'Não foi possível concluir esta operação.');
 return response.json();
}
const scope=()=>{const id=Number(new URLSearchParams(window.location.search).get('classId'));if(!Number.isSafeInteger(id)||id<1)throw new Error('Turma inválida.');return id;};
const activityScope=(id:number)=>({activityId:String(id),classId:String(scope())});
export const LearningActivities={
 get:(id:number)=>call<LearningActivity>(new URLSearchParams(window.location.search).get('manage')==='true'?'authoring-context':'view',activityScope(id)),
 save:(activity:LearningActivity)=>{const {id,...definition}=activity;return call<LearningActivity>('authoring-save',{classId:String(activity.classId),...(id?{activityId:String(id)}:{}),definition});},
 attempts:(id:number)=>call<QuizAttempt[]>('history',activityScope(id)),
 submit:(id:number,answers:{questionId:string;choiceId:string}[],operationId:string)=>call('attempts',{...activityScope(id),answers,operationId}),
};
export function learningError(error:unknown){return error instanceof Error?error.message:'Não foi possível concluir. Tente novamente.';}
