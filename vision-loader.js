/* Image preprocessing and inference stay entirely in this browser.
   The sizeable assets are lazy-loaded once, even under a file:// URL. */
const Vision = (() => {
  const types = ['image/jpeg','image/png','image/webp'];
  const size = 224, area = size * size;
  let loaded, worker, serial = 0;
  const requests = new Map();

  function status(message) {
    const target = document.querySelector('.pending p, .animate-pulse');
    if (target) target.textContent = message;
  }
  async function script(src) {
    const path = '/EcoSort/app/ai/' + src + '.js';
    const part = src.startsWith('vision-') ? 'part ' + (Number(src.slice(-1))+1) + ' of 4' : 'preparing the scanner';
    for (let attempt = 0; attempt < 3; attempt++) {
      status((attempt ? 'Retrying download · ' : 'First scan loads about 133 MB · ') + part);
      try {
        await new Promise((ok, fail) => {
          const s = document.createElement('script');
          s.src = path + (attempt ? '?retry=' + attempt : '');
          s.onload = () => { s.remove(); ok(); };
          s.onerror = () => { s.remove(); fail(Error('Download interrupted. Check your connection and retry.')); };
          document.head.append(s);
        });
        return;
      } catch (error) {
        if (attempt === 2) throw error;
        await new Promise(done => setTimeout(done, 900 * (attempt+1)));
      }
    }
  }
  async function unpack(name) {
    let pos = 0, dest;
    window.acceptChunk = (part, length) => {
      if (length) { dest = new Uint8Array(length); return; }
      const raw = atob(part);
      for (let j = 0; j < raw.length; j++) dest[pos++] = raw.charCodeAt(j);
    };
    try {
      if (name === 'vision') {
        for (let i = 0; i < 4; i++) await script('vision-' + i);
      } else await script(name);
    }
    finally { delete window.acceptChunk; }
    if (!dest || dest.length !== pos) throw Error('The model file is incomplete.');
    return dest;
  }
  // Serialised into its own dedicated worker below to keep the UI responsive.
  function workerBody() {
    let model;
    onmessage = async ({data}) => {
      try {
        if (data.model) {
          ort.env.wasm.numThreads = 1;
          ort.env.wasm.simd = true;
          ort.env.wasm.proxy = false;
          const url = URL.createObjectURL(new Blob([data.wasm], {type:'application/wasm'}));
          ort.env.wasm.wasmPaths = {'ort-wasm-simd.wasm':url};
          try {
            model = await ort.InferenceSession.create(data.model, {executionProviders:['wasm']});
          } finally { URL.revokeObjectURL(url); }
          postMessage({id:data.id});
        } else {
          const output = await model.run({pixel_values:new ort.Tensor('float32',data.input,[1,3,224,224])});
          postMessage({id:data.id, vector:output.image_embeds.data});
        }
      } catch (error) { postMessage({id:data.id, error:String(error)}); }
    };
  }
  function send(data, transfer) {
    return new Promise((resolve,reject) => {
      const id = ++serial;
      const timer = setTimeout(() => {
        requests.delete(id);
        reject(Error('The model took too long to respond.'));
      }, 180000);
      requests.set(id,{resolve,reject,timer});
      worker.postMessage({...data,id}, transfer);
    });
  }
  async function init() {
    if (typeof ORT_SOURCE === 'undefined') await script('runtime');
    if (typeof LABELS === 'undefined') await script('labels');
    const source = new Blob([ORT_SOURCE,'\n;(',workerBody.toString(),')();'],{type:'text/javascript'});
    const src = URL.createObjectURL(source);
    worker = new Worker(src);
    URL.revokeObjectURL(src);
    worker.onmessage = ({data}) => {
      const req = requests.get(data.id);
      if (!req) return;
      clearTimeout(req.timer);
      requests.delete(data.id);
      if (data.error) req.reject(Error(data.error));
      else req.resolve(data.vector);
    };
    worker.onerror = ev => {
      for (const r of requests.values()) { clearTimeout(r.timer); r.reject(Error(ev.message)); }
      requests.clear();
      loaded = null;
    };
    const wasm = await unpack('wasm'), model = await unpack('vision');
    status('Model loaded · Analyzing your photo on this device…');
    await send({wasm,model},[wasm.buffer,model.buffer]);
  }
  const ready = () => loaded ||= init().catch(e => {
    worker?.terminate(); loaded = null; throw e;
  });

  function quality(pixels, width, height) {
    const lum = new Float32Array(area);
    let sum=0, sum2=0, detail=0, edges=0, border=0;
    for (let i=0;i<area;i++) {
      const y = pixels[4*i]*0.299 + pixels[4*i+1]*0.587 + pixels[4*i+2]*0.114;
      lum[i] = y;
      sum += y; sum2 += y*y;
    }
    for(let y=1;y<size-1;y++) for(let x=1;x<size-1;x++) {
      const i=y*size+x;
      const d=4*lum[i]-lum[i-1]-lum[i+1]-lum[i-size]-lum[i+size];
      detail+=d*d;
      if(Math.abs(d)>20) {
        edges++;
        if(Math.min(x,y,size-1-x,size-1-y)<15) border++;
      }
    }
    const mean=sum/area, contrast=Math.sqrt(Math.max(0,sum2/area-mean*mean));
    if (Math.min(width,height)<120) return 'The image is too small. Use a photo at least 120 pixels on each side.';
    if (mean<22) return 'This photo is too dark. Try again in even daylight.';
    if (mean>250) return 'This photo is too bright. Reduce the glare and try again.';
    if (contrast<9 || detail/area<8) return 'There is too little detail. Hold the camera steady and focus on one device.';
    if (Math.max(width/height,height/width)>2.6 || (edges>60 && border/edges>0.8))
      return 'The framing may hide the item. Centre one entire device in a less narrow photo.';
    return '';
  }
  function prepare(source) {
    const w=source.videoWidth||source.naturalWidth||source.width;
    const h=source.videoHeight||source.naturalHeight||source.height;
    if (w*h>40000000) throw Error('Please use a photo under 40 megapixels.');
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff'; ctx.fillRect(0,0,size,size);
    ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality='high';
    // Keep almost the full object in-frame, even for portrait phones.
    const scale = Math.min(size/Math.min(w,h), size*1.1/Math.max(w,h));
    ctx.drawImage(source,(size-w*scale)/2,(size-h*scale)/2,w*scale,h*scale);
    const pixels=ctx.getImageData(0,0,size,size).data;
    // Measure the frame without the white margins used for inference.
    // Otherwise a solid dark portrait photo can appear to have strong edges.
    ctx.drawImage(source,0,0,size,size);
    const warning=quality(ctx.getImageData(0,0,size,size).data,w,h);
    const input=new Float32Array(area*3);
    const mean=[0.48145466,0.4578275,0.40821073], std=[0.26862954,0.26130258,0.27577711];
    for (let c=0;c<3;c++) for(let i=0;i<area;i++)
      input[c*area+i]=(pixels[i*4+c]/255-mean[c])/std[c];
    return {input,warning};
  }
  function rank(vector, labels) {
    const norm=Math.hypot(...vector);
    const scores=Object.entries(labels).map(([key,proto])=>{
      const score=proto.reduce((s,x,i)=>s+x*vector[i],0)/norm;
      return {key,score};
    }).sort((a,b)=>b.score-a.score);
    const best=scores[0];
    const unknown=best.key.startsWith('_') || !(best.score>=0.185);
    const uncertain=unknown || best.score<0.215 || best.score-scores[1].score<0.012;
    return {unknown,uncertain,choices:scores.filter(s=>!s.key.startsWith('_')).slice(0,3)};
  }
  async function classify(input) {
    await ready();
    return rank(await send({input},[input.buffer]), LABELS);
  }
  async function decode(file) {
    if(!file || !types.includes(file.type)) throw Error('Choose a JPG, PNG or WebP photo.');
    if(file.size>15*1024*1024) throw Error('This file is over 15 MB. Choose a smaller photo.');
    let bitmap;
    try { bitmap=await createImageBitmap(file,{imageOrientation:'from-image'}); }
    catch { throw Error('This image could not be opened. Try saving it as a JPG.'); }
    try {
      const {input,warning}=prepare(bitmap);
      // The preview is scaled and re-encoded without original photo metadata.
      const canvas=document.createElement('canvas');
      const ratio=Math.min(1,900/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
      canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      return {input,warning,preview:canvas.toDataURL('image/jpeg',0.88)};
    } finally { bitmap.close(); }
  }
  return {classify,decode,rank,quality,prepare};
})();


window.projectVision=Vision;
