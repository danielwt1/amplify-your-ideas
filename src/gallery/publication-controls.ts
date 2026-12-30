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
  const preview=document.createElement('div');preview.className='publication-preview';preview.hidden=true;
  const title=document.createElement('label');title.textContent='Título de la obra';
  const input=document.createElement('input');input.maxLength=80;input.placeholder='Nombre de la obra';title.append(input);
  const storyLabel=document.createElement('label');storyLabel.textContent='Historia o dedicatoria (opcional)';
  const story=document.createElement('input');story.maxLength=500;story.placeholder='¿Qué significa esta obra para ustedes?';storyLabel.append(story);
  const presentationLabel=document.createElement('label');presentationLabel.textContent='Presentación pública';
  const presentation=document.createElement('select');for(const value of presentations){const option=document.createElement('option');option.value=value;option.textContent=presentationLabels[value];presentation.append(option);}presentationLabel.append(presentation);
  const button=(label:string)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.className='game-room-secondary';return b;};
  const finalize=button('Finalizar y publicar'),propose=button('Proponer con detalles'),refresh=button('Actualizar estado'),consent=button('Dar mi consentimiento'),withdraw=button('Retirar propuesta u obra');
  const link=document.createElement('a');link.textContent='Ver mi obra pública';link.hidden=true;
  const museumLink=document.createElement('a');museumLink.textContent='Abrir museo';museumLink.href='#museo';museumLink.hidden=true;
  panel.append(heading,message,preview,title,storyLabel,presentationLabel,finalize,propose,refresh,consent,withdraw,link,museumLink);
  let current:LobbyRoom|undefined,draft:PublicationDraftArtifact|undefined,proposal:Publication|null|undefined,scope='',generation=0,busy=false,seen='',dispose=()=>{};
  const identity=()=>({roomId:current?.id,secret:secret()});
  function draw(){
    const p=proposal;title.hidden=storyLabel.hidden=presentationLabel.hidden=propose.hidden=Boolean(p)||!current?.isHost||!draft||p===undefined;
    finalize.hidden=propose.hidden||current?.mode!=='sculpture';finalize.disabled=busy;
    consent.hidden=!p||p.state!=='pending'||p.myApproval;consent.disabled=busy||!p||seen!==p.digest;
    withdraw.hidden=!p||p.state==='withdrawn';withdraw.disabled=busy;
    link.hidden=museumLink.hidden=p?.state!=='published';if(p)link.href='#obra/'+p.id;
    propose.disabled=busy;refresh.disabled=busy;
    if(p)message.textContent=p.state==='withdrawn'?'Esta propuesta fue retirada.':p.state==='published'?'¡Publicada! Ya aparece en Obras recientes del museo.':`«${p.title}» · ${p.approved}/${p.required} participantes aprobaron. ${p.myApproval?'Ya diste tu consentimiento. Esperando a los demás autores.':'Revisa la obra exacta y aprueba también si eres anfitrión.'} Todavía no es pública.`;
    else if(proposal===null)message.textContent=current?.isHost?draft?'Finaliza y publica con un título automático. Si algún autor no autorizó al entregar, podrá aprobar ahora. También puedes proponer una presentación personalizada.':'Genera el resultado conjunto para poder proponerlo.':'Esperando la propuesta del anfitrión. Actualiza para revisar la pieza.';
  }
  async function show(p:Publication|null,t:number){
    if(t!==generation)return;proposal=p;draw();
    if(!p||p.state==='withdrawn'){dispose();preview.hidden=true;seen='';return;}
    if(seen===p.digest)return;
    dispose();preview.replaceChildren();preview.hidden=false;
    const holder=document.createElement('div');holder.className='publication-artifact';
    const thumb=document.createElement('img');thumb.alt='Miniatura pública de la propuesta';thumb.className='publication-thumbnail';
    const thumbLabel=document.createElement('p');thumbLabel.textContent='Miniatura pública';
    const credits=document.createElement('p');credits.textContent='Autores públicos: '+p.authors.map(a=>a.name).join(' · ');
    const dedication=document.createElement('p');dedication.className='museum-story';dedication.textContent=p.story??'';dedication.hidden=!p.story;
    const layout=document.createElement('p');layout.textContent='Presentación: '+presentationLabels[p.presentation??'studio'];
    preview.replaceChildren(holder,thumbLabel,thumb,credits,dedication,layout);
    try{thumb.src=pngUrl(p.thumbnail,128);await thumb.decode();if(thumb.naturalWidth!==128||thumb.naturalHeight!==128)throw Error('Miniatura inválida');const cleanup=await previewArtwork(holder,p);if(t!==generation||proposal?.digest!==p.digest){cleanup();return;}dispose=cleanup;seen=p.digest;draw();}
    catch{if(t===generation){seen='';message.textContent='No se pudo verificar la obra; no puedes aprobarla.';}}
  }
  async function action(task:()=>Promise<Publication|null>){
    if(busy||!current)return;const t=generation;busy=true;draw();
    try{await show(await task(),t);}
    catch(e){if(t===generation)message.textContent=e instanceof Error?e.message:'No se pudo completar la operación.';}
    finally{if(t===generation){busy=false;const last=message.textContent;draw();message.textContent=last;}}
  }
  refresh.onclick=()=>void action(()=>api.status(identity(),current!.round));
  finalize.onclick=()=>{if(!draft||draft.kind!=='sculpture'||!confirm('¿Finalizar esta escultura conjunta y publicar la obra con los apodos de los autores que dieron permiso? Los autores sin autorización deberán aprobarla.'))return;void action(()=>api.finalize(identity(),current!.round,encodeArtifact(draft!,'studio')));};
  propose.onclick=()=>{if(!draft||!input.value.trim())return;void action(()=>api.propose(identity(),current!.round,input.value.trim(),encodeArtifact(draft!,presentation.value as Presentation),story.value.trim(),presentation.value as Presentation));};
  consent.onclick=()=>{if(proposal&&seen===proposal.digest&&confirm('¿Aceptas publicar esta obra, su historia y los nombres de sus autores?'))void action(()=>api.consent(identity(),proposal!));};
  withdraw.onclick=()=>{if(proposal&&confirm('Retirar oculta definitivamente esta propuesta u obra del museo. ¿Continuar?'))void action(()=>api.withdraw(identity(),proposal!));};
  // A proposal may become public from another tab/participant. Poll without
  // repeating the expensive artifact preview when its immutable digest matches.
  window.setInterval(()=>{if(location.hash==='#sala'&&!document.hidden&&!panel.hidden&&current&&current.phase==='revealed'&&!busy&&(!proposal||proposal.state==='pending'))void action(()=>api.status(identity(),current!.round));},4000);
  window.addEventListener('hashchange',()=>{if(location.hash!=='#sala'){generation++;scope='';busy=false;dispose();panel.hidden=true;preview.replaceChildren();seen='';proposal=undefined;current=undefined;draft=undefined;}});
  return (room:LobbyRoom,artifact?:PublicationDraftArtifact)=>{
    if(location.hash!=='#sala')return;
    const key=room.id+':'+room.round+':'+room.phase;
    current=room;draft=artifact;
    if(key!==scope){
      generation++;scope=key;busy=false;seen='';proposal=undefined;dispose();preview.hidden=true;input.value=room.mode==='sculpture'?'Escultura colectiva · Ronda '+room.round:'';story.value='';presentation.value='studio';
      panel.hidden=room.phase!=='revealed';if(panel.hidden)return;
      document.getElementById(room.mode==='painting'?'game-online-paint':'game-online-sculpt')?.append(panel);
      message.textContent='Consultando propuesta…';draw();void action(()=>api.status(identity(),room.round));
    }else if(!panel.hidden&&proposal===null){const canPropose=Boolean(room.isHost&&draft);if(propose.hidden===canPropose)draw();}
  };
}
