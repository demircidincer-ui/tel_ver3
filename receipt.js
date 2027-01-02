const receipt=(()=>{
  const el=id=>document.getElementById(id);
  const dialog=document.createElement('dialog');
  dialog.id='receipt';dialog.className='ec-dialog';
  dialog.innerHTML=`<form><h2>Fiş kontrolü</h2><p id="notice"></p><div id="lines"></div>
    <button class="ec-button" type="button" id="extra">+ Satır</button>
    <label>Fiş toplamı (₺)<input id="expected" required type="number" step=".01" min=".01"></label>
    <p id="sum"></p><button class="ec-button ec-primary">Kaydet</button>
    <button class="ec-button" type="button" id="discard">Vazgeç</button></form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form');
  const num=s=>s?.replace(/\.(?=\d{3},)/g,'').replace(',','.')||'';
  function parse(text){
    const rows=[];let total='';
    for(let line of text.split('\n')){
      line=line.trim().toLocaleUpperCase('tr').replace(/\s+%\s*\d+\s+/g,' ');
      const end=line.match(/[*₺]?(\d[\d.]*[.,]\d{2})\s*(?:TL|₺)?$/);
      if(/^(GENEL\s*)?TOPLAM/.test(line)){total=num(end?.[1]);continue;}
      if(/^(KDV|NAKİT|NAKIT|KART|PARA ÜST|İNDİR|POS|TUTAR|ÖDEME|ARA TOP|FİŞ|TARİH|SAAT)/.test(line))continue;
      const head=(end?line.slice(0,end.index):line).trim();
      const parts=head.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s*(KG|G|L|LT|ML|ADET)?\s*[X×*]\s*(\d+(?:[.,]\d+)?)$/);
      if(!end&&!parts&&!/^[A-ZİÇÖĞÜŞ ]{2,}$/.test(head))continue;
      const name=(parts?.[1]??head).trim();
      rows.push({name:/[A-ZİÇÖŞÜĞ]/.test(name)?name:'',quantity:num(parts?.[2]),unit:({KG:'kg',G:'g',ML:'ml',LT:'litre',L:'litre',ADET:'adet'})[parts?.[3]],price:num(parts?.[4]),total:num(end?.[1])});
    }
    return {rows,total};
  }
  function sum(){
    const value=Array.from(el('lines').children).reduce((s,f)=>s+Math.round(f.querySelector('.total').value*100),0);
    el('sum').textContent='Satır toplamı · '+(value/100).toLocaleString('tr')+' ₺';
    return value;
  }
  function add(r={}){
    const line=document.createElement('fieldset');
    const choices=expenseCatalog.products();
    line.innerHTML=`<label>Ürün adı<input class="name" maxlength="100" required></label>
      <label>Stok eşleşmesi<select class="target" required><option value="">Seçin</option><option value="new">Diğer · Yeni ürün</option></select></label>
      <label>Kategori<select class="group" required></select></label>
      <div class="ec-fields"><label>Mevcut stok<input class="current" min="0" type="number" step="any" required></label>
      <label>Birim<select required class="unit"><option value="">Seçin</option></select></label>
      <label>Miktar<input class="quantity" type="number" required step=".001" min=".001"></label>
      <label>Birim fiyat<input class="price" type="number" required step="any" min=".000001"></label></div>
      <label>Toplam (₺)<input class="total" type="number" required step=".01" min=".01"></label>
      <button type="button" class="ec-button">Satırı sil</button>`;
    const {name,target,group,current,unit,quantity,price,total}=Object.fromEntries([...line.querySelectorAll('input,select')].map(x=>[x.className,x]));
    for(const u of ['adet','kg','litre','g','ml','paket','koli','sise_50','sise_70','sise_75','sise_100','sise_150'])unit.add(new Option(expenseCatalog.unitLabel(u),u));
    expenseCatalog.selectGroup(group);
    choices.forEach((c,i)=>target.add(new Option(c.name+" · "+expenseCatalog.unitLabel(c.unit),i)));
    let initial=0;
    const key=crypto.randomUUID();
    target.onchange=()=>{
      const c=choices[target.value];
      if(c){name.value=c.name;unit.value=c.unit||'adet';group.value=c.category;}
      group.disabled=unit.disabled=!!c;
      if(!c)group.selectedIndex=-1;
      current.value=initial=c?expenseCatalog.amount(c):0;
    };
    name.oninput=()=>{
      const matches=choices.filter(c=>consumption.idFor(c.name)===consumption.idFor(name.value));
      const i=choices.indexOf(matches.length===1?matches[0]:matches.find(c=>c.unit===r.unit));
      target.value=i<0?'':String(i);
      target.onchange();
    };
    name.value=r.name||'';unit.value=r.unit||'';name.oninput();
    quantity.value=r.quantity||'';price.value=r.price||'';total.value=r.total||'';
    if(r.unit&&unit.value!==r.unit){quantity.value=price.value='';}
    quantity.oninput=price.oninput=()=>{if(+quantity.value&&+price.value)total.value=(quantity.value*price.value).toFixed(2);else if(+quantity.value&&+total.value)price.value=total.value/quantity.value;};
    total.oninput=()=>{if(+quantity.value)price.value=total.value/quantity.value;};
    line.querySelector('button').onclick=()=>{line.remove();sum();};
    line.data=()=>{
      if(Math.round(quantity.value*price.value*100)!==Math.round(total.value*100))throw Error('Birim fiyat ile toplamı kontrol edin.');
      return {name:name.value.trim(),pid:choices[target.value]?.pid,unit:unit.value,category:group.value,
        current:+current.value,initial,quantity:+quantity.value,total:+total.value,key};
    };
    el('lines').append(line);sum();
  }
  form.oninput=sum;
  el('extra').onclick=()=>add();
  el('discard').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(form.inert)e.preventDefault();};
  form.onsubmit=async e=>{
    e.preventDefault();
    if(form.inert)return;
    try{
      if(sum()!==Math.round(el('expected').value*100))throw Error('Fiş toplamı ile satırlar uyuşmuyor.');
      const patch={},seen=new Set(),ts=Date.now();
      for(const f of el('lines').children){
        const data=f.data(),id=consumption.idFor(data.name);
        if(seen.has(id))throw Error('Aynı ürünün satırlarını birleştirin.');
        seen.add(id);expenseCatalog.append(patch,data,ts);
      }
      form.inert=true;
      await FB_UPDATE(FB_REF(FB_DB),patch);
      dialog.close();showToast('Fiş kaydedildi');
    }catch(e){el('notice').textContent=e.message;dialog.scrollTop=0;}
    finally{form.inert=false;}
  };
  async function scan(input){
    const file=input.files[0];input.value='';
    if(!file)return;
    if(!purchases.balances()){showToast('Stok yükleniyor. Tekrar deneyin.');return;}
    dialog.showModal();form.inert=true;
    el('lines').replaceChildren();el('expected').value='';sum();
    el('notice').textContent='Fiş cihazda okunuyor…';
    let worker;
    try{
      if(!window.Tesseract) await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='./tesseract.min.js';script.onload=resolve;script.onerror=reject;document.head.append(script);
      });
      const base=new URL('./',location.href).href;
      worker=await Tesseract.createWorker('tur',1,{workerBlobURL:false,workerPath:base+'worker.min.js',
        corePath:base+'tesseract-core-lstm.wasm.js',langPath:base,errorHandler:console.warn});
      await worker.setParameters({tessedit_pageseg_mode:'6'});
      const bitmap=await createImageBitmap(file);
      const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');
      canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale;
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      const {data}=await worker.recognize(canvas);
      const {rows,total}=parse(data.text);
      rows.forEach(add);el('expected').value=total;
      if(!rows.length)throw Error();
      el('notice').textContent='Fişle karşılaştırın ve eksik alanları tamamlayın.';
    }catch{el('notice').textContent='Fiş okunamadı. Elle ekleyebilir veya tekrar deneyebilirsiniz.';}
    finally{form.inert=false;await worker?.terminate();}
  }
  return {scan,parse};
})();
