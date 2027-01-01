import { placedRoundPieces, placementLimit, type RoundPlacement } from './manual-placement-pose.ts';
import type { mountViewer } from '../viewer.ts';
import type { LobbyRoom, SculptureContribution, SharedPlacement } from './amplify-lobby.ts';
import type { SculptRoundResult } from './sculpt-round-composition.ts';
import { stlOf,type Surface } from '../mesh.ts';
import { inspectPrint } from '../print-check.ts';
import {mountSurfaceRaster} from '../gallery/surface-raster.ts';

/** A real room's revealed sculptures. This viewer never mutates the submitted projects. */
export function mountSculptureRound(resultForRoom: () => Promise<SculptureContribution[]>,artifactChanged:(room:LobbyRoom,artifact?:{kind:'sculpture';surface:Surface})=>void, sharedApi:{get:(room:LobbyRoom)=>Promise<SharedPlacement>;put:(room:LobbyRoom,expected:number,positions:RoundPlacement[]|null)=>Promise<SharedPlacement>}) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById('game-online-sculpt-' + id) as T;
  const title = get('title'), status = get('status'), players = get('players');
  const mix = get<HTMLButtonElement>('mix'), retry = get<HTMLButtonElement>('retry');
  const gallery = get('gallery'), host = get('viewer'), choices = get('views');
  const exportButton = get<HTMLButtonElement>('export'), originalButton = get<HTMLButtonElement>('original');
  const camera = get('camera');
  const compare=document.createElement('div');compare.className='sculpt-reveal-comparison';compare.hidden=true;host.after(compare);
  const raster=document.createElement('div');raster.className='sculpt-reveal-raster';raster.hidden=true;host.after(raster);
  let disposeRaster=()=>{};
  const clearRaster=()=>{disposeRaster();disposeRaster=()=>{};raster.hidden=true;};
  const adjust=get<HTMLButtonElement>('adjust'), panel=get('placement'), offsets=get('offsets');
  const fuse=get<HTMLButtonElement>('manual-fuse'), reset=get<HTMLButtonElement>('manual-reset'), auto=get<HTMLButtonElement>('auto');
  const save=document.createElement('button'),setAutomatic=document.createElement('button');
  save.type=setAutomatic.type='button';save.textContent='Guardar encaje para la sala';
  setAutomatic.textContent='Compartir fusión automática';fuse.after(save,setAutomatic);
  auto.textContent='Cancelar ajustes';
  let shared:SharedPlacement|undefined,confirmed:SculptRoundResult|undefined;
  let checkedRevision=-1,canEdit=false;
  let manual=false, placement:RoundPlacement[]|undefined, previewing=false;
  let contributionsCache:SculptureContribution[]|undefined, automatic:SculptRoundResult|undefined;
  let previewRevision=0;
  let viewer: ReturnType<typeof mountViewer> | undefined;
  let viewerPending:Promise<ReturnType<typeof mountViewer>>|undefined;
  let renderRevision=0;
  function getViewer(){
    if(viewer)return Promise.resolve(viewer);
    return viewerPending??=(import('../viewer.ts').then(module=>viewer=module.mountViewer(host,()=>{},()=>{})).finally(()=>{viewerPending=undefined;}));
  }
  let activeRound = '';
  let room: LobbyRoom | undefined;
  let result: SculptRoundResult | undefined;
  let selected = -1; // -1 is the real fused surface, never an arrangement of multiple meshes
  let loading = false;
  let failure = '';
  let cancelWorker: (() => void) | undefined;
  let revealError = '';

  function drawReveal() {
    const allDelivered = room?.phase === 'revealed';
    gallery.hidden = !allDelivered || !result || (!result.surface && !result.originals.length);
    mix.hidden = !allDelivered || Boolean(result) || Boolean(failure);
    mix.disabled = loading;
    retry.hidden = !allDelivered || !failure;
    retry.disabled = loading;
    if (!allDelivered) {
      title.textContent = 'Tu escultura está entregada';
      status.textContent = 'Esperando a los demás.';
    } else {
      title.textContent = result ? 'Revelación' : 'Esculturas listas';
      status.textContent = loading ? 'Fusionando los aportes sellados…'
        : failure || result?.error || revealError || (result ? result.method==='integrated'?'Obra integrada · una sola superficie con transición entre los aportes.':'Encaje directo manual · consulta también los originales.' : 'Todos entregaron. Ya puedes fusionar.');
    }
    get<HTMLButtonElement>('present').disabled=selected!==-1||!result?.surface||previewing;
    adjust.hidden=manual||!result?.placementDefaults||!canEdit||!shared;
    save.hidden=!manual||!canEdit||previewing||!result?.surface;
    save.disabled=loading;
    setAutomatic.hidden=!manual||!canEdit||!shared?.positions||!automatic?.surface;
    setAutomatic.disabled=loading;
    adjust.disabled=loading;
    adjust.setAttribute('aria-expanded',String(manual));
    panel.hidden=!manual;
    fuse.disabled=reset.disabled=auto.disabled=loading;
    for(const control of offsets.querySelectorAll('input'))control.disabled=loading;
    if(manual&&!loading)status.textContent=failure||result?.error||revealError||(previewing?'Montaje sin fusionar. Ajusta los aportes y confirma la unión.':'Encaje válido. Guarda los ajustes para que toda la sala vea la misma obra.');
    if(!manual&&!loading&&!failure&&!revealError&&shared?.positions&&result?.surface)status.textContent='Encaje compartido · versión '+shared.version;
    exportButton.hidden = Boolean(failure) || loading || manual || previewing || !result?.surface || selected !== -1;
    originalButton.hidden = selected < 0 || !result?.originals[selected];
    if(room)artifactChanged(room,!failure&&!loading&&!manual&&!previewing&&result?.surface?{kind:'sculpture',surface:result.surface}:undefined);
  }

  async function renderSelected(key: string) {
    const revision=++renderRevision;clearRaster();
    if(previewing&&selected===-2){await renderPlacement(key);return;}
    const snapshot = result;
    if (!snapshot || key !== activeRound) return;
    drawReveal(); // WebGL canvas must be visible when it receives its first size.
    try {
      host.hidden=false;compare.hidden=true;
      const activeViewer=await getViewer();
      if (key !== activeRound || revision!==renderRevision || snapshot !== result || previewing&&selected===-2) return;
      viewer=activeViewer;
      if(selected===-3){
        const cards=snapshot.originals.map((original,index)=>{
          const card=document.createElement('figure'),label=document.createElement('figcaption'),canvas=document.createElement('canvas');
          label.textContent=original.slot+' · '+original.name;canvas.setAttribute('aria-label','Vista de '+original.name);
          viewer!.previewPieces(canvas,original.pieces,index%2?'B':'A');card.append(canvas,label);return card;
        });
        compare.replaceChildren(...cards);compare.hidden=false;host.hidden=true;camera.hidden=true;drawReveal();return;
      }
      if (selected < 0 && snapshot.surface) {
        viewer.showSurface(snapshot.surface, undefined, true);
      } else {
        const original = snapshot.originals[selected];
        if (!original) return;
        viewer.update({ entries: original.pieces.map(piece => ({ participant: 'A', piece, offset: 0 })),
          selected: null, combined: true, tool: 'orbit', radius: .3 });
      }
      viewer.frame();
      revealError = '';
      camera.hidden = false;
    } catch {
      if(key!==activeRound||revision!==renderRevision||snapshot!==result)return;
      camera.hidden = true;host.hidden=true;compare.hidden=true;
      revealError = 'No se pudo abrir este visor 3D. Puedes descargar la geometría validada o guardar los originales disponibles.';
      // Only the actual validated joint surface can be shown as the result.
      // An invalid/manual montage never gets a misleading fallback image.
      if(selected===-1&&snapshot.surface&&!previewing){
        try{
          disposeRaster=mountSurfaceRaster(raster,snapshot.surface,'studio',()=>void renderSelected(key));
          raster.hidden=false;
          revealError='Vista alternativa · puedes girar la escultura y descargar su STL validado.';
        }catch{/* preserve download / original recovery if 2D is unavailable too */}
      }
    }
    drawReveal();
  }

  function showChoices(key: string) {
    if (!result) return;
    const buttons: { name:string; index:number }[] = [
      ...(result.surface&&!previewing ? [{name: 'Obra conjunta', index:-1}] : []),
      ...(previewing ? [{name:'Montaje sin fusionar',index:-2}] : []),
      ...(result.originals.length>1?[{name:'Comparar aportes',index:-3}]:[]),
      ...result.originals.map((art,index)=>({name: art.slot + ' · ' + art.name,index})),
    ];
    selected = buttons[0]?.index ?? -1;
    choices.replaceChildren(...buttons.map(choice=>{
      const node = document.createElement('button');
      node.type='button';
      node.textContent=choice.name;
      node.setAttribute('aria-pressed',String(choice.index===selected));
      node.onclick=()=>{
        if (key!==activeRound) return;
        selected=choice.index;
        for (const button of choices.children) button.setAttribute('aria-pressed',String(button===node));
        void renderSelected(key);
      };
      return node;
    }));
    drawReveal();
    if (buttons.length) void renderSelected(key);
  }

  function runComposition(contributions:SculptureContribution[], slots:LobbyRoom['me'][],placement?:RoundPlacement[]):Promise<SculptRoundResult> {
    return new Promise((resolve,reject)=>{
      const worker=new Worker(new URL('./sculpt-round-worker.ts',import.meta.url),{type:'module'});
      const close=()=>{
        clearTimeout(timer);
        worker.terminate();
        cancelWorker=undefined;
      };
      const timer=window.setTimeout(()=>{
        close();reject(new Error('La composición excedió el tiempo de cálculo. Puedes reintentar.'));
      },60_000);
      cancelWorker=()=>{close();reject(new Error('La ronda cambió.'));};
      worker.onmessage=(event:MessageEvent<{result?:SculptRoundResult;error?:string}>)=>{
        close();
        if(event.data.result) resolve(event.data.result);
        else reject(new Error(event.data.error || 'No se pudo componer.'));
      };
      worker.onerror=()=>{close();reject(new Error('El cálculo 3D falló. Puedes reintentar.'));};
      worker.onmessageerror=()=>{close();reject(new Error('No se pudo recibir la geometría.'));};
      worker.postMessage({contributions,slots,placement});
    });
  }

  async function showResult() {
    if (room?.phase!=='revealed'||loading||result) return;
    const key=activeRound;
    const requestRoom=room;
    const slots=room.players.map(player=>player.slot);
    loading=true;failure='';revealError='';drawReveal();
    try {
      const contributions=await resultForRoom();
      if (key!==activeRound) return;
      contributionsCache=contributions;
      const snapshot=await sharedApi.get(requestRoom);
      if(key!==activeRound)return;
      const next=await runComposition(contributions, slots);
      if (key!==activeRound) return;
      automatic=next;
      const composed=snapshot.positions?await runComposition(contributions,slots,snapshot.positions):next;
      if(key!==activeRound)return;
      shared=snapshot;checkedRevision=requestRoom.revision;result=confirmed=composed;
      showChoices(key);
    } catch(error) {
      if (key!==activeRound) return;
      failure=error instanceof Error ? error.message : 'No se pudieron recuperar los aportes.';
    } finally {
      if (key===activeRound) {loading=false;drawReveal();}
    }
  }
  mix.onclick=retry.onclick=()=>{
    if(result&&failure){checkedRevision=-1;void refreshShared();}
    else void showResult();
  };

  async function refreshShared(){
    if(!room||room.phase!=='revealed'||!result||!contributionsCache||loading||checkedRevision===room.revision)return;
    const requestRoom=room,key=activeRound,contributions=contributionsCache;
    loading=true;failure='';drawReveal();
    try{
      const snapshot=await sharedApi.get(requestRoom);
      if(key!==activeRound)return;
      if(snapshot.version!==shared?.version){
        const composed=snapshot.positions?await runComposition(contributions,requestRoom.players.map(p=>p.slot),snapshot.positions):automatic;
        if(key!==activeRound)return;
        if(!composed)throw Error('No se pudo recuperar el encaje automático.');
        shared=snapshot;confirmed=result=composed;
        manual=false;previewing=false;placement=undefined;previewRevision++;
        showChoices(key);
      }
      checkedRevision=requestRoom.revision;
    }catch(error){if(key===activeRound)failure=error instanceof Error?error.message:'No se pudo consultar el encaje compartido.';}
    finally{if(key===activeRound){loading=false;drawReveal();}}
  }

  async function publishPlacement(positions:RoundPlacement[]|null){
    if(!room||!canEdit||loading||!manual||!shared||!contributionsCache||
      (positions?!result?.surface||previewing:!automatic?.surface))return;
    const requestRoom=room,key=activeRound,expected=shared.version;
    loading=true;failure='';drawReveal();
    try{
      const snapshot=await sharedApi.put(requestRoom,expected,positions);
      if(key!==activeRound)return;
      const composed=positions?result:automatic;
      if(!composed)throw Error('No se pudo confirmar el encaje.');
      shared=snapshot;confirmed=result=composed;
      manual=false;previewing=false;placement=undefined;previewRevision++;checkedRevision=-1;
      showChoices(key);
    }catch(error){if(key===activeRound){failure=error instanceof Error?error.message:'No se pudo guardar el encaje.';checkedRevision=-1;}}
    finally{if(key===activeRound){loading=false;drawReveal();}}
  }
  save.onclick=()=>{if(placement)void publishPlacement(clonePlacement(placement));};
  setAutomatic.onclick=()=>void publishPlacement(null);

  async function renderPlacement(key:string) {
    const revision=++previewRevision;
    if(!result||!placement||!previewing)return;
    host.hidden=false;compare.hidden=true;
    try{
      const placed=placedRoundPieces(result.originals,placement);
      const activeViewer=await getViewer();
      if(key!==activeRound||revision!==previewRevision||!previewing||selected!==-2)return;
      viewer=activeViewer;
      viewer.update({entries:placed.flatMap(({pieces})=>pieces.map(piece=>({participant:'A' as const,piece,offset:0}))),
        selected:null,combined:true,tool:'orbit',radius:.3});
      viewer.frame();camera.hidden=false;revealError='';
    }catch(error){if(key!==activeRound||revision!==previewRevision||!previewing||selected!==-2)return;revealError=error instanceof Error?error.message:'No se puede mostrar el montaje.';camera.hidden=true;host.hidden=true;}
    drawReveal();
  }
  function clonePlacement(source:RoundPlacement[]):RoundPlacement[]{
    return source.map(p=>({slot:p.slot,offset:[...p.offset]}));
  }
  function drawOffsets(){
    if(!placement||!result)return;
    offsets.replaceChildren(...placement.map((p)=>{
      const field=document.createElement('fieldset');
      const legend=document.createElement('legend');
      legend.textContent=p.slot+' · '+(result?.originals.find(o=>o.slot===p.slot)?.name??'');
      field.append(legend);
      for(const [axis,label] of ['X','Y','Z'].entries()){
        const wrap=document.createElement('label'),input=document.createElement('input');
        input.type='number';input.step='0.05';input.min=String(-placementLimit);input.max=String(placementLimit);
        input.value=String(Math.round(p.offset[axis]*1000)/1000);
        input.setAttribute('aria-label',p.slot+' desplazamiento '+label);
        input.onchange=()=>{
          if(loading||!manual||!placement)return;
          const next=input.valueAsNumber;
          if(!Number.isFinite(next)||Math.abs(next)>placementLimit){input.value=String(p.offset[axis]);return;}
          p.offset[axis]=next;
          previewing=true;
          if(result)result={...result,surface:undefined,error:undefined};
          showChoices(activeRound);
        };
        wrap.append(label,input);field.append(wrap);
      }
      return field;
    }));
  }
  adjust.onclick=()=>{
    if(loading||!canEdit||!automatic?.placementDefaults||!shared)return;
    if(manual)return;
    manual=true;previewing=true;placement=clonePlacement(shared.positions??automatic.placementDefaults);
    result={...automatic,surface:undefined,error:undefined};drawOffsets();showChoices(activeRound);
  };
  reset.onclick=()=>{
    if(loading||!automatic?.placementDefaults)return;
    placement=clonePlacement(automatic.placementDefaults);previewing=true;
    result={...automatic,surface:undefined,error:undefined};drawOffsets();showChoices(activeRound);
  };
  auto.onclick=()=>{
    if(loading||!confirmed)return;
    manual=false;previewing=false;placement=undefined;result=confirmed;previewRevision++;showChoices(activeRound);
  };
  fuse.onclick=async()=>{
    if(loading||!manual||!placement||!contributionsCache||room?.phase!=='revealed')return;
    const key=activeRound;
    loading=true;previewing=true;failure='';revealError='';drawReveal();
    try{
      const next=await runComposition(contributionsCache,room.players.map(p=>p.slot),clonePlacement(placement));
      if(key!==activeRound)return;
      result=next;previewing=!next.surface;showChoices(key);
    }catch(error){
      if(key!==activeRound)return;
      if(result)result={...result,surface:undefined,error:error instanceof Error?error.message:'No se pudo fusionar el montaje.'};
    }finally{if(key===activeRound){loading=false;drawReveal();}}
  };


  function download(blob:Blob,filename:string) {
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=filename;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  exportButton.onclick=()=>{
    if (failure || loading || manual || previewing || !result?.surface || selected!==-1 || room?.phase!=='revealed') return;
    try {
      const report=inspectPrint(result.surface,65);
      if(!report.ok) throw new Error(report.errors.join(' '));
      download(new Blob([stlOf(result.surface,65)],{type:'model/stl'}),'shadowverse-ronda-escultura-65mm.stl');
      status.textContent='STL de 65 mm validado geométricamente. Comprueba espesores y soportes en el laminador.';
    } catch(error) {status.textContent=error instanceof Error ? error.message : 'No se pudo exportar el STL.';}
  };
  originalButton.onclick=()=>{
    const source=result?.originals[selected];
    if(!source || room?.phase!=='revealed') return;
    download(new Blob([source.project],{type:'application/json'}),'shadowverse-aporte-'+source.slot+'.json');
  };
  get('frame').onclick=()=>viewer?.frame();
  get('present').onclick=()=>{if(selected===-1&&result?.surface&&!previewing)viewer?.present();};
  get('front').onclick=()=>viewer?.frame('front');
  get('side').onclick=()=>viewer?.frame('side');

  return (next: LobbyRoom,editable=false) => {
    room=next;canEdit=editable&&next.isHost;
    const key=`shadowverse-sculpt-round:${room.id}:${room.round}:${room.me}`;
    if (key!==activeRound) {
      activeRound=key;renderRevision++;clearRaster();
      cancelWorker?.();
      loading=false;result=undefined;failure='';revealError='';selected=-1;
      shared=undefined;confirmed=undefined;checkedRevision=-1;automatic=undefined;contributionsCache=undefined;manual=false;previewing=false;placement=undefined;previewRevision++;offsets.replaceChildren();
      choices.replaceChildren();camera.hidden=true;host.hidden=false;compare.hidden=true;compare.replaceChildren();
      viewer?.showSurface();
    }
    players.replaceChildren(...room.players.map(player=>{
      const item=document.createElement('li');
      item.dataset.player=player.slot;
      item.textContent=`${player.slot} · ${player.name}${player.slot===room!.me?' (tú)':''} · ${player.ready?'Entregó':'Modelando'}`;
      return item;
    }));
    drawReveal();
    void refreshShared();
  };
}
