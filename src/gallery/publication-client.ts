import {validPresentation,type Presentation} from './presentation.ts';
import { missingRpc,type Rpc } from '../rooms/amplify-lobby.ts';
export const isArtworkId=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export type Artwork={id:string;title:string;mode:'painting'|'sculpture';thumbnail:string;publishedAt:string|null;authors:{slot:string;name:string}[];artifact?:string;story?:string;presentation?:Presentation};
export type Publication=Artwork&{round:number;digest:string;state:'pending'|'published'|'withdrawn';approved:number;required:number;myApproval:boolean};
const fail=()=>{throw new Error('Respuesta del museo inválida.');};
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:fail();
function artwork(v:unknown):Artwork{
  const o=record(v),{id,title,mode,thumbnail,publishedAt,authors,artifact,story,presentation}=o;
  if(!isArtworkId(id)||typeof title!=='string'||title.length>160||!title.trim()||!['painting','sculpture'].includes(String(mode))||
    typeof thumbnail!=='string'||thumbnail.length>100000||(publishedAt!==null&&(typeof publishedAt!=='string'||!Number.isFinite(Date.parse(publishedAt))))||
    (presentation!==undefined&&!validPresentation(presentation))|| (story!==undefined&&(typeof story!=='string'||[...story].length>500||/[\u0000-\u001f\u007f]/.test(story)))||!Array.isArray(authors)||authors.length<1||authors.length>4||(artifact!==undefined&&(typeof artifact!=='string'||artifact.length>5000000)))return fail();
  const people=authors.map(a=>{const r=record(a);if(typeof r.slot!=='string'||!['A','B','C','D'].includes(r.slot)||typeof r.name!=='string'||r.name.length>80)return fail();return {slot:r.slot,name:r.name};});
  return {id,title,mode:mode as Artwork['mode'],thumbnail,publishedAt:publishedAt as string|null,authors:people,artifact:artifact as string|undefined,...(typeof story==='string'?{story}:{}),...(validPresentation(presentation)?{presentation}:{})};
}
function publication(v:unknown):Publication{
  const a=artwork(v),o=record(v),{round,digest,state,approved,required,myApproval}=o;
  if(typeof round!=='number'||!Number.isSafeInteger(round)||round<1||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest)||!['pending','published','withdrawn'].includes(String(state))||
    typeof required!=='number'||!Number.isInteger(required)||required<2||required>4||typeof approved!=='number'||!Number.isInteger(approved)||approved<0||approved>required||typeof myApproval!=='boolean')return fail();
  return {...a,round,digest,state:state as Publication['state'],approved,required,myApproval};
}
export type VoteStatus={week:string;votes:number;voted:boolean;canVote:boolean;signedIn:boolean};
const week=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v));
const voteCount=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
function voteStatus(value:unknown):VoteStatus{
  const {week:w,votes,voted,canVote,signedIn}=record(value);
  if(!week(w)||!voteCount(votes)||typeof voted!=='boolean'||typeof canVote!=='boolean'||typeof signedIn!=='boolean')return fail();
  return {week:w,votes,voted,canVote,signedIn};
}
export type PublicationIdentity={roomId?:string;secret?:string};
class MissingPublicationRpc extends Error {}
export function publicationClient(rpc:Rpc){
  async function call(operation:string,args:Record<string,unknown>){const {data,error}=await rpc('shadowverse_publication_'+operation,args);if(error){
      const reasons:Record<string,string>={publication_locked:'Esta propuesta ya está cerrada. Actualiza el estado.',publication_not_revealed:'La ronda todavía no tiene todos los aportes revelados.',invalid_publication_artifact:'La geometría o miniatura supera los límites del museo.',publication_inaccessible:'No tienes acceso a esta propuesta.',invalid_publication_title:'Revisa el título de la obra.',invalid_publication_story:'Revisa la dedicatoria.'};
      if(error.code==='57014'||/statement timeout|timed out/i.test(error.message))throw new Error('La publicación tardó demasiado en el servidor. Reintenta; no se perderá tu obra.');
      if(missingRpc(error,'shadowverse_publication_'+operation))throw new MissingPublicationRpc('La función del museo no está disponible en esta versión del servidor.');
      throw new Error(Object.entries(reasons).find(([code])=>error.message.includes(code))?.[1]??('No se pudo completar la operación del museo. Revisa la conexión y vuelve a intentar.'+(error.code&&/^[A-Z0-9_]+$/.test(error.code)?' Código: '+error.code:'')));
    }return data;}
  const privateArgs=(id:PublicationIdentity)=>({p_room:id.roomId,p_secret:id.secret??null});
  return {
    async status(id:PublicationIdentity,round:number){const v=await call('status',{...privateArgs(id),p_round:round});return v===null?null:publication(v);},
    async propose(id:PublicationIdentity,round:number,title:string,contents:{artifact:string;thumbnail:string},story='',presentation:Presentation='studio'){
      return publication(await call('propose_presentation',{...privateArgs(id),p_round:round,p_title:title,p_artifact:contents.artifact,p_thumbnail:contents.thumbnail,p_story:story,p_presentation:presentation}));},
    async publishSculpture(id:PublicationIdentity,round:number,title:string,contents:{artifact:string;thumbnail:string},story='',presentation:Presentation='studio'){
      const args={...privateArgs(id),p_round:round,p_title:title,p_artifact:contents.artifact,p_thumbnail:contents.thumbnail,p_story:story,p_presentation:presentation};
      try{return publication(await call('publish_sculpture',args));}
      catch(error){if(!(error instanceof MissingPublicationRpc))throw error;}
      // Older servers already support publication and per-author consent.
      const proposed=publication(await call('propose_presentation',args));
      if(proposed.state!=='pending'||proposed.myApproval)return proposed;
      return publication(await call('consent',{...privateArgs(id),p_id:proposed.id,p_digest:proposed.digest}));
    },
    async complete(id:PublicationIdentity,p:Publication){
      const args={...privateArgs(id),p_id:p.id,p_digest:p.digest};
      try{return publication(await call('complete',args));}
      catch(error){if(!(error instanceof MissingPublicationRpc))throw error;}
      return publication(await call('consent',args));
    },
    async finalize(id:PublicationIdentity,round:number,contents:{artifact:string;thumbnail:string}){
      return publication(await call('finalize',{...privateArgs(id),p_round:round,p_artifact:contents.artifact,p_thumbnail:contents.thumbnail}));
    },
    async consent(id:PublicationIdentity,p:Publication){return publication(await call('consent',{...privateArgs(id),p_id:p.id,p_digest:p.digest}));},
    async withdraw(id:PublicationIdentity,p:Publication){return publication(await call('withdraw',{...privateArgs(id),p_id:p.id}));},
    async mine(id:PublicationIdentity){const v=await call('mine',privateArgs(id));if(!Array.isArray(v))return fail();return v.map(publication);},
    async list(after:string|null){const v=record(await call('list',{p_after:after,p_limit:12}));if(!Array.isArray(v.items)||v.items.length>12||(v.next!==null&&!isArtworkId(v.next)))return fail();return {items:v.items.map(artwork),next:v.next as string|null};},
    async collection(after:string|null){
      const v=record(await call('collection',{p_after:after,p_limit:12}));
      if(typeof v.signedIn!=='boolean'||!Array.isArray(v.items)||v.items.length>12||(v.next!==null&&!isArtworkId(v.next))||(!v.signedIn&&(v.items.length||v.next!==null)))return fail();
      return {signedIn:v.signedIn,items:v.items.map(artwork),next:v.next as string|null};
    },
    async voteStatus(id:string){const v=await call('vote_status',{p_id:id});return v===null?null:voteStatus(v);},
    async vote(id:string,wanted:boolean){return voteStatus(await call('vote',{p_id:id,p_vote:wanted}));},
    async exhibition(previous:boolean){
      const v=record(await call('exhibition',{p_previous:previous}));
      if(!week(v.week)||!Array.isArray(v.items)||v.items.length>12)return fail();
      return {week:v.week,items:v.items.map(row=>{const r=record(row);if(!voteCount(r.votes))return fail();return {...artwork(row),votes:r.votes};})};
    },
    async get(id:string){const v=await call('get',{p_id:id});return v===null?null:artwork(v);},
  };
}
