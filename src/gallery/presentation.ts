/** Presentation only: never changes the stored pixels, geometry or STL. */
export const presentations = ['studio','dramatic','gallery'] as const;
export type Presentation = typeof presentations[number];
export const validPresentation=(v:unknown):v is Presentation=>presentations.some(p=>p===v);
export const presentationLabels:Record<Presentation,string>={studio:'Estudio',dramatic:'Contraste',gallery:'Galería'};
export const presentationStyle=(preset:Presentation='studio')=>({
  studio:{background:'#202a2a',material:0xd3b088,ambient:2.5,key:3,direction:[2,3,4] as const,shade:.55},
  dramatic:{background:'#19151c',material:0xb88957,ambient:1.2,key:4,direction:[-3,2,1] as const,shade:.25},
  gallery:{background:'#494a4c',material:0xe3e3dd,ambient:3,key:2,direction:[2,4,3] as const,shade:.7},
})[preset];
