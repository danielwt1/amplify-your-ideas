import {presentations,presentationLabels,type Presentation} from './presentation.ts';
import type { LobbyRoom,Rpc } from '../rooms/amplify-lobby.ts';
import { type PublicationDraftArtifact,encodeArtifact,pngUrl } from './artifacts.ts';
import { publicationClient,type Publication } from './publication-client.ts';
import { previewArtwork } from './artwork-preview.ts';
export type { PublicationDraftArtifact } from './artifacts.ts';

export function mountPublicationControls(rpc:Rpc,secret:()=>string|undefined){
  const api=publicationClient(rpc),panel=document.createElement('section');panel.className='publication-panel';panel.hidden=true;
  const heading=document.createElement('h2');heading.textContent='Publicar en el museo';
  const message=document.createElement('p');message.setAttribute('role','status');
  const errorMessage=document.createElement('p');errorMessage.setAttribute('role','alert');errorMessage.hidden=true;
  const preview=document.createElement('div');preview.className='publication-preview';preview.hidden=true;
  const title=document.createElement('label');title.textContent='Título de la obra';
  const input=document.createElement('input');input.maxLength=80;input.placeholder='Nombre de la obra';title.append(input);
  const storyLabel=document.createElement('label');storyLabel.textContent='Historia o dedicatoria (opcional)';
  const story=document.createElement('input');story.maxLength=500;story.placeholder='¿Qué significa esta obra para ustedes?';storyLabel.append(story);
  const presentationLabel=document.createElement('label');presentationLabel.textContent='Presentación pública';
  const presentation=document.createElement('select');for(const value of presentations){const option=document.createElement('option');option.value=value;option.textContent=presentationLabels[value];presentation.append(option);}presentationLabel.append(presentation);
  const button=(label:string)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.className='game-room-secondary';return b;};
  const finalize=button('Publicar en el museo'),propose=button('Proponer obra'),complete=button('Completar publicación'),refresh=button('Actualizar estado'),consent=button('Dar mi consentimiento'),withdraw=button('Retirar propuesta u obra');
  const link=document.createElement('a');link.textContent='Ver mi obra pública';link.hidden=true;
  const museumLink=document.createElement('a');museumLink.textContent='Abrir museo';museumLink.href='#museo';museumLink.hidden=true;
  panel.append(heading,message,errorMessage,preview,title,storyLabel,presentationLabel,finalize,propose,complete,refresh,consent,withdraw,link,museumLink);
  let current:LobbyRoom|undefined,draft:PublicationDraftArtifact|undefined,proposal:Publication|null|undefined,scope='',generation=0,actionEpoch=0,previewEpoch=0,busy=false,polling=false,operationError='',seen='',dispose=()=>{};
  const identity=()=>({roomId:current?.id,secret:secret()});
  function draw(){
    errorMessage.textContent=operationError;errorMessage.hidden=!operationError;
    const p=proposal;title.hidden=storyLabel.hidden=presentationLabel.hidden=propose.hidden=Boolean(p)||!current?.isHost||!draft||p===undefined;
    finalize.hidden=propose.hidden||current?.mode!=='sculpture';finalize.disabled=busy;
    propose.hidden=propose.hidden||current?.mode==='sculpture';
    complete.hidden=!p||p.state!=='pending'||!current?.isHost||current.mode!=='sculpture';complete.disabled=busy||!p||seen!==p.digest;
    consent.hidden=!p||p.state!=='pending'||p.myApproval;consent.disabled=busy||!p||seen!==p.digest;
    withdraw.hidden=!p||p.state==='withdrawn';withdraw.disabled=busy;
    link.hidden=museumLink.hidden=p?.state!=='published';if(p)link.href='#obra/'+p.id;
    propose.disabled=busy;refresh.disabled=busy;
    if(p)message.textContent=p.state==='withdrawn'?'Esta propuesta fue retirada.':p.state==='published'?'¡Publicada! Ya aparece en Obras recientes del museo.':`«${p.title}» · ${p.approved}/${p.required} participantes aprobaron. ${p.myApproval?'Ya diste tu consentimiento. Esperando a los demás autores.':'Revisa la obra exacta y aprueba también si eres anfitrión.'} Todavía no es pública.`;
    else if(proposal===null)message.textContent=current?.isHost?draft?'Publica la obra con estos detalles. Si el servidor admite permisos de entrega pública, se tendrán en cuenta; de lo contrario cada autor deberá aprobar la propuesta. Una dedicatoria nueva necesita revisión.':'Genera el resultado conjunto para poder proponerlo.':'Esperando la propuesta del anfitrión. Actualiza para revisar la pieza.';
  }
  async function show(p:Publication|null,t:number){
    if(t!==generation)return;proposal=p;draw();
    if(!p||p.state==='withdrawn'){previewEpoch++;dispose();dispose=()=>{};preview.hidden=true;seen='';return;}
    if(seen===p.digest)return;
    // A manual refresh may supersede a polling preview even when both
    // responses describe the same immutable digest. Only the latest preview
    // may enable consent, report a decoding failure or retain GPU resources.
    const revision=++previewEpoch;
    dispose();dispose=()=>{};seen='';preview.replaceChildren();preview.hidden=false;
    const holder=document.createElement('div');holder.className='publication-artifact';
    const thumb=document.createElement('img');thumb.alt='Miniatura pública de la propuesta';thumb.className='publication-thumbnail';
    const thumbLabel=document.createElement('p');thumbLabel.textContent='Miniatura pública';
    const credits=document.createElement('p');credits.textContent='Autores públicos: '+p.authors.map(a=>a.name).join(' · ');
    const dedication=document.createElement('p');dedication.className='museum-story';dedication.textContent=p.story??'';dedication.hidden=!p.story;
    const layout=document.createElement('p');layout.textContent='Presentación: '+presentationLabels[p.presentation??'studio'];
    preview.replaceChildren(holder,thumbLabel,thumb,credits,dedication,layout);
    try{thumb.src=pngUrl(p.thumbnail,128);await thumb.decode();if(t!==generation||revision!==previewEpoch)return;if(thumb.naturalWidth!==128||thumb.naturalHeight!==128)throw Error('Miniatura inválida');const cleanup=await previewArtwork(holder,p);if(t!==generation||revision!==previewEpoch||proposal?.digest!==p.digest){cleanup();return;}dispose=cleanup;seen=p.digest;draw();}
    catch{if(t===generation&&revision===previewEpoch){seen='';operationError=p.state==='published'?'La obra está publicada, pero no se pudo abrir la vista previa en este dispositivo.':'No se pudo verificar la obra; actualiza para volver a intentar la vista previa.';draw();}}
  }
  async function action(task:()=>Promise<Publication|null>){
    if(busy||!current)return;const t=generation;actionEpoch++;operationError='';busy=true;draw();
    try{await show(await task(),t);}
    catch(e){if(t===generation)operationError=e instanceof Error?e.message:'No se pudo completar la operación.';}
    finally{if(t===generation){busy=false;const last=message.textContent;draw();message.textContent=last;}}
  }
  refresh.onclick=()=>void action(()=>api.status(identity(),current!.round));
  finalize.onclick=()=>{
    if(!draft||draft.kind!=='sculpture')return;
    const name=input.value.trim()||'Escultura colectiva · Ronda '+current!.round;
    const dedication=story.value.trim(),preset=presentation.value as Presentation;
    const snapshot=draft;
    if(!confirm('¿Publicar esta escultura y los apodos de sus autores? Si falta permiso o añadiste una dedicatoria, los demás deberán aprobarla.'))return;
    void action(()=>api.publishSculpture(identity(),current!.round,name,encodeArtifact(snapshot,preset),dedication,preset));
  };
  complete.onclick=()=>{if(proposal&&seen===proposal.digest&&confirm('¿Completar la publicación de esta propuesta?'))void action(()=>api.complete(identity(),proposal!));};
  propose.onclick=()=>{if(!draft||!input.value.trim())return;void action(()=>api.propose(identity(),current!.round,input.value.trim(),encodeArtifact(draft!,presentation.value as Presentation),story.value.trim(),presentation.value as Presentation));};
  consent.onclick=()=>{if(proposal&&seen===proposal.digest&&confirm('¿Aceptas publicar esta obra, su historia y los nombres de sus autores?'))void action(()=>api.consent(identity(),proposal!));};
  withdraw.onclick=()=>{if(proposal&&confirm('Retirar oculta definitivamente esta propuesta u obra del museo. ¿Continuar?'))void action(()=>api.withdraw(identity(),proposal!));};
  // A proposal may become public from another tab/participant. Poll without
  // repeating the expensive artifact preview when its immutable digest matches.
  window.setInterval(async()=>{
    if(location.hash!=='#sala'||document.hidden||panel.hidden||!current||current.phase!=='revealed'||busy||polling||(proposal&&proposal.state!=='pending'))return;
    const t=generation,epoch=actionEpoch,round=current.round,id=identity();polling=true;
    try{const next=await api.status(id,round);if(t===generation&&epoch===actionEpoch&&!busy&&(!proposal||next?.id===proposal.id))await show(next,t);}
    catch{/* Status polling must not overwrite a manual publication error. */}
    finally{polling=false;}
  },4000);
  window.addEventListener('hashchange',()=>{if(location.hash!=='#sala'){generation++;scope='';busy=false;operationError='';dispose();panel.hidden=true;preview.replaceChildren();seen='';proposal=undefined;current=undefined;draft=undefined;}});
  return (room:LobbyRoom,artifact?:PublicationDraftArtifact)=>{
    if(location.hash!=='#sala')return;
    const key=room.id+':'+room.round+':'+room.phase;
    current=room;draft=artifact;
    if(key!==scope){
      generation++;scope=key;busy=false;operationError='';seen='';proposal=undefined;dispose();preview.hidden=true;input.value=room.mode==='sculpture'?'Escultura colectiva · Ronda '+room.round:'';story.value='';presentation.value='studio';
      panel.hidden=room.phase!=='revealed';if(panel.hidden)return;
      document.getElementById(room.mode==='painting'?'game-online-paint':'game-online-sculpt')?.append(panel);
      message.textContent='Consultando propuesta…';draw();void action(()=>api.status(identity(),room.round));
    }else if(!panel.hidden&&proposal===null){const canPropose=Boolean(room.isHost&&draft);if((room.mode==='sculpture'?finalize.hidden:propose.hidden)===canPropose)draw();}
  };
}
