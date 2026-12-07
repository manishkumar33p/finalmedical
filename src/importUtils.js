// Lightweight CSV and XLSX reader (no external package required).
// XLSX parsing uses the browser's native ZIP/DEFLATE and XML APIs.
const decode = (bytes) => new TextDecoder().decode(bytes);
function parseCsv(text) {
  const rows=[]; let row=[], cell='', quoted=false;
  for(let i=0;i<text.length;i++) { const c=text[i], n=text[i+1];
    if(c==='"' && quoted && n==='"'){cell+='"';i++;}
    else if(c==='"'){quoted=!quoted;}
    else if(c===',' && !quoted){row.push(cell.trim());cell='';}
    else if((c==='\n'||c==='\r')&&!quoted){ if(c==='\r'&&n==='\n')i++; row.push(cell.trim()); if(row.some(v=>v!==''))rows.push(row); row=[];cell='';}
    else cell+=c;
  }
  row.push(cell.trim()); if(row.some(v=>v!==''))rows.push(row);
  if(!rows.length)return [];
  const headers=rows.shift().map(h=>h.trim());
  return rows.map(r=>Object.fromEntries(headers.map((h,i)=>[h,(r[i]||'').trim()])));
}
async function unzipEntries(buffer) {
  const view=new DataView(buffer); let eocd=-1;
  for(let p=buffer.byteLength-22;p>=Math.max(0,buffer.byteLength-65558);p--){if(view.getUint32(p,true)===0x06054b50){eocd=p;break;}}
  if(eocd<0) throw new Error('Invalid Excel workbook.');
  const count=view.getUint16(eocd+10,true), cdOffset=view.getUint32(eocd+16,true); let p=cdOffset; const out={};
  for(let i=0;i<count;i++){
    if(view.getUint32(p,true)!==0x02014b50) break;
    const method=view.getUint16(p+10,true), csize=view.getUint32(p+20,true), nlen=view.getUint16(p+28,true), elen=view.getUint16(p+30,true), clen=view.getUint16(p+32,true), lhoff=view.getUint32(p+42,true);
    const name=decode(new Uint8Array(buffer,p+46,nlen));
    const ln=view.getUint16(lhoff+26,true), le=view.getUint16(lhoff+28,true), start=lhoff+30+ln+le;
    const compressed=new Uint8Array(buffer,start,csize); let data;
    if(method===0)data=compressed;
    else if(method===8){if(typeof DecompressionStream==='undefined')throw new Error('This browser cannot read XLSX files. Please save as CSV.'); const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));data=new Uint8Array(await new Response(stream).arrayBuffer());}
    else {p+=46+nlen+elen+clen;continue;}
    out[name]=decode(data); p+=46+nlen+elen+clen;
  }
  return out;
}
function xmlDoc(xml){return new DOMParser().parseFromString(xml,'application/xml');}
export async function readSpreadsheet(file){
  const ext=file.name.toLowerCase().split('.').pop();
  if(ext==='csv'||ext==='txt')return parseCsv(await file.text());
  if(ext!=='xlsx')throw new Error('Please upload .xlsx or .csv file. Legacy .xls is not supported; save it as .xlsx first.');
  const z=await unzipEntries(await file.arrayBuffer());
  const shared=z['xl/sharedStrings.xml']?Array.from(xmlDoc(z['xl/sharedStrings.xml']).getElementsByTagName('si')).map(si=>Array.from(si.getElementsByTagName('t')).map(t=>t.textContent).join('')):[];
  const sheetName=Object.keys(z).filter(k=>/^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0];
  if(!sheetName)throw new Error('No worksheet found in this Excel file.');
  const sheet=xmlDoc(z[sheetName]); const rows=Array.from(sheet.getElementsByTagName('row')).map(r=>{
    const vals=[]; Array.from(r.getElementsByTagName('c')).forEach(c=>{const ref=c.getAttribute('r')||'A1';const letters=ref.match(/[A-Z]+/)[0];let col=0;for(const ch of letters)col=col*26+ch.charCodeAt(0)-64;col--;
      const v=c.getElementsByTagName('v')[0]?.textContent||''; const inline=Array.from(c.getElementsByTagName('t')).map(t=>t.textContent).join(''); const type=c.getAttribute('t'); vals[col]=type==='s'?(shared[Number(v)]||''):type==='inlineStr'?inline:v;
    });return vals;});
  if(!rows.length)return [];
  const headers=(rows.shift()||[]).map(v=>String(v||'').trim());
  return rows.filter(r=>r&&r.some(v=>String(v||'').trim())).map(r=>Object.fromEntries(headers.map((h,i)=>[h,String(r[i]??'').trim()])));
}
export function findValue(row, names, fallback=''){const keys=Object.keys(row||{});const wanted=names.map(n=>n.toLowerCase().replace(/[^a-z0-9]/g,''));const key=keys.find(k=>wanted.includes(k.toLowerCase().replace(/[^a-z0-9]/g,'')));return key?row[key]:fallback;}
