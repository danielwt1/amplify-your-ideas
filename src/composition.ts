export function mixPaint(a: Uint8ClampedArray, b: Uint8ClampedArray,balance=.5,mode:"average"|"multiply"|"screen"="average"): Uint8ClampedArray {
  if (a.length !== b.length || a.length % 4) throw new RangeError('Los lienzos deben tener el mismo tamaño.');
  const result = new Uint8ClampedArray(a.length);
  for (let i = 0; i < a.length; i += 4) {
    const alphaA = a[i + 3] / 255;
    const alphaB = b[i + 3] / 255;
    const weight = alphaA + alphaB;
    if (!weight) continue;
    for (let channel = 0; channel < 3; channel++) {
      const wa=alphaA*(1-balance),wb=alphaB*balance;
      const avg=(a[i+channel]*wa+b[i+channel]*wb)/(wa+wb);
      const overlap=2*Math.min(wa,wb)/(wa+wb);
      const mixed=mode==='multiply'?a[i+channel]*b[i+channel]/255:mode==='screen'?255-(255-a[i+channel])*(255-b[i+channel])/255:avg;
      result[i + channel] = avg+(mixed-avg)*overlap;
    }
    result[i + 3] = (alphaA + alphaB - alphaA * alphaB) * 255;
  }
  return result;
}

export function softenPaintEdges(pixels: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
  const smoothed = new Uint8ClampedArray(pixels);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const index = (y * width + x) * 4;
      const alpha = pixels[index + 3];
      const left = index - 4;
      const right = index + 4;
      const above = index - width * 4;
      const below = index + width * 4;
      const neighbors = [left, right, above, below];
      if (neighbors.every(offset => pixels[offset + 3] === alpha)) continue;
      let coverage = alpha * 12;
      const color = [0, 1, 2].map(channel => pixels[index + channel] * coverage);
      for (const offset of neighbors) {
        const weight = pixels[offset + 3];
        coverage += weight;
        for (let channel = 0; channel < 3; channel++) color[channel] += pixels[offset + channel] * weight;
      }
      if (!coverage) continue;
      smoothed[index + 3] = coverage / 16;
      for (let channel = 0; channel < 3; channel++) smoothed[index + channel] = color[channel] / coverage;
    }
  }
  return smoothed;
}

/** Fit artwork (not the canvas) into a shared frame before mixing. Source
 * pixels stay unmodified. Inverse coordinates with alpha-aware interpolation
 * avoid stretching a drawing or mixing transparent black into its colors. */
export function reframePaint(pixels: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  if (pixels.length !== width*height*4 || width<1 || height<1) throw new RangeError('Lienzo inválido.');
  let x0=width,y0=height,x1=-1,y1=-1;
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) if(pixels[(y*width+x)*4+3]>0) {
    x0=Math.min(x0,x); y0=Math.min(y0,y); x1=Math.max(x1,x); y1=Math.max(y1,y);
  }
  if(x1<0) return new Uint8ClampedArray(pixels.length);
  const cx=(x0+x1)/2,cy=(y0+y1)/2;
  const scale=Math.min(2.5,width*.82/(x1-x0+1),height*.82/(y1-y0+1));
  const result=new Uint8ClampedArray(pixels.length);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const sx=(x-(width-1)/2)/scale+cx,sy=(y-(height-1)/2)/scale+cy;
    if(sx<x0-1||sx>x1+1||sy<y0-1||sy>y1+1) continue;
    const ix=Math.floor(sx),iy=Math.floor(sy);
    let alpha=0,r=0,g=0,b=0;
    for(let dy=0;dy<=1;dy++) for(let dx=0;dx<=1;dx++) {
      const px=ix+dx,py=iy+dy;
      if(px<0||py<0||px>=width||py>=height) continue;
      const i=(py*width+px)*4;
      const weight=(1-Math.abs(sx-px))*(1-Math.abs(sy-py))*pixels[i+3];
      alpha+=weight;r+=pixels[i]*weight;g+=pixels[i+1]*weight;b+=pixels[i+2]*weight;
    }
    if(alpha>0) {
      const i=(y*width+x)*4;
      result[i]=r/alpha;result[i+1]=g/alpha;result[i+2]=b/alpha;result[i+3]=alpha;
    }
  }
  return result;
}

export function creativePaint(a: Uint8ClampedArray,b: Uint8ClampedArray,width: number,height: number) {
  return mixPaint(reframePaint(a,width,height),reframePaint(b,width,height));
}

