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
  return reading.confidence>=60&&hangul>=4&&hangul>letters.length*.4;
}

// Nắn dòng chữ cong/nghiêng (trang sách không phẳng). Nhận ảnh đã làm phẳng bóng.
// Đo độ dốc của từng đoạn dòng, khớp thành một mặt cong trơn, rồi kéo thẳng. Trả về {data,rowOf}, hoặc null nếu trang quá ít chữ.
export function straightenLines(rgba,width,height){
  const k=4,w=Math.floor(width/k),h=Math.floor(height/k);if(w<64||h<64)return null;
  const ink=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let sum=0;for(let dy=0;dy<k;dy++)for(let dx=0;dx<k;dx++)sum+=rgba[((y*k+dy)*width+x*k+dx)*4];ink[y*w+x]=sum<170*k*k?1:0;}
  // nối các chữ cạnh nhau thành dòng
  const joined=new Uint8Array(w*h);
  for(let y=0;y<h;y++){let n=0;for(let x=-7;x<w;x++){if(x+7<w)n+=ink[y*w+x+7];if(x-8>=0)n-=ink[y*w+x-8];if(x>=0&&n>=3)joined[y*w+x]=1;}}
  const samples=[],seen=new Uint8Array(w*h),stack=new Int32Array(w*h),count=new Float64Array(w),total=new Float64Array(w);
  for(let start=0;start<w*h;start++){
    if(!joined[start]||seen[start])continue;
    const cells=[];let top=0,x0=w,x1=0,y0=h,y1=0;stack[top++]=start;seen[start]=1;
    while(top){const p=stack[--top],x=p%w,y=(p/w)|0;cells.push(p);if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      for(const q of [x>0?p-1:-1,x<w-1?p+1:-1,p-w,p+w])if(q>=0&&q<w*h&&joined[q]&&!seen[q]){seen[q]=1;stack[top++]=q;}}
    const span=x1-x0+1;if(span<.15*w||y1-y0+1>.12*h)continue;
    count.fill(0,x0,x1+1);total.fill(0,x0,x1+1);
    for(const p of cells){const x=p%w;count[x]++;total[x]+=(p/w)|0;}
    const thickness=Array.from(count.subarray(x0,x1+1)).sort((a,b)=>a-b)[span>>1];if(thickness>28)continue;
    for(let a=x0;a+32<=x1+1;a+=16){
      let n=0,sx=0,sy=0,sxx=0,sxy=0;
      for(let x=a;x<a+32;x++){if(!count[x])continue;const y=total[x]/count[x];n++;sx+=x;sy+=y;sxx+=x*x;sxy+=x*y;}
      if(n<16)continue;
      const slope=(n*sxy-sx*sy)/(n*sxx-sx*sx);
      if(Math.abs(slope)<.35)samples.push([sx/n*k/width-.5,sy/n*k/height-.5,slope]);
    }
  }
  if(samples.length<30)return null;
  const terms=(x,y)=>{const t=[];for(let i=0,px=1;i<=3;i++,px*=x)for(let j=0,py=1;j<=3-i;j++,py*=y)t.push(px*py);return t;};
  const size=10,rows=samples.map(([x,y])=>terms(x,y)),weight=new Float64Array(samples.length).fill(1);let coef=new Array(size).fill(0);
  for(let round=0;round<6;round++){
    const m=Array.from({length:size},()=>new Array(size+1).fill(0));
    rows.forEach((t,s)=>{const q=weight[s]*weight[s];for(let i=0;i<size;i++){for(let j=0;j<size;j++)m[i][j]+=q*t[i]*t[j];m[i][size]+=q*t[i]*samples[s][2];}});
    for(let i=0;i<size;i++)m[i][i]+=1e-9;
    for(let c=0;c<size;c++){let best=c;for(let r=c+1;r<size;r++)if(Math.abs(m[r][c])>Math.abs(m[best][c]))best=r;[m[c],m[best]]=[m[best],m[c]];for(let r=0;r<size;r++){if(r===c)continue;const f=m[r][c]/m[c][c];for(let j=c;j<=size;j++)m[r][j]-=f*m[c][j];}}
    coef=m.map((row,i)=>row[size]/row[i]);
    rows.forEach((t,s)=>{weight[s]=1/Math.max(1,Math.abs(t.reduce((a,v,i)=>a+v*coef[i],0)-samples[s][2])/.01);});
  }
  const slopeAt=(px,py)=>{const y=Math.max(-.5,Math.min(.5,py/height-.5));return terms(px/width-.5,y).reduce((a,v,i)=>a+v*coef[i],0);};
  // đi theo độ dốc từ giữa trang ra hai mép để biết mỗi dòng thẳng lấy điểm ảnh ở đâu
  const step=16,cols=Math.ceil(width/step)+1,mid=cols>>1,first=-Math.floor(height*.1/step)*step,lines=Math.ceil(height*1.2/step)+1,map=new Float32Array(lines*cols);
  for(let r=0;r<lines;r++){const at=r*cols;map[at+mid]=first+r*step;
    for(let c=mid+1;c<cols;c++)map[at+c]=map[at+c-1]+step*slopeAt(c*step-step/2,map[at+c-1]);
    for(let c=mid-1;c>=0;c--)map[at+c]=map[at+c+1]-step*slopeAt(c*step+step/2,map[at+c+1]);}
  const out=new Uint8ClampedArray(rgba.length);
  for(let y=0,i=0;y<height;y++){
    const fr=(y-first)/step,r=Math.max(0,Math.min(lines-2,fr|0)),tr=fr-r;
    for(let x=0;x<width;x++,i+=4){
      const fc=x/step,c=fc|0,tc=fc-c;
      const sy=(map[r*cols+c]*(1-tc)+map[r*cols+c+1]*tc)*(1-tr)+(map[(r+1)*cols+c]*(1-tc)+map[(r+1)*cols+c+1]*tc)*tr;
      let v=255;
      if(sy>=0&&sy<=height-1){const a=sy|0,b=Math.min(height-1,a+1),t=sy-a;v=rgba[(a*width+x)*4]*(1-t)+rgba[(b*width+x)*4]*t;}
      out[i]=out[i+1]=out[i+2]=v;out[i+3]=255;
    }
  }
  // Điểm (x,y) trên ảnh gốc nằm ở dòng nào sau khi nắn: dùng để cắt đúng vùng đã khoanh.
  const rowOf=(x,y)=>{const fc=Math.max(0,Math.min(cols-2,x/step|0)),tc=x/step-fc,at=r=>map[r*cols+fc]*(1-tc)+map[r*cols+fc+1]*tc;let r=0;while(r<lines-1&&at(r+1)<y)r++;const a=at(r),b=at(Math.min(lines-1,r+1));return Math.max(0,Math.min(height,first+step*(r+(b>a?(y-a)/(b-a):0))));};
  return {data:out,rowOf};
}
