import type { Rpc } from '../rooms/amplify-lobby.ts';
import { publicationClient,isArtworkId,type PublicationIdentity,type Artwork,type VoteStatus } from './publication-client.ts';
import { pngUrl } from './artifacts.ts';
import { previewArtwork } from './artwork-preview.ts';
export function mountMuseum(rpc:Rpc|undefined,identity:()=>PublicationIdentity|undefined,go:(hash:string)=>void,signIn?:()=>Promise<string|undefined>|undefined) {
  const get=(id:string)=>document.getElementById(id)!;
  const grid=get('museum-grid'),status=get('museum-status'),more=get('museum-more') as HTMLButtonElement;
  const own=get('museum-mine'),art=get('museum-artifact'),artStatus=get('museum-art-status');
  const api=rpc?publicationClient(rpc):undefined;
  const exhibition=get('museum-exhibition') as HTMLSelectElement;
  const vote=get('museum-vote') as HTMLButtonElement,sign=get('museum-vote-signin') as HTMLButtonElement,voteMessage=get('museum-vote-status');
  const video=get('museum-video') as HTMLButtonElement,videoCancel=get('museum-video-cancel') as HTMLButtonElement,videoMessage=get('museum-video-status');
  const story=get('museum-art-story');
  let selected:Artwork|undefined,voteState:VoteStatus|undefined,recording:AbortController|undefined;
  let token=0,listRequest=0,mineRequest=0,next:string|null=null,dispose=()=>{},mode:'museum'|'artwork'|undefined,loading=false;
  const authors=(a:Artwork)=>a.authors.map(x=>x.name).join(' · ');
  function leave(){token++;listRequest++;mineRequest++;mode=undefined;dispose();art.replaceChildren();loading=false;recording?.abort();recording=undefined;selected=undefined;voteState=undefined;
    vote.hidden=sign.hidden=video.hidden=videoCancel.hidden=true;voteMessage.textContent=videoMessage.textContent='';story.hidden=true;story.textContent='';}
  function showVote(state:VoteStatus|null){
    voteState=state??undefined;vote.hidden=!state?.canVote;vote.disabled=false;vote.setAttribute('aria-pressed',String(Boolean(state?.voted)));
    vote.textContent=state?.voted?'Quitar voto':'Votar esta semana';sign.hidden=!state||state.signedIn||!signIn;
    voteMessage.textContent=state?state.votes+' votos · semana del '+state.week+' (UTC)'+(state.signedIn&&!state.canVote?' · No puedes votar por tu propia obra.':''):'Esta obra ya no está disponible.';
  }
  async function refreshVote(id:string,t:number){try{const value=await api!.voteStatus(id);if(t===token)showVote(value);}catch{if(t===token)voteMessage.textContent='No se pudo consultar la votación.';}}
  vote.onclick=async()=>{if(!api||!selected||!voteState?.canVote||vote.disabled)return;const t=token,id=selected.id,wanted=!voteState.voted;vote.disabled=true;
    try{const value=await api.vote(id,wanted);if(t===token)showVote(value);}
    catch{if(t===token){vote.disabled=false;voteMessage.textContent='No se pudo guardar el voto. Intenta de nuevo.';}}};
  sign.onclick=async()=>{if(!selected||!signIn||sign.disabled)return;const t=token,id=selected.id;sign.disabled=true;try{await signIn();if(t===token)await refreshVote(id,t);}catch{if(t===token)voteMessage.textContent='No se pudo iniciar sesión.';}finally{sign.disabled=false;}};
  videoCancel.onclick=()=>recording?.abort();
  video.onclick=async()=>{
    if(!api||!selected||recording)return;
    const t=token,id=selected.id,controller=new AbortController();recording=controller;video.disabled=true;videoCancel.hidden=false;videoMessage.textContent='Preparando video local…';
    try{
      const fresh=await api.get(id);if(!fresh||t!==token||controller.signal.aborted)throw Error('Obra no disponible.');
      const {recordArtworkVideo}=await import('./artwork-video.ts');
      const result=await recordArtworkVideo(fresh,controller.signal,progress=>{if(t===token)videoMessage.textContent='Generando video · '+Math.round(progress*100)+'%';});
      if(t!==token||controller.signal.aborted)return;
      const url=URL.createObjectURL(result.blob),link=document.createElement('a');link.href=url;link.download='shadowverse-'+id+'.'+result.extension;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
      videoMessage.textContent='Video generado.';
    }catch(error){if(t===token)videoMessage.textContent=controller.signal.aborted?'Video cancelado.':error instanceof Error?error.message:'No se pudo generar el video.';}
    finally{if(t===token){recording=undefined;video.disabled=false;videoCancel.hidden=true;}}
  };
  function card(a:Artwork&{votes?:number}){
    const button=document.createElement('button');button.className='museum-card';button.type='button';
    const img=document.createElement('img');img.alt='';img.loading='lazy';
    try{img.src=pngUrl(a.thumbnail,128);}catch{img.hidden=true;}
    const title=document.createElement('strong');title.textContent=a.title;
    const credit=document.createElement('small');credit.textContent=authors(a);
    button.append(img,title,credit);if(a.votes!==undefined){const count=document.createElement('small');count.textContent=a.votes+' votos';button.append(count);}button.onclick=()=>go('#obra/'+a.id);return button;
  }
  async function load(append:boolean){
    if(mode!=='museum')return;
    if(!api){status.textContent='El museo necesita una conexión a Amplify.';return;}
    if(append&&(loading||!next||exhibition.value!=='recent'))return;
    // Refresh/filter/withdrawal supersede an in-flight page. Never append older
    // results to the refreshed list or display a withdrawn card from that page.
    const t=++listRequest;
    if(!append){next=null;grid.replaceChildren();more.hidden=true;}
    loading=true;more.disabled=true;status.textContent='Cargando obras…';
    try{
      if(exhibition.value!=='recent'){
        const data=await api.exhibition(exhibition.value==='previous');if(t!==listRequest)return;
        grid.replaceChildren(...data.items.map(card));next=null;more.hidden=true;
        status.textContent='Semana del '+data.week+' (UTC)'+(data.items.length?'':' · Todavía no hay obras votadas.');return;
      }
      const data=await api.list(append?next:null);if(t!==listRequest)return;
      if(!append)grid.replaceChildren();grid.append(...data.items.map(card));next=data.next;more.hidden=!next;
      status.textContent=grid.children.length?'':'Aún no hay obras públicas. Crea una partida y publica tu primera obra.';
    }catch{if(t===listRequest)status.textContent='No se pudo cargar el museo. Intenta actualizar.';}
    finally{if(t===listRequest){loading=false;more.disabled=false;}}
  }
  async function mine(){
    if(mode!=='museum')return;
    const t=token,request=++mineRequest;const id=identity();if(!api||!id?.roomId){own.textContent='No hay una sala activa en este dispositivo.';return;}
    own.textContent='Cargando tus publicaciones…';
    try{const items=await api.mine(id);if(t!==token||request!==mineRequest)return;own.replaceChildren();if(!items.length)own.textContent='Esta sala no tiene propuestas.';
      for(const p of items){
        const row=document.createElement('div');row.className='museum-mine-row';
        const label=document.createElement('span');label.textContent=p.title+' · '+({pending:'Pendiente',published:'Pública',withdrawn:'Retirada'})[p.state];row.append(label);
        if(p.state!=='withdrawn'){const b=document.createElement('button');b.textContent='Retirar';b.type='button';b.onclick=async()=>{if(!confirm('¿Retirar definitivamente esta obra?'))return;b.disabled=true;try{await api.withdraw(id,p);if(t===token){void mine();void load(false);}}catch{if(t===token){b.disabled=false;label.textContent='No se pudo retirar. Intenta de nuevo.';}}};row.append(b);}
        own.append(row);
      }
    }catch{if(t===token&&request===mineRequest)own.textContent='No se pudieron cargar tus publicaciones.';}
  }
  async function detail(id:string){
    const t=token;get('museum-art-title').textContent='Obra';get('museum-art-authors').textContent='';artStatus.textContent='Cargando…';
    if(!api||!isArtworkId(id)){artStatus.textContent='Obra no disponible.';return;}
    try{const a=await api.get(id);if(t!==token)return;if(!a){artStatus.textContent='Esta obra no existe o fue retirada.';return;}
      get('museum-art-title').textContent=a.title;get('museum-art-authors').textContent=authors(a);
      story.textContent=a.story??'';story.hidden=!a.story;
      const holder=document.createElement('div');holder.className='publication-artifact';art.replaceChildren(holder);
      const cleanup=await previewArtwork(holder,a);if(t!==token){cleanup();return;}dispose=cleanup;artStatus.textContent='';selected=a;video.hidden=false;video.disabled=false;void refreshVote(id,t);
    }catch{if(t===token)artStatus.textContent='No se pudo mostrar la obra de forma segura.';}
  }
  exhibition.onchange=()=>void load(false);
  get('museum-refresh').onclick=()=>void load(false);
  more.onclick=()=>void load(true);get('museum-mine-button').onclick=()=>void mine();
  get('museum-art-back').onclick=()=>go('#museo');
  get('museum-share').onclick=async()=>{const t=token;try{await navigator.clipboard.writeText(location.href);if(t===token)artStatus.textContent='Enlace copiado.';}catch{if(t===token)artStatus.textContent='Copia la dirección de esta página para compartir.';}};
  return {leave,render(page:'museum'|'artwork',id?:string){leave();mode=page;if(mode==='museum'){grid.replaceChildren();own.replaceChildren();more.hidden=true;void load(false);}else void detail(id??'');}};
}
