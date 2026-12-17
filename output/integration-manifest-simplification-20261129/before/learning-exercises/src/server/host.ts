import {createActivityHostClient, type ActivityContentProjector} from '@cocsi-mg/eevee-learning-module-contracts';

// Public views are an allowlist. Authoring and released feedback use separate,
// host-authorized operations; a public context never carries a quiz answer key.
const pick=(v:any,keys:string[])=>Object.fromEntries(keys.filter(k=>v[k]!==undefined).map(k=>[k,v[k]]));
export const projectors=new Map<string,ActivityContentProjector>([
 ['native.practice/v1',(v:any)=>({id:v.id,classId:v.classId,kind:'practice',practice:{lab:v.practice.lab,setupSql:v.practice.setupSql,tasks:v.practice.tasks.map((t:any)=>pick(t,['id','prompt','starter','checkSql','expectedRows','tool','expectedValue','inputBase']))}})],
 ['native.quiz/v1',(v:any)=>({id:v.id,classId:v.classId,kind:'quiz',feedbackReleased:!!v.feedbackReleased,questions:v.questions.map((q:any)=>({...pick(q,['id','prompt']),choices:q.choices.map((c:any)=>pick(c,['id','text']))}))})],
]);
export function createHost(){
 return createActivityHostClient({endpoint:process.env.EEVEE_ACTIVITY_API_URL||'',moduleId:'learning-exercises',credential:process.env.LEARNING_MODULE_SERVICE_CREDENTIAL||'',contentProjectors:projectors,allowLocalHttp:process.env.ALLOW_LOCAL_HTTP==='true'});
}
