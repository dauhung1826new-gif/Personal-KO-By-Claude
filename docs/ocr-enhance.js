// Xử lý ảnh chụp trang sách trước khi đọc chữ, và chọn bản đọc tốt nhất. Thuần tính toán, chạy trên máy.

// Lọc trượt 1 chiều theo hàng rồi theo cột trên ảnh nhỏ.
function slide(src,w,h,r,pick){let a=src;for(const horizontal of [true,false]){const out=new Float32Array(w*h),n=horizontal?w:h,lines=horizontal?h:w;for(let l=0;l<lines;l++){const at=i=>horizontal?l*w+i:i*w+l;for(let i=0;i<n;i++){let v=a[at(i)],sum=0,count=0;for(let j=Math.max(0,i-r);j<=Math.min(n-1,i+r);j++){const x=a[at(j)];if(pick==='mean'){sum+=x;count++;}else v=pick(v,x);}out[at(i)]=pick==='mean'?sum/count:v;}}a=out;}return a;}

// Làm phẳng bóng đổ: ước lượng độ sáng của giấy, chia cho nó; vùng tối ngoài trang (mặt bàn) thành trắng.
export function flattenPage(rgba,width,height){
  const cell=8,w=Math.max(1,Math.floor(width/cell)),h=Math.max(1,Math.floor(height/cell)),gray=new Uint8Array(width*height),small=new Float32Array(w*h),count=new Uint32Array(w*h);
  for(let y=0,i=0;y<height;y++){const sy=Math.min(h-1,(y/cell)|0);for(let x=0;x<width;x++,i++){const v=(rgba[i*4]*77+rgba[i*4+1]*150+rgba[i*4+2]*29)>>8;gray[i]=v;const s=sy*w+Math.min(w-1,(x/cell)|0);small[s]+=v;count[s]++;}}
  for(let i=0;i<small.length;i++)small[i]/=count[i]||1;
  const paper=slide(slide(small,w,h,2,Math.max),w,h,6,'mean');
  const bright=Float32Array.from(paper).sort()[Math.floor(paper.length*.9)]||255;
  const mask=slide(Float32Array.from(paper,v=>v>=bright*.42?1:0),w,h,4,Math.min);
  const out=new Uint8ClampedArray(rgba.length);
  for(let y=0,i=0;y<height;y++){
    const fy=Math.max(0,Math.min(h-1,(y+.5)/cell-.5)),y0=fy|0,y1=Math.min(h-1,y0+1),ty=fy-y0;
    for(let x=0;x<width;x++,i++){
      let v=255;
      if(mask[Math.min(h-1,(y/cell)|0)*w+Math.min(w-1,(x/cell)|0)]){
        const fx=Math.max(0,Math.min(w-1,(x+.5)/cell-.5)),x0=fx|0,x1=Math.min(w-1,x0+1),tx=fx-x0;
        const bg=(paper[y0*w+x0]*(1-tx)+paper[y0*w+x1]*tx)*(1-ty)+(paper[y1*w+x0]*(1-tx)+paper[y1*w+x1]*tx)*ty;
        const flat=gray[i]*255/Math.max(bg,1);
        v=flat>=220?255:flat<=70?0:(flat-70)*255/150;
      }
      out[i*4]=out[i*4+1]=out[i*4+2]=v;out[i*4+3]=255;
    }
  }
  return out;
}

// Giữ lại những dòng máy đọc đủ chắc; dòng rác (hoa văn, mép bàn) thường có độ chắc rất thấp.
export function readingFrom(data){
  const paragraphs=[];let chars=0,weighted=0,score=0;
  for(const block of data?.blocks||[])for(const paragraph of block.paragraphs||[]){
    const lines=[];
    for(const line of paragraph.lines||[]){
      const text=String(line.text||'').trim(),size=text.replace(/\s/g,'').length;
      if(size<2||!(line.confidence>=55))continue;
      lines.push(text);chars+=size;weighted+=line.confidence*size;score+=(line.confidence-65)*size;
    }
    if(lines.length)paragraphs.push(lines.join('\n'));
  }
  if(!chars)return {text:String(data?.text||'').trim(),confidence:Number(data?.confidence)||0,score:-Infinity,chars:0};
  return {text:paragraphs.join('\n\n'),confidence:weighted/chars,score,chars};
}

// Trang có phải tiếng Hàn không, dựa trên lần đọc thử bằng bộ chữ Hàn.
export function looksKorean(reading){
  const letters=reading.text.replace(/[^\p{L}]/gu,'');
  const hangul=(letters.match(/[\uac00-\ud7af]/gu)||[]).length;
  return reading.confidence>=60&&hangul>=8&&hangul>letters.length*.4;
}
