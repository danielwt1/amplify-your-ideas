import type { Rpc } from '../rooms/amplify-lobby.ts';
import { publicationClient,isArtworkId,type PublicationIdentity,type Artwork,type VoteStatus } from './publication-client.ts';
import { pngUrl } from './artifacts.ts';
import { previewArtwork } from './artwork-preview.ts';
import {museumPresence,museumVisitScope} from './museum-presence.ts';
import {museumTheme} from './museum-theme.ts';
import {museumPageSize} from './museum-layout.ts';
export function mountMuseum(rpc:Rpc|undefined,identity:()=>PublicationIdentity|undefined,go:(hash:string)=>void,signIn?:()=>Promise<string|undefined>|undefined) {
  const get=(id:string)=>document.getElementById(id)!;
  const grid=get('museum-grid'),status=get('museum-status'),more=get('museum-more') as HTMLButtonElement;
  const own=get('museum-mine'),art=get('museum-artifact'),artStatus=get('museum-art-status');
  const roomHost=get('museum-room'),roomButton=get('museum-room-button') as HTMLButtonElement,listButton=get('museum-list-button') as HTMLButtonElement;
  const roomPagination=get('museum-room-pagination'),roomPrev=get('museum-room-prev') as HTMLButtonElement,roomNext=get('museum-room-next') as HTMLButtonElement;
  const api=rpc?publicationClient(rpc):undefined;
  const exhibition=get('museum-exhibition') as HTMLSelectElement;
  const theme=get('museum-theme') as HTMLSelectElement,collectionSign=get('museum-collection-signin') as HTMLButtonElement;
  const vote=get('museum-vote') as HTMLButtonElement,sign=get('museum-vote-signin') as HTMLButtonElement,voteMessage=get('museum-vote-status');
  const video=get('museum-video') as HTMLButtonElement,videoCancel=get('museum-video-cancel') as HTMLButtonElement,videoMessage=get('museum-video-status');
  const story=get('museum-art-story');
  let selected:Artwork|undefined,voteState:VoteStatus|undefined,recording:AbortController|undefined;
  let token=0,listRequest=0,mineRequest=0,next:string|null=null,dispose=()=>{},mode:'museum'|'artwork'|undefined,loading=false;
  const authors=(a:Artwork)=>a.authors.map(x=>x.name).join(' · ');
  let items:(Artwork&{votes?:number})[]=[],roomIndex=0,roomRevision=0,roomDispose=()=>{},roomMode=true,mineRequested=false;
  function releaseRoom(){roomRevision++;roomDispose();roomDispose=()=>{};roomHost.replaceChildren();}
  function syncRoom(){
    releaseRoom();
    const show=roomMode&&mode==='museum'&&items.length>0;
    // The controller tests intentionally use a minimal non-browser DOM.
    roomHost.hidden=!show;theme.disabled=!show;grid.hidden=show&&Boolean(roomHost.isConnected);
    roomButton.setAttribute?.('aria-pressed',String(show));listButton.setAttribute?.('aria-pressed',String(!show));
    roomPagination.hidden=!show||items.length<=museumPageSize&&!next;
    more.hidden=(show&&Boolean(roomHost.isConnected))||!next;
    const count=Math.max(1,Math.ceil(items.length/museumPageSize));
    roomIndex=Math.min(roomIndex,count-1);roomPrev.disabled=roomIndex===0;
    roomNext.disabled=roomIndex>=count-1&&!next;
    get('museum-room-count').textContent='Sala '+(roomIndex+1)+' de '+count+(next?' +':'');
    if(!show||!roomHost.isConnected||typeof window==='undefined')return;
    const rev=roomRevision;
    roomHost.textContent='Preparando exposición…';
    const fallback=()=>{if(rev===roomRevision){roomMode=false;syncRoom();status.textContent='No se pudo abrir el museo 3D. Puedes recorrer las obras en la galería.';}};
    void import('./museum-room.ts').then(({mountMuseumRoom})=>{
      if(rev!==roomRevision)return;
      try{roomHost.replaceChildren();
        const page=items.slice(roomIndex*museumPageSize,(roomIndex+1)*museumPageSize),scope=museumVisitScope(exhibition.value,page.map(a=>a.id)),id=identity();
        roomDispose=mountMuseumRoom(roomHost,{items:page,presence:rpc&&scope&&id?.roomId?museumPresence(rpc,id,scope):undefined,theme:museumTheme(theme.value,exhibition.value),rankOffset:roomIndex*museumPageSize,get:id=>api!.get(id),open:id=>go('#obra/'+id),fallback});}
      catch{fallback();}
    }).catch(fallback);
  }
  theme.onchange=()=>syncRoom();
  collectionSign.onclick=async()=>{if(!signIn||collectionSign.disabled)return;collectionSign.disabled=true;try{await signIn();if(mode==='museum'&&exhibition.value==='mine')void load(false);}catch{status.textContent='No se pudo iniciar sesión.';}finally{collectionSign.disabled=false;}};
  roomButton.onclick=()=>{roomMode=true;syncRoom();};
  listButton.onclick=()=>{roomMode=false;syncRoom();};
  roomPrev.onclick=()=>{if(roomIndex>0){roomIndex--;syncRoom();}};
  roomNext.onclick=()=>{if((roomIndex+1)*museumPageSize<items.length){roomIndex++;syncRoom();}else if(next&&!loading)void load(true,true);};

  function leave(){token++;listRequest++;mineRequest++;mode=undefined;mineRequested=false;releaseRoom();dispose();art.replaceChildren();loading=false;recording?.abort();recording=undefined;selected=undefined;voteState=undefined;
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
    button.append(img,title,credit);if(a.votes!==undefined){const count=document.createElement('small');count.textContent=a.votes+' votos';button.append(count);}const voteHint=document.createElement('small');voteHint.className='museum-vote-hint';voteHint.textContent='Ver obra y votar';button.append(voteHint);button.onclick=()=>go('#obra/'+a.id);return button;
  }
  async function load(append:boolean,advanceRoom=false){
    if(mode!=='museum')return;
    if(!api){status.textContent='El museo necesita una conexión a Amplify.';syncRoom();return;}
    if(append&&(loading||!next||!['recent','mine'].includes(exhibition.value)))return;
    // Refresh/filter/withdrawal supersede an in-flight page. Never append older
    // results to the refreshed list or display a withdrawn card from that page.
    const t=++listRequest;
    if(!append){next=null;items=[];roomIndex=0;grid.replaceChildren();more.hidden=true;releaseRoom();}
    collectionSign.hidden=true;loading=true;more.disabled=true;status.textContent='Cargando obras…';
    try{
      if(exhibition.value==='mine'){
        const data=await api.collection(append?next:null);if(t!==listRequest)return;
        const id=identity();
        let collection=data.items;
        if(!data.signedIn&&id?.roomId){
          const ownItems=await api.mine(id);if(t!==listRequest)return;
          collection=ownItems.filter(a=>a.state==='published');
        }
        collectionSign.hidden=data.signedIn||!signIn;
        const fresh=collection.filter(a=>!items.some(b=>a.id===b.id));items.push(...fresh);
        grid.append(...fresh.map(card));next=data.next;if(advanceRoom&&fresh.length)roomIndex++;syncRoom();
        status.textContent=data.signedIn?(items.length?'Tus obras públicas de todas las salas.':'Todavía no tienes obras públicas.'):(items.length?'Obras públicas de tu sala actual. Inicia sesión para consultar tus obras de cuenta.':'Inicia sesión para consultar tu colección de cuenta. Las obras de invitado pertenecen a su sala.');
        return;
      }
      if(exhibition.value!=='recent'){
        const data=await api.exhibition(exhibition.value==='previous');if(t!==listRequest)return;
        items=data.items;grid.replaceChildren(...data.items.map(card));next=null;more.hidden=true;syncRoom();
        status.textContent='Semana del '+data.week+' (UTC)'+(data.items.length?'':' · Todavía no hay obras votadas.');return;
      }
      const data=await api.list(append?next:null);if(t!==listRequest)return;
      if(!append)grid.replaceChildren();const fresh=data.items.filter(a=>!items.some(b=>a.id===b.id));items.push(...fresh);grid.append(...fresh.map(card));next=data.next;more.hidden=!next;if(advanceRoom&&fresh.length)roomIndex++;syncRoom();
      status.textContent=grid.children.length?'':'Aún no hay obras públicas. Las propuestas aparecen cuando todos los participantes las aprueban.';
    }catch{if(t===listRequest){status.textContent='No se pudo cargar el museo. Intenta actualizar.';syncRoom();}}
    finally{if(t===listRequest){loading=false;more.disabled=false;}}
  }
  async function mine(){
    if(mode!=='museum')return;mineRequested=true;
    const t=token,request=++mineRequest;const id=identity();if(!api||!id?.roomId){own.textContent='No hay una sala activa en este dispositivo.';return;}
    own.textContent='Cargando tus publicaciones…';
    try{const items=await api.mine(id);if(t!==token||request!==mineRequest)return;own.replaceChildren();if(!items.length)own.textContent='Esta sala no tiene propuestas.';
      for(const p of items){
        const row=document.createElement('div');row.className='museum-mine-row';
        const label=document.createElement('span');label.textContent=p.title+' · '+(p.state==='pending'?'Pendiente: '+p.approved+'/'+p.required+' aprobaciones. '+(p.myApproval?'Esperando a otros autores.':'Falta tu aprobación.'):p.state==='published'?'Pública en el museo':'Retirada');row.append(label);
        if(p.state!=='withdrawn'){const b=document.createElement('button');b.textContent='Retirar';b.type='button';b.onclick=async()=>{if(!confirm('¿Retirar definitivamente esta obra?'))return;b.disabled=true;try{await api.withdraw(id,p);if(t===token){void mine();void load(false);}}catch{if(t===token){b.disabled=false;label.textContent='No se pudo retirar. Intenta de nuevo.';}}};row.append(b);}
        if(p.state==='published'||p.state==='pending'){const visit=document.createElement('button');visit.type='button';visit.textContent=p.state==='published'?'Ver obra pública':'Ir a la sala';visit.onclick=()=>go(p.state==='published'?'#obra/'+p.id:'#sala');row.append(visit);}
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
      const cleanup=await previewArtwork(holder,a,{visitorLighting:true});if(t!==token){cleanup();return;}dispose=cleanup;artStatus.textContent='';selected=a;video.hidden=false;video.disabled=false;void refreshVote(id,t);
    }catch{if(t===token)artStatus.textContent='No se pudo mostrar la obra de forma segura.';}
  }
  exhibition.onchange=()=>void load(false);
  get('museum-refresh').onclick=()=>{void load(false);if(mineRequested)void mine();};
  more.onclick=()=>void load(true);get('museum-mine-button').onclick=()=>void mine();
  get('museum-art-back').onclick=()=>go('#museo');
  get('museum-share').onclick=async()=>{const t=token;try{await navigator.clipboard.writeText(location.href);if(t===token)artStatus.textContent='Enlace copiado.';}catch{if(t===token)artStatus.textContent='Copia la dirección de esta página para compartir.';}};
  return {leave,render(page:'museum'|'artwork',id?:string){leave();mode=page;if(mode==='museum'){exhibition.value='recent';theme.value='auto';collectionSign.hidden=true;items=[];roomIndex=0;grid.replaceChildren();own.replaceChildren();more.hidden=true;void load(false);if(roomHost.isConnected&&identity()?.roomId)void mine();}else void detail(id??'');}};
}
