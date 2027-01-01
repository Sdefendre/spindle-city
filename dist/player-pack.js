// Pages groups numeric GLB bytes into four lanes before gzip. The format
// marker prevents ordinary glTF loaders from treating those lanes as a rig.
const GLB=0x46546c67,PACKED=0x31504353,JSON_CHUNK=0x4e4f534a,BIN_CHUNK=0x004e4942;

function numericSpans(bytes,header,magic){
 if(bytes.length<28||header.getUint32(0,true)!==magic||header.getUint32(4,true)!==2||
  header.getUint32(8,true)!==bytes.length||header.getUint32(16,true)!==JSON_CHUNK)throw Error('Invalid player GLB header');
 const jsonLength=header.getUint32(12,true),binary=28+jsonLength;
 if(jsonLength%4||binary>bytes.length||header.getUint32(binary-4,true)!==BIN_CHUNK)throw Error('Invalid player binary chunk');
 const binaryLength=header.getUint32(binary-8,true);
 if(binary+binaryLength!==bytes.length)throw Error('Incomplete player binary chunk');
 const doc=JSON.parse(new TextDecoder().decode(bytes.subarray(20,binary-8)));
 const buffer=doc.buffers?.[0],length=buffer?.byteLength;
 if(doc.buffers?.length!==1||buffer.uri||!Number.isInteger(length)||length>binaryLength||
  binaryLength-length>3)throw Error('Unsupported player GLB buffer');
 const imageViews=new Set((doc.images??[]).map(image=>image.bufferView));
 const accessorViews=new Set(doc.accessors.flatMap(accessor=>[
  accessor.bufferView,accessor.sparse?.indices.bufferView,accessor.sparse?.values.bufferView
 ]));
 const views=doc.bufferViews.map(({buffer,byteOffset=0,byteLength},id)=>{
  if(buffer!==0||!Number.isInteger(byteOffset)||!Number.isInteger(byteLength)||byteOffset<0||
   byteLength<=0||byteOffset+byteLength>length)throw Error('Invalid player buffer view');
  return {id,offset:byteOffset,length:byteLength};
 }).sort((a,b)=>a.offset-b.offset);
 const spans=[];
 let end=0;
 for(const {id,offset,length} of views){
  if(offset<end)throw Error('Overlapping player buffer views');
  end=offset+length;
  if(accessorViews.has(id)&&!imageViews.has(id)&&offset%4===0&&length%4===0)spans.push([binary+offset,length]);
 }
 return spans;
}

function transpose(input,unpack){
 // Normalize Buffer to Uint8Array so slice always owns its destination.
 const bytes=new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
 const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const spans=numericSpans(bytes,header,unpack?PACKED:GLB);
 const output=bytes.slice();
 new DataView(output.buffer).setUint32(0,unpack?GLB:PACKED,true);
 const readStep=unpack?1:4,writeStep=unpack?4:1;
 for(const [offset,length] of spans){
  const width=length/4;
  for(let lane=0;lane<4;lane++){
   let source=offset+lane*(unpack?width:1),target=offset+lane*(unpack?1:width);
   const end=source+width*readStep;
   for(;source<end;source+=readStep,target+=writeStep)output[target]=bytes[source];
  }
 }
 return output;
}

export const packPlayer=bytes=>transpose(bytes,false);
export const unpackPlayer=bytes=>transpose(bytes,true);
