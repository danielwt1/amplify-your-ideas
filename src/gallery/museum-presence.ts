import type {Rpc} from '../rooms/amplify-lobby.ts';
import type {PublicationIdentity} from './publication-client.ts';
export type VisitorPose={x:number;z:number;yaw:number};
export type MuseumVisitor=VisitorPose&{slot:string};
export function museumVisitScope(exhibition:string,ids:readonly string[]){
  if(!['recent','current','previous'].includes(exhibition)||!ids.length||ids.length>12||ids.some(id=>!(/^[0-9a-f-]{36}$/i.test(id))))return undefined;
  return exhibition+':'+ids.map(s=>s.toLowerCase()).join(',');
}
export function museumPresence(rpc:Rpc,identity:PublicationIdentity,scope:string){
  async function call(pose:VisitorPose|null):Promise<MuseumVisitor[]>{
    const {data,error}=await rpc('shadowverse_museum_visit',{p_room:identity.roomId,p_secret:identity.secret??null,p_scope:scope,p_x:pose?.x??null,p_z:pose?.z??null,p_yaw:pose?Math.atan2(Math.sin(pose.yaw),Math.cos(pose.yaw)):null});
    if(error||!Array.isArray(data)||data.length>3)throw Error('Visita compartida no disponible');
    const slots=new Set<string>();
    return data.map(v=>{
      if(!v||!['A','B','C','D'].includes(v.slot)||slots.has(v.slot)||typeof v.x!=='number'||!Number.isFinite(v.x)||Math.abs(v.x)>3.75||typeof v.z!=='number'||!Number.isFinite(v.z)||v.z< -36||v.z>1.6||typeof v.yaw!=='number'||!Number.isFinite(v.yaw)||Math.abs(v.yaw)>3.142)throw Error('Presencia inválida');
      slots.add(v.slot);return {slot:v.slot,x:v.x,z:v.z,yaw:v.yaw};
    });
  }
  return call;
}
