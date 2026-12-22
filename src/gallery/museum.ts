import type { Rpc } from '../rooms/amplify-lobby.ts';
import { publicationClient,isArtworkId,type PublicationIdentity,type Artwork } from './publication-client.ts';
import { pngUrl } from './artifacts.ts';
import { previewArtwork } from './artwork-preview.ts';
export function mountMuseum(rpc:Rpc|undefined,identity:()=>PublicationIdentity|undefined,go:(hash:string)=>void) {
  const get=(id:string)=>document.getElementById(id)!;
  const grid=get('museum-grid'),status=get('museum-status'),more=get('museum-more') as HTMLButtonElement;
  const own=get('museum-mine'),art=get('museum-artifact'),artStatus=get('museum-art-status');
  const api=rpc?publicationClient(rpc):undefined;
  let token=0,next:string|null=null,dispose=()=>{},mode:'museum'|'artwork'|undefined,loading=false;
  const authors=(a:Artwork)=>a.authors.map(x=>x.name).join(' · ');
  function leave(){token++;mode=undefined;dispose();art.replaceChildren();loading=false;}
  function card(a:Artwork){
    const button=document.createElement('button');button.className='museum-card';button.type='button';
    const img=document.createElement('img');img.alt='';img.loading='lazy';
    try{img.src=pngUrl(a.thumbnail,128);}catch{img.hidden=true;}
    const title=document.createElement('strong');title.textContent=a.title;
    const credit=document.createElement('small');credit.textContent=authors(a);
    button.append(img,title,credit);button.onclick=()=>go('#obra/'+a.id);return button;
  }
  async function load(append:boolean){
    if(!api){status.textContent='El museo necesita una conexión a Amplify.';return;}
    if(loading)return;loading=true;more.disabled=true;const t=token;status.textContent='Cargando obras…';
    try{const data=await api.list(append?next:null);if(t!==token)return;
      if(!append)grid.replaceChildren();grid.append(...data.items.map(card));next=data.next;more.hidden=!next;
      status.textContent=grid.children.length?'':'Aún no hay obras públicas. Crea una partida y publica tu primera obra.';
    }catch{if(t===token)status.textContent='No se pudo cargar el museo. Intenta actualizar.';}
    finally{if(t===token){loading=false;more.disabled=false;}}
  }
  async function mine(){
    const id=identity();if(!api||!id?.roomId){own.textContent='No hay una sala activa en este dispositivo.';return;}
    const t=token;own.textContent='Cargando tus publicaciones…';
    try{const items=await api.mine(id);if(t!==token)return;own.replaceChildren();if(!items.length)own.textContent='Esta sala no tiene propuestas.';
      for(const p of items){
        const row=document.createElement('div');row.className='museum-mine-row';
        const label=document.createElement('span');label.textContent=p.title+' · '+({pending:'Pendiente',published:'Pública',withdrawn:'Retirada'})[p.state];row.append(label);
        if(p.state!=='withdrawn'){const b=document.createElement('button');b.textContent='Retirar';b.type='button';b.onclick=async()=>{if(!confirm('¿Retirar definitivamente esta obra?'))return;b.disabled=true;try{await api.withdraw(id,p);if(t===token){void mine();void load(false);}}catch{if(t===token){b.disabled=false;label.textContent='No se pudo retirar. Intenta de nuevo.';}}};row.append(b);}
        own.append(row);
      }
    }catch{if(t===token)own.textContent='No se pudieron cargar tus publicaciones.';}
  }
  async function detail(id:string){
    const t=token;get('museum-art-title').textContent='Obra';get('museum-art-authors').textContent='';artStatus.textContent='Cargando…';
    if(!api||!isArtworkId(id)){artStatus.textContent='Obra no disponible.';return;}
    try{const a=await api.get(id);if(t!==token)return;if(!a){artStatus.textContent='Esta obra no existe o fue retirada.';return;}
      get('museum-art-title').textContent=a.title;get('museum-art-authors').textContent=authors(a);
      const holder=document.createElement('div');holder.className='publication-artifact';art.replaceChildren(holder);
      const cleanup=await previewArtwork(holder,a);if(t!==token){cleanup();return;}dispose=cleanup;artStatus.textContent='';
    }catch{if(t===token)artStatus.textContent='No se pudo mostrar la obra de forma segura.';}
  }
  get('museum-refresh').onclick=()=>void load(false);
  more.onclick=()=>void load(true);get('museum-mine-button').onclick=()=>void mine();
  get('museum-art-back').onclick=()=>go('#museo');
  get('museum-share').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);artStatus.textContent='Enlace copiado.';}catch{artStatus.textContent='Copia la dirección de esta página para compartir.';}};
  return {leave,render(page:'museum'|'artwork',id?:string){leave();mode=page;if(mode==='museum'){grid.replaceChildren();own.replaceChildren();more.hidden=true;void load(false);}else void detail(id??'');}};
}
