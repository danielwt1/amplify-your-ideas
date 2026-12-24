/** Architecture and lighting of the room, not the artwork itself. */
export const museumThemes = ['light','shadow','clay','honors'] as const;
export type MuseumTheme=typeof museumThemes[number];
const palettes={
 light:{name:'Galería de luz',background:'#ddd9d0',floor:'#a49d90',wall:'#f2e9d9',trim:'#796e60',metal:'#bba071',plinth:'#e6d9c2',ambient:2.8,key:2.3,light:'#fff4df'},
 shadow:{name:'Sala de sombras',background:'#252527',floor:'#45464a',wall:'#37383d',trim:'#25232b',metal:'#a58c61',plinth:'#68666a',ambient:1.3,key:2.6,light:'#ffdfb2'},
 clay:{name:'Pabellón de arcilla',background:'#805f4e',floor:'#9d7860',wall:'#c69879',trim:'#6d5143',metal:'#b5966b',plinth:'#e0b99d',ambient:2.4,key:2.1,light:'#ffe4cb'},
 honors:{name:'Salón de honor',background:'#23312d',floor:'#4f5550',wall:'#b8c7bc',trim:'#203b31',metal:'#c5a05d',plinth:'#e1d5b8',ambient:2.3,key:2.5,light:'#fff1cf'},
};
export function museumTheme(value:string,exhibition:string):MuseumTheme{
 return museumThemes.includes(value as MuseumTheme)?value as MuseumTheme:exhibition==='current'||exhibition==='previous'?'honors':exhibition==='mine'?'clay':'light';
}
export const museumPalette=(theme:MuseumTheme)=>palettes[theme];
export const exhibitionRank=(votes:number|undefined,index:number)=>votes===undefined?'':`#${index+1} · ${votes} ${votes===1?'voto':'votos'}`;
