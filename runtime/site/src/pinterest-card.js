import {PIN_GLYPHS} from "./pinterest-glyphs.js";
// Original typographic brand cards, not product photos. No external image requests.
export const PIN_WIDTH=1000,PIN_HEIGHT=1500;
const PIN_COLORS=[[17,24,39],[247,244,235],[255,255,255],[255,190,76],[32,44,60],[90,96,106],[94,99,110],[170,171,174],[247,244,235],[96,100,108],[176,176,178],[255,255,255],[255,190,76],[239,225,195],[93,67,30]];
// Background/text blend lookup: cream fields, navy header, amber highlight.
function pinBgr(color){return color==="light"?[8,10,9,0]:color==="white"?[0,6,7,2]:[0,5,7,3];}
const pinGlyphCache=new Map();
function pinGlyph(c){
 const g=PIN_GLYPHS[c];if(!g)return null;
 if(!pinGlyphCache.has(c))pinGlyphCache.set(c,Uint8Array.from(atob(g[5]),x=>x.charCodeAt(0)));
 return {w:g[0],h:g[1],left:g[2],top:g[3],advance:g[4],bits:pinGlyphCache.get(c)};
}
function pinMeasure(text,size){return [...text].reduce((n,c)=>n+(PIN_GLYPHS[c]?.[4]||20),0)*size/64;}
function pinWrap(text,size,max){
 const lines=[];let line="";
 for(const word of text.split(/\s+/)){
  if(!word)continue;
  if(pinMeasure(word,size)>max)return null; // do not break product/model identifiers
  if(line&&pinMeasure(line+" "+word,size)>max){lines.push(line);line=word;}
  else line+=(line?" ":"")+word;
 }
 if(line)lines.push(line);return lines;
}
export function pinCardTitle(raw){
 if(typeof raw!=="string")return "";
 const title=raw.replace(/₹/g,"INR ").replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/[\u2013\u2014]/g,"-").replace(/[\u00a0]/g," ").replace(/\s+/g," ").trim();
 if(!title||title.length>100||/[^\x20-\x7e]/.test(title)||/(?:[a-z][a-z0-9+.-]*:\/\/|mailto:|www\.|(?:[\p{L}\p{N}_@+.-]+\.)+[\p{L}]{2,}|(?:^|\s)@[A-Za-z0-9_]+)/iu.test(title))return "";
 return title;
}
export function pinCanLayout(raw){
 const title=pinCardTitle(raw);if(!title)return false;for(let size=64;size>=42;size-=4){const lines=pinWrap(title,size,840);if(lines&&lines.length<=6)return true;}return false;
}
function pinPaintCard(item){
 if(!item||!/^cue-[1-9]\d*$/.test(item.id)||!pinCardTitle(item.title)||!/^\d{4}-\d{2}-\d{2}$/.test(item.endDate||"")||!["India","United States"].includes(item.marketLabel)||!["Beauty & Cosmetics","Jewelry","Electronics & Devices","Home Decor","Outfits & Fashion","Shoes & Footwear","Coupons"].includes(item.category))return null;
 const title=pinCardTitle(item.title),pix=new Uint8Array(PIN_WIDTH*PIN_HEIGHT);pix.fill(1);
 const rect=(x,y,w,h,color)=>{for(let row=Math.max(0,y);row<Math.min(PIN_HEIGHT,y+h);row++)pix.fill(color,row*PIN_WIDTH+Math.max(0,x),row*PIN_WIDTH+Math.min(PIN_WIDTH,x+w));};
 const draw=(str,x,baseline,size,color)=>{
  let pos=x;const scale=size/64,blend=pinBgr(color);
  for(const ch of str){const g=pinGlyph(ch);if(!g)continue;
   const sx=Math.round(pos+g.left*scale),sy=Math.round(baseline+g.top*scale),w=Math.max(0,Math.round(g.w*scale)),h=Math.max(0,Math.round(g.h*scale));
   for(let y=0;y<h;y++){const gy=Math.min(g.h-1,Math.floor(y/scale)),py=sy+y;if(py<0||py>=PIN_HEIGHT)continue;for(let xx=0;xx<w;xx++){const gx=Math.min(g.w-1,Math.floor(xx/scale)),px=sx+xx;if(px<0||px>=PIN_WIDTH)continue;const idx=gy*g.w+gx,a=(g.bits[idx>>>2]>>((3-(idx&3))*2))&3;if(a)pix[py*PIN_WIDTH+px]=blend[a];}}
   pos+=g.advance*scale;
  }
 };
 // 2:3 card with a clear hierarchy, generous whitespace, authenticated brand and source market.
 rect(0,0,PIN_WIDTH,300,0);rect(0,300,PIN_WIDTH,14,3);rect(80,72,80,80,3);
 draw("DLO",94,123,25,"light");draw("DLO Deals",188,134,64,"white");draw("VERIFIED SHOPPING OFFER",80,240,30,"amber");
 rect(80,366,840,82,13);draw(item.marketLabel.toUpperCase(),110,421,40,"light");
 draw(item.category,80,535,40,"light");rect(80,570,150,12,3);
 let size=64,lines=pinWrap(title,size,840);while((!lines||lines.length>6)&&size>42){size-=4;lines=pinWrap(title,size,840);}
 if(!lines||lines.length>6)return null;const lineH=Math.round(size*1.24);
 let baseline=665;for(const line of lines){draw(line,80,baseline,size,"light");baseline+=lineH;}
 rect(80,1190,840,2,5);draw("Source end date: "+item.endDate,80,1240,30,"light");draw("Check current terms on DLO Deals",80,1302,32,"light");
 draw("Affiliate offer - we may earn commission.",80,1380,27,"light");
 draw("Offer "+item.id,80,1440,22,"light");
 return pix;
}
const PIN_CRC_TABLE=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function pinU32(x){return Uint8Array.of((x>>>24)&255,(x>>>16)&255,(x>>>8)&255,x&255);}
function pinChunk(kind,data){
 const type=Uint8Array.from(kind,c=>c.charCodeAt(0));let crc=0xffffffff;
 for(const x of type)crc=PIN_CRC_TABLE[(crc^x)&255]^(crc>>>8);
 for(const x of data)crc=PIN_CRC_TABLE[(crc^x)&255]^(crc>>>8);
 const out=new Uint8Array(data.length+12);out.set(pinU32(data.length));out.set(type,4);out.set(data,8);out.set(pinU32((crc^0xffffffff)>>>0),8+data.length);return out;
}
export async function renderOriginalPinPNG(item){
 const pixels=pinPaintCard(item);if(!pixels)return null;
 // Indexed PNG: two pixels per byte, fixed 16-color palette; small bounded input.
 const stride=PIN_WIDTH/2+1,scan=new Uint8Array(stride*PIN_HEIGHT);
 for(let y=0;y<PIN_HEIGHT;y++){let base=y*PIN_WIDTH,target=y*stride+1;for(let x=0;x<PIN_WIDTH;x+=2)scan[target++]=(pixels[base+x]<<4)|pixels[base+x+1];}
 const compressed=new Uint8Array(await new Response(new Blob([scan]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
 const ihdr=Uint8Array.of(...pinU32(PIN_WIDTH),...pinU32(PIN_HEIGHT),4,3,0,0,0);
 const palette=Uint8Array.from(PIN_COLORS.flat());
 const chunks=[Uint8Array.of(137,80,78,71,13,10,26,10),pinChunk("IHDR",ihdr),pinChunk("PLTE",palette),pinChunk("IDAT",compressed),pinChunk("IEND",new Uint8Array())];
 const output=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));let offset=0;for(const c of chunks){output.set(c,offset);offset+=c.length;}return output;
}
