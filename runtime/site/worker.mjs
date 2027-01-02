import {handleRequest} from "./src/proxy.js";
export default {fetch(request,env){return handleRequest(request,env,()=>env.ASSETS?env.ASSETS.fetch(request):new Response("Not found",{status:404}));}};
