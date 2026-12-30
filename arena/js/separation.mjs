// One isolated instance per simulation. Keep the original JS loop available
// during loading, for small armies, and on hosts that disallow WebAssembly.
let compiled;
export async function loadSeparation(){
  try{
    const response=await fetch(new URL('./separation.wasm?v=1',import.meta.url));
    if(!response.ok)return false;
    compiled=await WebAssembly.compile(await response.arrayBuffer());
    return true;
  }catch{return false;}
}

export function createScanner(module=compiled){
  if(!module)return null;
  try{
    const {memory,buffer,capacity,next_pair}=new WebAssembly.Instance(module).exports;
    const limit=capacity(),data=new Float64Array(memory.buffer,buffer(),limit*3);
    function write(i,body){
      data[i*3]=body.x;
      data[i*3+1]=body.y;
      data[i*3+2]=body.radius;
    }
    return {limit,write,next:next_pair};
  }catch{return null;}
}
