// The model progress reader uses Content-Length to allocate its result.
// A small gzip file can be larger than the decoded JSON, leaving trailing
// zeros. Report the decoded length for that metadata only, in this worker.
export async function speechResponse(response){
 if(!response.ok||!response.headers.has('content-encoding')||
    !response.headers.get('content-type')?.includes('application/json'))return response;
 const headers=new Headers(response.headers);
 const bytes=await response.arrayBuffer();
 headers.delete('content-encoding');
 headers.set('content-length',String(bytes.byteLength));
 return new Response(bytes,{headers,status:response.status,statusText:response.statusText});
}
