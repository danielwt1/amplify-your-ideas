const key='shadowverse-base-shortcuts-v1';
export function recentBase(previous:readonly string[],id:string,allowed:ReadonlySet<string>){
  return [...new Set([id,...previous])].filter(item=>allowed.has(item)).slice(0,4);
}
export function mountSculptBaseShortcuts(root:HTMLElement){
  const sources=[...root.querySelectorAll<HTMLButtonElement>('.primitive-grid button')];
  const byId=new Map(sources.map(b=>[b.dataset.shape?'shape:'+b.dataset.shape:b.dataset.template?'template:'+b.dataset.template:'free-clay',b]));
  const allowed=new Set(byId.keys());
  const panel=root.querySelector<HTMLElement>('#base-shortcuts')!;
  const recentRow=panel.querySelector<HTMLElement>('[data-quick-bases=recent]')!;
  const favoriteRow=panel.querySelector<HTMLElement>('[data-quick-bases=favorites]')!;
  const picker=panel.querySelector<HTMLSelectElement>('select')!,toggle=panel.querySelector<HTMLButtonElement>('#base-favorite-toggle')!;
  let recents:string[]=[],favorites:string[]=[];
  try{
    const saved=JSON.parse(localStorage.getItem(key)??'{}');
    const valid=(value:unknown)=>Array.isArray(value)?[...new Set(value.filter((id):id is string=>typeof id==='string'&&allowed.has(id)))].slice(0,4):[];
    recents=valid(saved.recent);favorites=valid(saved.favorites);
  }catch{/* preferences optional */}
  for(const [id,b] of byId)picker.add(new Option(b.textContent?.trim()??id,id));
  const save=()=>{try{localStorage.setItem(key,JSON.stringify({recent:recents,favorites}));}catch{/* preferences optional */}};
  function row(host:HTMLElement,items:string[]){
    host.replaceChildren();host.hidden=!items.length;
    for(const id of items){
      const source=byId.get(id)!;
      const b=document.createElement('button');b.type='button';b.textContent=source.textContent?.trim()??id;
      b.onclick=()=>{if(!source.disabled)source.click();};host.append(b);
    }
  }
  function refresh(){
    row(recentRow,recents);row(favoriteRow,favorites);
    const active=favorites.includes(picker.value);
    toggle.textContent=active?'Quitar favorito':'Añadir favorito';
    toggle.setAttribute('aria-pressed',String(active));
    toggle.disabled=!active&&favorites.length>=4;
    for(const el of [recentRow,favoriteRow])if(el.parentElement)el.parentElement.hidden=Boolean(el.hidden);
  }
  picker.onchange=refresh;
  toggle.onclick=()=>{const id=picker.value;if(!allowed.has(id))return;
    if(favorites.includes(id))favorites=favorites.filter(item=>item!==id);
    else if(favorites.length<4)favorites=[...favorites,id];
    save();refresh();
  };
  for(const [id,b] of byId)b.addEventListener('click',()=>{if(b.disabled)return;recents=recentBase(recents,id,allowed);save();refresh();});
  refresh();
}
