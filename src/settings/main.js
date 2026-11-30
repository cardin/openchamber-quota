(()=>{var S="openchamber.sdk",T=1;var pt=`
:root {
  /* Quiet at rest like the app's own thumbs; hover gives a clear grab target. */
  --oc-scrollbar-thumb: color-mix(in srgb, var(--oc-muted, currentColor) 18%, transparent);
  --oc-scrollbar-thumb-hover: color-mix(in srgb, var(--oc-muted, currentColor) 36%, transparent);
  scrollbar-gutter: stable;
}
* {
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}
:hover, [data-oc-scrolling] {
  scrollbar-color: var(--oc-scrollbar-thumb) transparent;
}
/* Chromium's standard scrollbar properties otherwise override its pseudo-elements. */
@supports selector(::-webkit-scrollbar) {
  *, :hover, [data-oc-scrolling] { scrollbar-width: auto; scrollbar-color: auto; }
  ::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb {
    background: transparent;
    border-radius: 999px;
    min-width: 24px;
    min-height: 24px;
  }
  :hover::-webkit-scrollbar-thumb, [data-oc-scrolling]::-webkit-scrollbar-thumb { background: var(--oc-scrollbar-thumb); }
  ::-webkit-scrollbar-thumb:hover { background: var(--oc-scrollbar-thumb-hover); }
  ::-webkit-scrollbar-corner { background: transparent; }
  ::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
}
@media (forced-colors: active) {
  *, :hover, [data-oc-scrolling] { scrollbar-color: auto; }
  ::-webkit-scrollbar-thumb, ::-webkit-scrollbar-thumb:hover { background: CanvasText; }
}
`;function Oo(e){let o=e.documentElement;if(o.hasAttribute("data-oc-scrollbar-activity"))return;o.setAttribute("data-oc-scrollbar-activity","");let n=new WeakMap;e.addEventListener("scroll",(a)=>{let i=a.target===e?o:a.target;if(!(i instanceof Element))return;if(!i.hasAttribute("data-oc-scrolling"))i.setAttribute("data-oc-scrolling","");let c=n.get(i);if(c!==void 0)clearTimeout(c);n.set(i,setTimeout(()=>{n.delete(i),i.removeAttribute("data-oc-scrolling")},1000))},{capture:!0,passive:!0})}var Mr=`(${Oo.toString()})(document);`;var ut=128,_t=65536;var Ne=128;var Pe=65536;var Et=8000,St=192000,Tt=120000;var ho=(e)=>{let o=[],n=0,a=0;return{push:(i)=>{o.push(i),a+=i.length;while(a-n>e&&o.length>1){let c=o.shift();a-=c?.length??0,n=0}},pull:(i)=>{let c=0;while(c<i.length&&o.length>0){let h=o[0],m=Math.min(i.length-c,h.length-n);if(i.set(h.subarray(n,n+m),c),c+=m,n+=m,n>=h.length)o.shift(),a-=h.length,n=0}i.fill(0,c)},clear:()=>{o.length=0,n=0,a=0},get size(){return a-n}}};var Io=/^[a-z][a-z0-9-]{0,39}$/;var mo=(e)=>Object(e)===e&&!Array.isArray(e),ft=(e,o)=>Object.keys(e).every((n)=>o.includes(n)),Ro=(e)=>String(e)===e&&e.length>=1&&e.length<=60,go=(e)=>String(e)===e&&e.length>=1&&e.length<=80,bo=(e)=>{if(!Array.isArray(e)||e.length>4)return!1;let o=new Set;for(let n of e){if(!mo(n)||!Io.test(n.id)||!Ro(n.label))return!1;if(n.disabled!==void 0&&n.disabled!==!0&&n.disabled!==!1)return!1;if(o.has(n.id))return!1;if(o.add(n.id),n.kind==="button"){if(!ft(n,["kind","id","label","disabled"]))return!1;continue}if(n.kind!=="select"||!ft(n,["kind","id","label","value","options","disabled"]))return!1;if(!go(n.value)||!Array.isArray(n.options)||n.options.length<1||n.options.length>16)return!1;let a=new Set;for(let i of n.options){if(!mo(i)||!ft(i,["value","label"])||!go(i.value)||!Ro(i.label)||a.has(i.value))return!1;a.add(i.value)}if(!a.has(n.value))return!1}return!0};var xo=["{id}","{segment}","{segments+}"];var Tn=new Set(xo);var Co=["turn-finished","turn-failed","permission-asked","question-asked","turn-started","session-created","session-archived","session-deleted"];var An=new Set(Co);var we=20000000,Le=256;var At=(e)=>("bytes"in e)?e.bytes.byteLength:e.content.length,vo=(e,o)=>{if(e.path!==o.path||e.readOnly!==o.readOnly)return!1;if(e.encoding==="text"||o.encoding==="text")return e.encoding==="text"&&o.encoding==="text"&&e.content===o.content;if(e.bytes.byteLength!==o.bytes.byteLength)return!1;for(let n=0;n<e.bytes.byteLength;n+=1)if(e.bytes[n]!==o.bytes[n])return!1;return!0};var yo=/^[A-Za-z0-9_-]{1,80}$/;var Mo=["left","right","top","bottom"];var ko=(e,o=0,n={remaining:16000})=>{if(--n.remaining<0||o>=32)return!1;if(e===null)return!0;let a=Array.isArray(e)?e:Object(e)===e?Object.values(e):[];for(let i of a)if(!ko(i,o+1,n))return!1;return!0},Ot=(e)=>{if(e===null||e===!0||e===!1)return!0;if(Array.isArray(e))return Object.keys(e).every((o)=>/^(0|[1-9]\d*)$/.test(o)&&Number(o)<e.length)&&e.every(Ot);if(Object(e)===e){let o=Object.getPrototypeOf(e);return(o===null||o===Object.prototype)&&Object.values(e).every(Ot)}return String(e)===e||Number.isFinite(e)},ht=(e)=>{try{if(String(e.id)!==e.id||!yo.test(e.id)||!Number.isFinite(e.anchor.x)||Math.abs(e.anchor.x)>1e5||!Number.isFinite(e.anchor.y)||Math.abs(e.anchor.y)>1e5||!Number.isFinite(e.anchor.width)||!Number.isFinite(e.anchor.height)||e.anchor.width<=0||e.anchor.height<=0||e.anchor.width>1e5||e.anchor.height>1e5||!Number.isInteger(e.width)||e.width<160||e.width>640||!Number.isInteger(e.height)||e.height<48||e.height>480||e.side!==void 0&&!Mo.includes(e.side)||e.focus!==void 0&&e.focus!==!0&&e.focus!==!1||!ko(e.data)||!Ot(e.data))return!1;return JSON.stringify(e.data).length<=16000}catch{return!1}};var Rt=2000;var No=["file","directory","other","missing"],gt=(e)=>Boolean(e&&"sessionId"in e),It=(e)=>Boolean(e&&"sent"in e&&!("sessionId"in e));var Po=/^[0-9a-f]{7,64}$/i,bt=(e)=>Po.test(e),De=500,Ge=32000,wo=16000,Lo=128,Do=200,Go=2000,$o=16000,Vo=80,Ho=200,Xo=16000;var Bo=2000;var xt=20000,$e=1024,Ve=2000000;var He=64000,Xe=8000,Ct=4000;var vt=960000;var Fo=999,Wo=1e4,xe=500,Ko=["HOST_UNAVAILABLE","HOST_TIMEOUT","HOST_REJECTED","DISCONNECTED","DISABLED","BAD_PATH","NO_INTEGRATION","NO_SERVICE","SERVICE_FAILED","REQUEST_FAILED","RESPONSE_TOO_LARGE","NO_SESSION","SESSION_BUSY","NOT_GRANTED","NO_DIRECTORY","NOT_FOUND","FILE_TOO_LARGE","DENIED","NO_MODEL","MODEL_FAILED","UNSUPPORTED"],zo=["stopped","starting","ready","failed"],Ur=new Set(Ko),jo=(e)=>Ur.has(e),Qo=(e)=>e&&jo(e)?e:"HOST_REJECTED",Ee=(e)=>{if(e===void 0)return!1;if(e===null||e===!0||e===!1)return!0;if(String(e)===e)return!0;if(Number(e)===e)return Number.isFinite(e);if(Array.isArray(e))return e.every(Ee);if(Object(e)===e)return Object.values(e).every(Ee);return!1},qo=(e)=>Ee(e)&&JSON.stringify(e).length<=Xo,Uo=(e)=>e?.trim().slice(0,Ho)??"",Se=(e)=>{let o=e.id.trim().slice(0,Lo),n=e.title.trim().slice(0,Do),a=e.url.trim().slice(0,Go),i=e.text?.trim().slice(0,$o),c=e.author?.trim().slice(0,Vo),h=e.kind==="pull"?"pull":"issue",m={providerId:e.providerId.trim(),id:o,title:n||o,url:a,kind:h};if(i)m.text=i;if(c)m.author=c;if(h==="pull"){let y=Uo(e.branches?.head),L=Uo(e.branches?.base);if(y&&L)m.branches={head:y,base:L}}if(qo(e.data))m.data=e.data;return m},yt=(e)=>{let o=Se(e);if(e.projectId)o.projectId=e.projectId;if(e.navigation)o.navigation=e.navigation;if(e.worktree)o.worktree=e.worktree;return o},Mt=(e)=>{let o={text:e.text.trim().slice(0,wo)};if(e.send)o.send=!0;return o},kt=(e)=>{if(e===null||!Number.isFinite(e))return null;return Math.min(Fo,Math.max(0,Math.round(e)))},Ut=(e)=>{if(!Number.isFinite(e))return 0;return Math.min(Wo,Math.max(0,Math.ceil(e)))};var Te=(e)=>e.length>0&&e.length<=$e&&!e.includes("\x00")&&!e.includes("\\");var Be=(e)=>{if(!e.startsWith("/")||e.includes("\x00")||e.includes("\\")||e.includes("://"))return!1;if(e.length>Bo)return!1;return!e.split("/").some((n)=>n==="."||n==="..")},Nr=new Set(zo),Nt=(e)=>Boolean(e&&"status"in e&&Nr.has(String(e.status))&&!("body"in e)),Fe=(e)=>Boolean(e&&"status"in e&&"body"in e&&Number.isInteger(e.status)),Pt=(e)=>Boolean(e&&"content"in e&&String(e.content)===e.content),wt=(e)=>Boolean(e&&"written"in e&&e.written===!0),Lt=(e)=>Boolean(e&&"entries"in e&&Array.isArray(e.entries)),Pr=new Set(No),Dt=(e)=>Boolean(e&&"kind"in e&&"size"in e&&Pr.has(String(e.kind))&&Number.isFinite(e.size)),Gt=(e)=>Boolean(e&&"text"in e&&String(e.text)===e.text&&!("status"in e)),wr=new Set(["workspace","shells","ready","directory","session","connection","settings","session-lifecycle","item","resolve","action","service-event","status-control-event","popover-closed","file-open","file-snapshot","file-saved","generate-late","microphone-audio","microphone-ended"]),Lr=(e)=>Object(e)===e?e:null,mt=(e)=>String(e)===e&&e.length>0,Dr=(e)=>{if(!mt(e.id))return null;if(e.ok===!0){let o={channel:S,v:T,type:"result",id:e.id,ok:!0};if(Object(e.payload)===e.payload)o.payload=e.payload;return o}if(e.ok===!1&&mt(e.error))return{channel:S,v:T,type:"result",id:e.id,ok:!1,error:e.error,code:Qo(mt(e.code)?e.code:void 0)};return null},$t=(e)=>{let o=Lr(e);if(!o||o.channel!==S||o.v!==T)return null;if(o.type==="result")return Dr(o);if(!wr.has(String(o.type))||Object(o.payload)!==o.payload)return null;return o};var Yo=(e)=>("key"in e)&&("metaKey"in e)&&("ctrlKey"in e),Gr=(e)=>(e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==="s";class p extends Error{code;constructor(e,o){super(o);this.name="HostRequestError",this.code=e}}var Jo=()=>Promise.reject(new p("BAD_PATH",'Request path must start with "/" and stay on the declared origin.')),We=()=>Promise.reject(new p("BAD_PATH",`File path must be 1 to ${$e} characters without NUL or backslash.`)),Ke=(e)=>{if(e===void 0)return;if(Object(e)!==e||Array.isArray(e)||e.scope!==void 0&&e.scope!=="instance"&&e.scope!=="device")throw new p("HOST_REJECTED",'Storage scope must be "instance" or "device".');return e.scope==="device"?"device":void 0},E=(e)=>(e.value+=1,`oc-${e.value}`),Vt=(e={})=>{let o=e.target??("window"in globalThis?window:null);if(!o)throw new p("HOST_UNAVAILABLE","No window. connectHost runs in a browser frame.");let n=e.acceptSource??((t)=>t===o.parent),a=e.requestTimeoutMs??xt,i=new Set,c=new Set,h=new Set,m=new Set,y=new Set,L=new Set,K=new Set,Z=new Set,se=new Set,ie=new Set,ee=new Set,z=new Set,ae=[],H=null,te=null,ce=new Set,de=new Set,f=null,j=null,it=!1,le=new Map,pe=new Map,ue=new Map,B=!1,_={value:0},u=null,Q=null,Ie=!1,be=!1,io=null,D=null,ao=(t)=>{if(!t)return null;return{sessionId:t.id,phase:t.busy?"started":"completed"}},U=(t)=>{o.parent.postMessage(t,"*")},co=()=>{if(B||o.parent===o||z.size===0||u?.features?.lateGenerateResults!==!0)return;U({channel:S,v:T,type:"generate-late-listen"})},R=(t,r)=>{for(let l of t)try{l(r)}catch(d){console.error(d)}},lo=(t)=>{if(!(t instanceof MessageEvent))return;if(!n(t.source))return;let r=$t(t.data);if(!r)return;if(r.type==="workspace"){let d=pe.get(r.payload.subscriptionId);if(d)R([d],r.payload.snapshot);return}if(r.type==="shells"){let d=ue.get(r.payload.subscriptionId);if(d)R([d],r.payload.snapshot);return}if(r.type==="microphone-audio"){D?.queue.push(r.payload.samples);return}if(r.type==="microphone-ended"){let d=D;if(!d)return;D=null,d.release(),R(d.endedListeners,r.payload.reason);return}if(r.type==="ready"){if(u=r.payload,Q=ao(r.payload.session),R(i,r.payload),R(c,r.payload.directory),R(h,r.payload.session),Q)R(m,Q);if(R(y,r.payload.connection),R(L,r.payload.settings),R(K,r.payload.item),r.payload.block)R(Z,r.payload.block);co();return}if(r.type==="service-event"){R(se,r.payload);return}if(r.type==="generate-late"){if(z.size===0)ae.push(r.payload);else R(z,r.payload);return}if(r.type==="directory"){if(u)u={...u,directory:r.payload.directory};R(c,r.payload.directory);return}if(r.type==="session"){if(u)u={...u,session:r.payload.session};if(!r.payload.session)Q=null;else if(Q?.sessionId!==r.payload.session.id)Q=ao(r.payload.session);R(h,r.payload.session);return}if(r.type==="session-lifecycle"){Q=r.payload,R(m,r.payload);return}if(r.type==="connection"){if(u)u={...u,connection:r.payload.connection};R(y,r.payload.connection);return}if(r.type==="settings"){if(u)u={...u,settings:r.payload.settings};R(L,r.payload.settings);return}if(r.type==="item"){if(u)u={...u,item:r.payload.item};R(K,r.payload.item);return}if(r.type==="status-control-event"){R(ie,r.payload);return}if(r.type==="popover-closed"){R(ee,r.payload);return}if(r.type==="action"){let d=(O)=>{if(!B)U({channel:S,v:T,type:"action-result",id:r.id,payload:O})},A=te;if(!A){d({ok:!1,error:"This extension does not handle background actions."});return}Promise.resolve().then(()=>A(r.payload)).then(()=>d({ok:!0}),(O)=>{let g=(O instanceof Error?O.message:String(O)).trim();d({ok:!1,error:(g||"Action failed.").slice(0,xe)})});return}if(r.type==="file-open"){let d=r.payload;if(j&&vo(j,d))return;j=d,R(ce,r.payload);return}if(r.type==="file-saved"){R(de,r.payload.version);return}if(r.type==="file-snapshot"){let d=(g)=>{if(!B)U({channel:S,v:T,type:"file-snapshot-result",id:r.id,payload:g})},A=(g)=>d({error:(g.trim()||"Could not read the edited file.").slice(0,xe)}),O=f;if(!O){A("This extension does not edit files.");return}Promise.resolve().then(()=>O(r.payload.purpose)).then((g)=>{if(At(g)>we){A(`The file is over ${we} ${"bytes"in g?"bytes":"characters"}.`);return}if(g.version.length>Le){A(`The snapshot version is over ${Le} characters.`);return}d({snapshot:"bytes"in g?{bytes:g.bytes,version:g.version}:{content:g.content,version:g.version}})},(g)=>A(g instanceof Error?g.message:String(g)));return}if(r.type==="resolve"){let d=(O)=>{U({channel:S,v:T,type:"resolve-result",id:r.id,payload:O})},A=H;if(!A){d({error:"This extension does not resolve commands."});return}Promise.resolve().then(()=>A(r.payload)).then((O)=>d({item:O?Se(O):null}),(O)=>{let g=(O instanceof Error?O.message:String(O)).trim();d({error:(g||"Command failed.").slice(0,xe)})});return}let l=le.get(r.id);if(!l)return;if(clearTimeout(l.timer),le.delete(r.id),r.ok){l.resolve(r.payload);return}l.reject(new p(r.code,r.error))};o.addEventListener("message",lo),U({channel:S,v:T,type:"hello"});let M=(t,r=a)=>{if(B||o.parent===o)return Promise.reject(new p("HOST_UNAVAILABLE","No host frame. This page is not in an iframe."));return new Promise((l,d)=>{let A=setTimeout(()=>{le.delete(t.id),d(new p("HOST_TIMEOUT","Host did not answer in time."))},r);le.set(t.id,{resolve:l,reject:d,timer:A}),U(t)})},v=(t)=>M(t).then(()=>{return}),b={channel:S,v:T},at=(t)=>{if(!B&&o.parent!==o)U(t)},po=()=>at({...b,type:"file-save"}),ct=()=>{if(!B&&o.parent!==o)U({...b,type:"microphone-close",id:E(_)})},vr=async()=>{if(D)throw new p("HOST_REJECTED","The microphone is already open in this frame.");if(u?.features?.microphone!==!0)throw new p("UNSUPPORTED","This OpenChamber cannot share the microphone with extensions.");let t=globalThis.AudioContext;if(typeof t!=="function")throw new p("UNSUPPORTED","This frame has no Web Audio.");let r=new t;if(r.sampleRate<Et||r.sampleRate>St)throw r.close().catch(()=>{return}),new p("UNSUPPORTED",`Audio at ${r.sampleRate} Hz is not supported.`);let l=r.state==="suspended"?r.resume().catch(()=>{return}):void 0,d=ho(Math.round(r.sampleRate/4)),A=r.createScriptProcessor(1024,1,1);A.onaudioprocess=(X)=>d.pull(X.outputBuffer.getChannelData(0));let O=r.createMediaStreamDestination();A.connect(O);let g=new Set,_e={queue:d,endedListeners:g,release:()=>{A.onaudioprocess=null,A.disconnect(),d.clear();for(let X of O.stream.getTracks())X.stop();r.close().catch(()=>{return})}};D=_e;try{let X=await M({...b,type:"microphone-open",id:E(_),payload:{sampleRate:r.sampleRate}},Tt);if(!X||!("opened"in X)||X.opened!==!0)throw new p("HOST_REJECTED","Host did not open the microphone.");if(await l,D!==_e)throw new p("DISCONNECTED","The microphone closed while it was opening.")}catch(X){if(D===_e)D=null;throw _e.release(),ct(),X}return{stream:O.stream,close:()=>{if(D!==_e)return;D=null,_e.release(),ct()},onEnded:(X)=>(g.add(X),()=>{g.delete(X)})}},uo=(t)=>{if(!Yo(t)||!Gr(t))return;t.preventDefault(),po()},_o=(t)=>{if(!Yo(t)||t.key!=="Escape"||u?.surface!=="popover"||!u.popover)return;t.preventDefault(),fo(u.popover.id,"escape").catch(()=>{return})},Me=()=>{let t=u?.surface==="popover"?u.popover:void 0;if(!t)return;let r=Ie||be;if(io===r)return;io=r,Ao(t.id,r).catch(()=>{return})},ke=()=>{if(u?.surface!=="popover"||Ie)return;Ie=!0,Me()},Eo=(t)=>{if(u?.surface!=="popover"||t.relatedTarget!==null||!Ie)return;Ie=!1,Me()},So=()=>{if(u?.surface!=="popover"||be)return;be=!0,Me()},To=()=>{if(u?.surface!=="popover"||!be)return;be=!1,Me()},F=(t,r=1024)=>{if(!t.trim()||t.length>r)throw new p("HOST_REJECTED",`Identity must contain 1 to ${r} characters.`)},dt=async(t)=>{if(t.kind!=="projects")F(t.projectId);let r=await M({...b,type:"workspace-read",id:E(_),payload:t});if(!r||!("kind"in r)||!("state"in r)||r.kind!==t.kind)throw new p("HOST_REJECTED","Host did not return workspace data.");return r},lt=async(t,r)=>{if(t.kind!=="projects")F(t.projectId);let l=E(_);pe.set(l,r);try{await v({...b,type:"workspace-subscribe",id:E(_),payload:{subscriptionId:l,query:t}})}catch(d){if(pe.delete(l),!B)U({...b,type:"workspace-unsubscribe",id:E(_),payload:{subscriptionId:l}});throw d}return()=>{if(!pe.delete(l)||B)return;U({...b,type:"workspace-unsubscribe",id:E(_),payload:{subscriptionId:l}})}},yr=async(t,r)=>{if(t.kind==="session")F(t.sessionId);if(t.kind==="project")F(t.projectId);let l=E(_);ue.set(l,r);try{await v({...b,type:"shells-subscribe",id:E(_),payload:{subscriptionId:l,scope:t}})}catch(d){if(ue.delete(l),!B)U({...b,type:"shells-unsubscribe",id:E(_),payload:{subscriptionId:l}});throw d}return()=>{if(!ue.delete(l)||B)return;U({...b,type:"shells-unsubscribe",id:E(_),payload:{subscriptionId:l}})}},Ue=async(t)=>{if("key"in t&&(t.key.length===0||t.key.length>ut))throw new p("HOST_REJECTED","Storage key must contain 1 to 128 characters.");if(t.op==="set"&&!Ee(t.value))throw new p("HOST_REJECTED","Storage values must be JSON.");if(t.op==="set"&&new TextEncoder().encode(JSON.stringify(t.value)).length>_t)throw new p("HOST_REJECTED","Storage value exceeds 64 KiB.");if(t.scope==="device"&&u?.features?.deviceStorage!==!0)throw new p("UNSUPPORTED","This host does not support device storage.");let r=await M({...b,type:"storage",id:E(_),payload:t});if(!r||!("storage"in r)||r.op!==t.op)throw new p("HOST_REJECTED","Host did not return storage data.");return r},fo=(t,r)=>u?.features?.popovers!==!0&&!(u?.surface==="popover"&&u.popover?.id===t)?Promise.reject(new p("UNSUPPORTED","This host does not support popovers.")):v({...b,type:"popover-close",id:E(_),payload:r?{id:t,reason:r}:{id:t}}),Ao=(t,r)=>u?.features?.popovers!==!0&&!(u?.surface==="popover"&&u.popover?.id===t)?Promise.reject(new p("UNSUPPORTED","This host does not support popovers.")):v({...b,type:"popover-anchor",id:E(_),payload:{id:t,active:r}});return o.addEventListener("keydown",_o,!0),o.addEventListener("pointerover",ke),o.addEventListener("pointermove",ke),o.addEventListener("pointerout",Eo),o.addEventListener("focus",So),o.addEventListener("blur",To),{onAction:(t)=>(te=t,()=>{if(te===t)te=null}),listProjects:async()=>{let t=await dt({kind:"projects"});if(t.kind!=="projects")throw new p("HOST_REJECTED","Expected projects.");return t},listWorktrees:async(t)=>{let r=await dt({kind:"worktrees",projectId:t});if(r.kind!=="worktrees")throw new p("HOST_REJECTED","Expected worktrees.");return r},listSessions:async(t)=>{let r=await dt({kind:"sessions",projectId:t});if(r.kind!=="sessions")throw new p("HOST_REJECTED","Expected sessions.");return r},onProjects:(t)=>lt({kind:"projects"},(r)=>{if(r.kind==="projects")t(r)}),onWorktrees:(t,r)=>lt({kind:"worktrees",projectId:t},(l)=>{if(l.kind==="worktrees")r(l)}),onSessions:(t,r)=>lt({kind:"sessions",projectId:t},(l)=>{if(l.kind==="sessions")r(l)}),onRunningShells:(t,r)=>yr(t,r),readShellOutput:async(t,r)=>{F(t,Ne);let l=r?.cursor;if(l!==void 0&&(!Number.isInteger(l)||l<0))throw new p("HOST_REJECTED","Shell output cursor must be a non-negative integer.");let d=r?.tailBytes;if(d!==void 0&&(!Number.isInteger(d)||d<1||d>Pe))throw new p("HOST_REJECTED",`Shell output tailBytes must be an integer between 1 and ${Pe}.`);let O=await M({...b,type:"shell-output",id:E(_),payload:{shellId:t,cursor:l,tailBytes:d}});if(!O||typeof O.output!=="string"||!Number.isFinite(O.cursor))throw new p("HOST_REJECTED","Host did not return shell output.");return O},stopShell:async(t)=>{if(F(t,Ne),(await M({...b,type:"shell-stop",id:E(_),payload:{shellId:t}}))?.stopped!==!0)throw new p("HOST_REJECTED","Host did not stop the shell.");return{stopped:!0}},openSession:async(t)=>{F(t),await v({...b,type:"open-session",id:E(_),payload:{sessionId:t}})},storage:{get:async(t,r)=>{let l=Ke(r),d={op:"get",key:t};if(l)d.scope=l;let A=await Ue(d);return A.op==="get"&&A.found?A.value:void 0},set:async(t,r,l)=>{let d=Ke(l),A={op:"set",key:t,value:r};if(d)A.scope=d;await Ue(A)},delete:async(t,r)=>{let l=Ke(r),d={op:"delete",key:t};if(l)d.scope=l;await Ue(d)},keys:async(t)=>{let r=Ke(t),l={op:"keys"};if(r)l.scope=r;let d=await Ue(l);if(d.op!=="keys")throw new p("HOST_REJECTED","Expected storage keys.");return d.keys}},onReady:(t)=>{if(i.add(t),u)t(u);return()=>{i.delete(t)}},onDirectory:(t)=>{if(c.add(t),u)t(u.directory);return()=>{c.delete(t)}},onSession:(t)=>{if(h.add(t),u)t(u.session);return()=>{h.delete(t)}},onSessionLifecycle:(t)=>{if(m.add(t),Q)t(Q);return()=>{m.delete(t)}},onConnection:(t)=>{if(y.add(t),u)t(u.connection);return()=>{y.delete(t)}},onSettings:(t)=>{if(L.add(t),u)t(u.settings);return()=>{L.delete(t)}},onItem:(t)=>{if(K.add(t),u)t(u.item);return()=>{K.delete(t)}},onBlock:(t)=>{if(Z.add(t),u?.block)t(u.block);return()=>{Z.delete(t)}},onServiceEvent:(t)=>(se.add(t),()=>{se.delete(t)}),onStatusControl:(t)=>(ie.add(t),()=>{ie.delete(t)}),onPopoverClosed:(t)=>(ee.add(t),()=>{ee.delete(t)}),setStatusControls:(t)=>{if(u?.features?.statusControls!==!0)return Promise.reject(new p("UNSUPPORTED","This host does not support status controls."));if(!bo(t))return Promise.reject(new p("HOST_REJECTED","Status controls must have unique bounded ids and valid selected options."));return v({...b,type:"status-controls",id:E(_),payload:{controls:t}})},openPopover:(t)=>{if(u?.features?.popovers!==!0)return Promise.reject(new p("UNSUPPORTED","This host does not support popovers."));if(!ht(t))return Promise.reject(new p("HOST_REJECTED","Popover requests need bounded geometry and JSON data."));return v({...b,type:"popover-open",id:E(_),payload:t})},closePopover:fo,setPopoverAnchorActive:Ao,onResolve:(t)=>(H=t,()=>{if(H===t)H=null}),toast:(t)=>{let r=t.message.trim();if(!r||r.length>De)return Promise.reject(new p("HOST_REJECTED",`Toast message must contain 1 to ${De} characters.`));if(t.copy&&t.copy!==!0&&(!t.copy.text.length||t.copy.text.length>Ge))return Promise.reject(new p("HOST_REJECTED",`Toast copy text must contain 1 to ${Ge} characters.`));return v({channel:S,v:T,type:"toast",id:E(_),payload:{...t,message:r}})},openUrl:(t)=>v({channel:S,v:T,type:"open-url",id:E(_),payload:{url:t}}),openCommit:(t)=>bt(t)?v({channel:S,v:T,type:"open-commit",id:E(_),payload:{sha:t}}):Promise.reject(new p("HOST_REJECTED","Commit id must be 7 to 64 hex characters.")),answerBlock:(t)=>v({channel:S,v:T,type:"block-answer",id:E(_),payload:{text:t.trim().slice(0,Rt)}}),openSurface:(t)=>v({channel:S,v:T,type:"open-surface",id:E(_),payload:{surfaceId:t}}),writeClipboard:(t)=>v({channel:S,v:T,type:"clipboard-write",id:E(_),payload:{text:t}}),compose:(t)=>v({channel:S,v:T,type:"compose",id:E(_),payload:t}),attach:(t)=>v({channel:S,v:T,type:"attach",id:E(_),payload:Se(t)}),startSession:async(t)=>{if(t.projectId!==void 0)F(t.projectId);let r=t.worktree;if(r&&r!==!0)if(r.kind==="existing")F(r.directory);else{if(r.name!==void 0)F(r.name,200);if(r.baseBranch!==void 0)F(r.baseBranch,200)}let l=await M({channel:S,v:T,type:"start-session",id:E(_),payload:yt(t)},e.requestTimeoutMs??180000);if(!gt(l))throw new p("HOST_REJECTED","Host did not return a session.");return l},prompt:(t)=>M({channel:S,v:T,type:"prompt",id:E(_),payload:Mt(t)}).then((r)=>{if(!It(r))throw new p("HOST_REJECTED","Host did not return a prompt result.");return r}),sessionLink:(t)=>v({channel:S,v:T,type:"session-link",id:E(_),payload:Se(t)}),close:()=>v({channel:S,v:T,type:"close",id:E(_)}),oauthStart:()=>v({channel:S,v:T,type:"oauth-start",id:E(_)}),oauthDisconnect:()=>v({channel:S,v:T,type:"oauth-disconnect",id:E(_)}),request:(t)=>(Be(t.path)?M({channel:S,v:T,type:"request",id:E(_),payload:t}):Jo()).then((r)=>{if(!Fe(r))throw new p("HOST_REJECTED","Host request result was empty.");return r}),serviceRequest:(t)=>(Be(t.path)?M({channel:S,v:T,type:"service-request",id:E(_),payload:t}):Jo()).then((r)=>{if(!Fe(r))throw new p("HOST_REJECTED","Host service request result was empty.");return r}),serviceStatus:()=>M({channel:S,v:T,type:"service-status",id:E(_)}).then((t)=>{if(!Nt(t))throw new p("HOST_REJECTED","Host did not return service status.");return t}),readFile:(t)=>(Te(t)?M({channel:S,v:T,type:"file-read",id:E(_),payload:{path:t}}):We()).then((r)=>{if(!Pt(r))throw new p("HOST_REJECTED","Host did not return file content.");return r}),writeFile:(t,r)=>{if(!Te(t))return We();if(r.length>Ve)return Promise.reject(new p("FILE_TOO_LARGE",`Content is over ${Ve} characters.`));return M({channel:S,v:T,type:"file-write",id:E(_),payload:{path:t,content:r}}).then((l)=>{if(!wt(l))throw new p("HOST_REJECTED","Host did not confirm the write.");return l})},listDir:(t)=>(Te(t)?M({channel:S,v:T,type:"file-list",id:E(_),payload:{path:t}}):We()).then((r)=>{if(!Lt(r))throw new p("HOST_REJECTED","Host did not return directory entries.");return r}),stat:(t)=>(Te(t)?M({channel:S,v:T,type:"file-stat",id:E(_),payload:{path:t}}):We()).then((r)=>{if(!Dt(r))throw new p("HOST_REJECTED","Host did not return file status.");return r}),generate:(t)=>{let r=t.prompt.trim(),l=t.system?.trim();if(r.length===0||r.length>He)return Promise.reject(new p("HOST_REJECTED",`Prompt must be 1 to ${He} characters.`));if(l!==void 0&&(l.length===0||l.length>Xe))return Promise.reject(new p("HOST_REJECTED",`System prompt must be 1 to ${Xe} characters.`));let d=t.maxOutputTokens===void 0?void 0:Math.min(Ct,Math.max(1,Math.floor(t.maxOutputTokens)));if(d!==void 0&&!Number.isFinite(d))return Promise.reject(new p("HOST_REJECTED","maxOutputTokens must be a number."));let A={prompt:r};if(l!==void 0)A.system=l;if(d!==void 0)A.maxOutputTokens=d;return M({channel:S,v:T,type:"generate",id:E(_),payload:A},e.requestTimeoutMs??vt).then((O)=>{if(!Gt(O))throw new p("HOST_REJECTED","Host did not return generated text.");return O})},onLateGenerateResult:(t)=>{z.add(t);for(let r of ae.splice(0))R([t],r);return co(),()=>{z.delete(t)}},openMicrophone:vr,setBadge:(t)=>v({channel:S,v:T,type:"badge",id:E(_),payload:{count:kt(t)}}),setHeight:(t)=>v({channel:S,v:T,type:"resize",id:E(_),payload:{height:Ut(t)}}),onFileOpen:(t)=>{if(ce.add(t),!it)it=!0,o.addEventListener("keydown",uo,!0);if(j)t(j);return()=>{ce.delete(t)}},onFileSnapshot:(t)=>(f=t,()=>{if(f===t)f=null}),onFileSaved:(t)=>(de.add(t),()=>{de.delete(t)}),reportFileChange:(t)=>at({...b,type:"file-change",payload:{dirty:t.dirty,edited:t.edited}}),requestFileSave:po,reportFileUnsupported:()=>at({...b,type:"file-unsupported"}),dispose:()=>{for(let t of pe.keys())U({...b,type:"workspace-unsubscribe",id:E(_),payload:{subscriptionId:t}});pe.clear();for(let t of ue.keys())U({...b,type:"shells-unsubscribe",id:E(_),payload:{subscriptionId:t}});if(ue.clear(),D)ct(),D.release(),D=null;if(B=!0,H=null,te=null,f=null,ce.clear(),de.clear(),it)o.removeEventListener("keydown",uo,!0);o.removeEventListener("message",lo),o.removeEventListener("keydown",_o,!0),o.removeEventListener("pointerover",ke),o.removeEventListener("pointermove",ke),o.removeEventListener("pointerout",Eo),o.removeEventListener("focus",So),o.removeEventListener("blur",To);for(let t of le.values())clearTimeout(t.timer),t.reject(new p("HOST_UNAVAILABLE","Host client was disposed."));le.clear(),i.clear(),c.clear(),h.clear(),m.clear(),y.clear(),L.clear(),K.clear(),Z.clear(),se.clear(),ie.clear(),ee.clear(),z.clear(),ae.length=0}}};var Zo=["browser.open","browser.snapshot","browser.click","browser.type","browser.select","browser.scroll","browser.back","browser.forward","browser.inspect","browser.capture","browser.resize","browser.close"];var wn=new Set(Zo);var er=["none","agent","user"];var Dn=new Set(er);var $r=[["--oc-bg","background"],["--oc-elevated","elevated"],["--oc-fg","foreground"],["--oc-muted","muted"],["--oc-subtle","subtle"],["--oc-border","border"],["--oc-hover","hover"],["--oc-selection","selection"],["--oc-focus","focus"],["--oc-primary","primary"],["--oc-muted-surface","mutedSurface"],["--oc-elevated-fg","elevatedForeground"],["--oc-active","active"],["--oc-selection-fg","selectionForeground"],["--oc-primary-fg","primaryForeground"],["--oc-primary-text","primaryText"],["--oc-success-text","successText"],["--oc-warning-text","warningText"],["--oc-error-text","errorText"],["--oc-info-text","infoText"],["--oc-success","success"],["--oc-warning","warning"],["--oc-error","error"],["--oc-info","info"],["--oc-font","font"],["--oc-mono","mono"],["--oc-radius","radius"],["--surface-background","background"],["--surface-elevated","elevated"],["--surface-foreground","foreground"],["--surface-muted-foreground","muted"],["--surface-subtle","subtle"],["--interactive-border","border"],["--interactive-hover","hover"],["--interactive-selection","selection"],["--interactive-focus-ring","focus"],["--primary","primary"],["--surface-muted","mutedSurface"],["--surface-elevated-foreground","elevatedForeground"],["--interactive-active","active"],["--interactive-selection-foreground","selectionForeground"],["--primary-foreground","primaryForeground"],["--primary-text","primaryText"],["--success-text","successText"],["--warning-text","warningText"],["--error-text","errorText"],["--info-text","infoText"],["--status-success","success"],["--status-warning","warning"],["--status-error","error"],["--status-info","info"],["--font-sans","font"],["--font-mono","mono"],["--radius","radius"]],Vr=[["--oc-syntax-keyword","--syntax-keyword","syntaxKeyword"],["--oc-syntax-string","--syntax-string","syntaxString"],["--oc-syntax-number","--syntax-number","syntaxNumber"],["--oc-syntax-function","--syntax-function","syntaxFunction"],["--oc-syntax-type","--syntax-type","syntaxType"],["--oc-syntax-comment","--syntax-comment","syntaxComment"],["--oc-syntax-variable","--syntax-variable","syntaxVariable"],["--oc-syntax-operator","--syntax-operator","syntaxOperator"]],tr=(e,o)=>{o.style.colorScheme=e.mode;for(let[n,a]of $r)o.style.setProperty(n,e.tokens[a]);for(let[n,a,i]of Vr){let c=e.tokens[i]??"";o.style.setProperty(n,c),o.style.setProperty(a,c)}o.style.setProperty("font-family",e.tokens.font),o.style.setProperty("font-size",e.tokens.fontSize??"0.875rem"),o.style.setProperty("line-height","1.45"),o.style.setProperty("color",e.tokens.foreground)},Ht=(e,o)=>{if(tr(e.theme,o),o.dataset)o.dataset.ocSurface=e.surface,o.dataset.ocTheme=e.theme.mode};var Hr={"surface-background":"bg","surface-elevated":"elevated","surface-elevated-foreground":"elevated-fg","surface-foreground":"fg","surface-muted-foreground":"muted","surface-muted":"muted-surface","surface-subtle":"subtle","interactive-border":"border","interactive-hover":"hover","interactive-active":"active","interactive-selection":"selection","interactive-selection-foreground":"selection-fg","interactive-focus-ring":"focus",primary:"primary","primary-foreground":"primary-fg","primary-text":"primary-text","success-text":"success-text","warning-text":"warning-text","error-text":"error-text","info-text":"info-text","status-success":"success","status-warning":"warning","status-error":"error","status-info":"info","font-sans":"font","font-mono":"mono",radius:"radius"},I=(e,o)=>`var(--${e}, var(--oc-${Hr[e]}, ${o}))`,Y=I("surface-background","transparent"),je=I("surface-elevated","transparent"),fe=I("surface-elevated-foreground","inherit"),G=I("surface-foreground","inherit"),x=I("surface-muted-foreground","gray"),Xr=I("surface-muted","transparent"),oe=I("interactive-border","currentColor"),N=I("interactive-hover","transparent"),re=I("interactive-active","transparent"),Xt=I("interactive-selection","transparent"),Bt=I("interactive-selection-foreground","inherit"),q=I("primary","currentColor"),Ft=I("primary-text","inherit"),Wt=I("error-text","inherit"),Br=I("font-sans","inherit"),Kt=I("font-mono","monospace"),sr=I("radius","9px"),zt=`calc(${sr} - 2px)`,or=`calc(${sr} - 4px)`,C=(e,o,n="transparent")=>`color-mix(in srgb, ${e} ${o}%, ${n})`,rr=`background-image: linear-gradient(${N}, ${N});`,jt=(e,o="0.5px")=>`box-shadow: inset 0 0 0 ${o} ${e}, var(--oc-sdk-field-lift);`,Qt="border-color: var(--oc-sdk-edge); box-shadow: var(--oc-sdk-raised-lift);",nr="box-shadow: var(--oc-sdk-lit);",qt=`inset 0 0.5px 0 0 ${C(G,8)}, 0 1px 2px 0 rgb(0 0 0 / 0.4)`,Fr=`
:root {
  --oc-sdk-edge: ${C(G,16)};
  --oc-sdk-field-bg: ${je};
  --oc-sdk-raised-bg: ${Y};
  --oc-sdk-field-lift: inset 0 1px 2px 0 rgb(0 0 0 / 0.04);
  --oc-sdk-raised-lift: 0 1px 1.5px 0 rgb(0 0 0 / 0.08);
  --oc-sdk-lit: inset 0 1px 0 0 rgb(255 255 255 / 0.2), 0 1px 1.5px 0 rgb(0 0 0 / 0.1);
  --oc-sdk-float-edge: rgb(0 0 0 / 0.14);
  --oc-sdk-float: inset 0 1px 0 0 rgb(255 255 255 / 0.7), 0 1px 2px -0.5px rgb(0 0 0 / 0.06), 0 4px 8px -2px rgb(0 0 0 / 0.08), 0 12px 20px -4px rgb(0 0 0 / 0.06);
}
:root[data-oc-theme="dark"] {
  --oc-sdk-edge: ${C(G,14)};
  --oc-sdk-field-bg: ${C(Y,50,je)};
  --oc-sdk-raised-bg: ${je};
  --oc-sdk-field-lift: ${qt};
  --oc-sdk-raised-lift: ${qt};
  --oc-sdk-lit: ${qt};
  --oc-sdk-float-edge: rgb(0 0 0 / 0.55);
  --oc-sdk-float: inset 0 1px 0 0 rgb(255 255 255 / 0.04), inset 0 0 0 0.5px rgb(255 255 255 / 0.08), 0 8px 16px 0 rgb(0 0 0 / 0.25), 0 4px 8px 0 rgb(0 0 0 / 0.25);
}`,ze=(e)=>{let o=I(`status-${e}`,"currentColor");return`
.oc-sdk[data-tone="${e}"], .oc-sdk [data-tone="${e}"] { --oc-sdk-tone: ${o}; --oc-sdk-tone-text: ${I(`${e}-text`,"inherit")}; }`},s=(e)=>`calc(${e}rem / 14)`,Wr=`
.oc-sdk { box-sizing: border-box; font-size: 0.875rem; line-height: 1.45; }
.oc-sdk *, .oc-sdk *::before, .oc-sdk *::after { box-sizing: border-box; }
/* :where() keeps the reset at zero specificity so every primitive class below overrides it. */
:where(.oc-sdk) :where(button, input, textarea), :where(button.oc-sdk, input.oc-sdk, textarea.oc-sdk) { font: inherit; color: inherit; margin: 0; }
:where(.oc-sdk) :where(button), :where(button.oc-sdk) { cursor: pointer; background: none; border: 0; padding: 0; }
.oc-sdk button:disabled, button.oc-sdk:disabled, .oc-sdk[aria-disabled="true"], .oc-sdk [aria-disabled="true"] { opacity: .5; pointer-events: none; }

.oc-sdk-btn { display: inline-flex; align-items: center; justify-content: center; gap: ${s(8)}; height: ${s(32)}; padding: 0 ${s(12)}; border: 1px solid transparent; font-size: 0.875rem; font-weight: 500; line-height: 1; white-space: nowrap; }
.oc-sdk-btn[data-size="sm"] { gap: ${s(6)}; height: ${s(28)}; padding: 0 ${s(10)}; font-size: 0.8125rem; }
.oc-sdk-btn[data-size="xs"] { gap: ${s(4)}; height: ${s(24)}; padding: 0 ${s(8)}; font-size: 0.75rem; }
.oc-sdk-btn[data-loading="true"] { opacity: .5; pointer-events: none; }
.oc-sdk-btn > .oc-sdk-spinner-ring { width: ${s(14)}; height: ${s(14)}; }

.oc-sdk-field { display: flex; flex-direction: column; gap: ${s(4)}; min-width: 0; }
.oc-sdk-field-label { font-size: 0.8125rem; font-weight: 500; }
.oc-sdk-field-note { font-size: 0.75rem; }
.oc-sdk-input { display: block; width: 100%; min-width: 0; height: ${s(32)}; padding: 0 ${s(10)}; border: 0; font-size: 0.875rem; line-height: 1.45; appearance: none; }
textarea.oc-sdk-input { height: auto; padding: ${s(8)} ${s(10)}; resize: vertical; }

.oc-sdk-search { position: relative; min-width: 0; }
.oc-sdk-search .oc-sdk-input { padding-left: ${s(34)}; padding-right: ${s(34)}; }
.oc-sdk-search-icon { position: absolute; left: ${s(11)}; top: 50%; transform: translateY(-50%); pointer-events: none; }
.oc-sdk-search-clear { position: absolute; right: ${s(6)}; top: 50%; transform: translateY(-50%); display: none; align-items: center; justify-content: center; width: ${s(24)}; height: ${s(24)}; }
.oc-sdk-search[data-active="true"] .oc-sdk-search-clear { display: inline-flex; }

.oc-sdk-select { position: relative; display: flex; flex-direction: column; gap: ${s(4)}; min-width: 0; }
.oc-sdk-trigger { display: inline-flex; align-items: center; gap: ${s(6)}; align-self: flex-start; width: auto; max-width: 100%; min-width: 0; height: ${s(28)}; padding: 0 ${s(10)}; border: 1px solid transparent; font-size: 0.8125rem; text-align: left; }
.oc-sdk-trigger-value { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-sdk-trigger-chevron { flex: 0 0 auto; }
.oc-sdk-popup { position: fixed; z-index: 50; display: flex; flex-direction: column; gap: ${s(2)}; min-width: ${s(160)}; max-width: calc(100vw - ${s(16)}); max-height: min(${s(320)}, calc(100vh - ${s(16)})); overflow: auto; padding: ${s(4)}; border: 1px solid transparent; }
.oc-sdk-popup-search { flex: 0 0 auto; padding: ${s(2)} ${s(2)} ${s(4)}; }
.oc-sdk-popup-search .oc-sdk-input { height: ${s(28)}; font-size: 0.8125rem; }
.oc-sdk-option { display: flex; align-items: center; gap: ${s(8)}; width: 100%; padding: ${s(6)} ${s(8)}; font-size: 0.8125rem; text-align: left; }
.oc-sdk-option-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-sdk-option-hint { flex: 0 0 auto; font-size: 0.75rem; }
.oc-sdk-option-check { flex: 0 0 auto; display: inline-flex; width: ${s(14)}; visibility: hidden; }
.oc-sdk-option[aria-selected="true"] > .oc-sdk-option-check { visibility: visible; }
.oc-sdk-popup-empty { padding: ${s(8)}; font-size: 0.8125rem; }

.oc-sdk-check { display: inline-flex; align-items: flex-start; gap: ${s(8)}; width: 100%; text-align: left; }
.oc-sdk-check-box { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: ${s(14)}; height: ${s(14)}; margin-top: ${s(3)}; border: 1px solid transparent; }
.oc-sdk-check-box > svg { display: none; }
.oc-sdk-check[aria-checked="true"] .oc-sdk-check-box > svg { display: block; }
.oc-sdk-check-thumb { flex: 0 0 auto; position: relative; width: ${s(36)}; height: ${s(20)}; --oc-sdk-thumb-travel: ${s(16)}; }
.oc-sdk-check-thumb::after { content: ""; position: absolute; top: ${s(2)}; left: ${s(2)}; width: ${s(16)}; height: ${s(16)}; }
.oc-sdk-check-text { display: flex; flex-direction: column; min-width: 0; }
.oc-sdk-check-label { font-size: 0.875rem; }
.oc-sdk-check-desc { font-size: 0.75rem; }

.oc-sdk-tabs { display: inline-flex; gap: ${s(2)}; padding: ${s(2)}; max-width: 100%; overflow: auto; }
.oc-sdk-tab { display: inline-flex; align-items: center; gap: ${s(6)}; height: ${s(28)}; padding: 0 ${s(10)}; border: 1px solid transparent; font-size: 0.8125rem; font-weight: 500; white-space: nowrap; }
.oc-sdk-tab-count { font-size: 0.75rem; font-variant-numeric: tabular-nums; }

.oc-sdk-badge { display: inline-flex; align-items: center; padding: ${s(1)} ${s(6)}; font-size: ${s(11)}; font-weight: 500; line-height: ${s(16)}; white-space: nowrap; }

.oc-sdk-list { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.oc-sdk-row { display: flex; align-items: center; gap: ${s(8)}; width: 100%; padding: ${s(6)} ${s(8)}; text-align: left; }
.oc-sdk-row-lead { flex: 0 0 auto; width: ${s(64)}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.75rem; }
.oc-sdk-row-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.oc-sdk-row-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-sdk-row-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.75rem; }
.oc-sdk-row-meta { flex: 0 0 auto; font-size: 0.75rem; font-variant-numeric: tabular-nums; }
.oc-sdk-list-empty { padding: ${s(16)} ${s(8)}; text-align: center; font-size: 0.8125rem; }

.oc-sdk-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: ${s(4)}; padding: ${s(40)} ${s(16)}; text-align: center; }
.oc-sdk-empty-title { margin: 0; font-size: 0.8125rem; font-weight: 600; }
.oc-sdk-empty-body { margin: 0; max-width: 32rem; font-size: 0.8125rem; }
.oc-sdk-empty-action { margin-top: ${s(12)}; }

@keyframes oc-sdk-spin { to { transform: rotate(360deg); } }
.oc-sdk-spinner { display: inline-flex; align-items: center; gap: ${s(8)}; font-size: 0.8125rem; }
.oc-sdk-spinner-ring { width: ${s(16)}; height: ${s(16)}; border: 2px solid transparent; animation: oc-sdk-spin .8s linear infinite; }
.oc-sdk-spinner[data-size="sm"] .oc-sdk-spinner-ring { width: ${s(12)}; height: ${s(12)}; }

.oc-sdk-banner { display: flex; align-items: flex-start; gap: ${s(12)}; padding: ${s(8)} ${s(12)}; border: 1px solid transparent; }
.oc-sdk-banner-text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: ${s(2)}; }
.oc-sdk-banner-title { font-size: 0.8125rem; font-weight: 500; }
.oc-sdk-banner-body { font-size: 0.8125rem; }
.oc-sdk-banner-action { flex: 0 0 auto; }

.oc-sdk-separator { display: flex; align-items: center; gap: ${s(8)}; width: 100%; margin: ${s(8)} 0; font-size: 0.75rem; }
.oc-sdk-separator::before, .oc-sdk-separator::after { content: ""; flex: 1 1 auto; height: 1px; }
.oc-sdk-separator[data-labeled="false"]::after { display: none; }
.oc-sdk-popup > .oc-sdk-separator { margin: ${s(4)} 0; }

.oc-sdk-progress { display: flex; flex-direction: column; gap: ${s(4)}; min-width: 0; }
.oc-sdk-progress-label { display: flex; justify-content: space-between; font-size: 0.75rem; font-variant-numeric: tabular-nums; }
.oc-sdk-progress-track { height: ${s(6)}; overflow: hidden; }
.oc-sdk-progress-fill { height: 100%; transform-origin: left; transition: transform 200ms ease-out; }
.oc-sdk-progress-value { display: inline-flex; align-items: center; gap: ${s(2)}; }
.oc-sdk-progress[data-done="true"] .oc-sdk-progress-value { font-weight: 600; }

.oc-sdk-menu { position: relative; display: inline-flex; }

.oc-sdk-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.oc-sdk-text img { display: block; max-width: 100%; margin: ${s(8)} 0; }

/* Under a finger the controls reach the app's touch sizes: rows and options 44px like its sheets, every other
   control at least 36px. Inputs keep 16px text, below which iOS zooms the page on focus. */
@media (pointer: coarse) {
  .oc-sdk-btn, .oc-sdk-input { height: ${s(40)}; }
  .oc-sdk-btn[data-size="sm"], .oc-sdk-btn[data-size="xs"], .oc-sdk-trigger, .oc-sdk-tab, .oc-sdk-popup-search .oc-sdk-input { height: ${s(36)}; }
  .oc-sdk-input, .oc-sdk-popup-search .oc-sdk-input { font-size: max(16px, 0.875rem); }
  .oc-sdk-search-clear { width: ${s(36)}; height: ${s(36)}; right: 0; }
  .oc-sdk-row, .oc-sdk-option { min-height: ${s(44)}; }
  .oc-sdk-check { min-height: ${s(36)}; padding: ${s(8)} 0; }
}
`,ir=`${Fr}
.oc-sdk { color: ${G}; font-family: ${Br}; }
.oc-sdk :focus-visible, .oc-sdk:focus-visible { outline: none; }
.oc-sdk :where(button, a[href], [role="button"], [role="tab"], [role="option"]):focus-visible, button.oc-sdk:focus-visible { ${rr} }
.oc-sdk-mono { font-family: ${Kt}; }
.oc-sdk-muted { color: ${x}; }
${ze("success")}${ze("warning")}${ze("error")}${ze("info")}
.oc-sdk[data-tone="primary"], .oc-sdk [data-tone="primary"] { --oc-sdk-tone: ${q}; --oc-sdk-tone-text: ${Ft}; }

.oc-sdk-btn { border-radius: ${zt}; transition: background 150ms ease-out, color 150ms ease-out; }
.oc-sdk-btn[data-size="xs"] { border-radius: ${or}; }
.oc-sdk-btn[data-variant="default"] { color: ${Ft}; background: ${C(q,10,Y)}; border-color: ${C(q,12)}; ${nr} }
.oc-sdk-btn[data-variant="default"]:hover { background: ${C(q,16,Y)}; }
.oc-sdk-btn[data-variant="default"]:active { background: ${C(q,22,Y)}; box-shadow: none; }
.oc-sdk-btn[data-variant="secondary"] { background: ${Xr}; color: var(--oc-fg); }
.oc-sdk-btn[data-variant="secondary"]:hover { background-image: linear-gradient(${N}, ${N}); }
.oc-sdk-btn[data-variant="secondary"]:active { background-image: linear-gradient(${re}, ${re}); }
.oc-sdk-btn[data-variant="outline"] { background: var(--oc-sdk-raised-bg); color: ${fe}; ${Qt} }
.oc-sdk-btn[data-variant="outline"]:hover { background-image: linear-gradient(${N}, ${N}); }
.oc-sdk-btn[data-variant="outline"]:active { background-image: linear-gradient(${re}, ${re}); box-shadow: none; }
.oc-sdk-btn[data-variant="ghost"] { background: transparent; }
.oc-sdk-btn[data-variant="ghost"]:hover { background: ${N}; }
.oc-sdk-btn[data-variant="ghost"]:active { background: ${re}; }
.oc-sdk-btn[data-variant="destructive"] { --oc-sdk-tone: ${I("status-error","red")}; color: ${Wt}; background: ${C("var(--oc-sdk-tone)",7,Y)}; border-color: ${C("var(--oc-sdk-tone)",12)}; ${nr} }
.oc-sdk-btn[data-variant="destructive"]:hover { background: ${C("var(--oc-sdk-tone)",9,Y)}; }
.oc-sdk-btn[data-variant="destructive"]:active { background: ${C("var(--oc-sdk-tone)",11,Y)}; box-shadow: none; }

.oc-sdk-field-note { color: ${x}; }
.oc-sdk-field[data-invalid="true"] .oc-sdk-field-note { color: ${Wt}; }
.oc-sdk-input { border-radius: ${zt}; background: var(--oc-sdk-field-bg); color: ${fe}; ${jt("var(--oc-sdk-edge)")} transition: background 150ms ease-out; }
.oc-sdk-input::placeholder { color: ${x}; }
.oc-sdk-input:hover:not(:focus) { background-image: linear-gradient(${N}, ${N}); }
.oc-sdk-input:focus, .oc-sdk-input:focus-visible { ${jt(C(G,26),"1px")} }
.oc-sdk-field[data-invalid="true"] .oc-sdk-input, .oc-sdk-field[data-invalid="true"] .oc-sdk-input:focus { ${jt(I("status-error","red"),"1px")} }
.oc-sdk-input[data-mono="true"] { font-family: ${Kt}; }

.oc-sdk-search-icon { color: ${x}; }
.oc-sdk-search[data-active="true"] .oc-sdk-search-icon { color: ${q}; }
.oc-sdk-search-clear { border-radius: ${or}; color: ${x}; }
.oc-sdk-search-clear:hover { background: ${N}; color: ${G}; }

.oc-sdk-trigger { border-radius: ${zt}; background: var(--oc-sdk-raised-bg); color: ${fe}; ${Qt} transition: background 150ms ease-out; }
.oc-sdk-trigger:hover { background-image: linear-gradient(${N}, ${N}); }
.oc-sdk-trigger[aria-expanded="true"] { background-image: linear-gradient(${re}, ${re}); }
.oc-sdk-trigger-value[data-empty="true"] { color: ${x}; }
.oc-sdk-trigger-chevron { color: ${x}; }
/* The app's floating level: the glass edge (a hairline ring and a lit top line, dark outside and light inside in dark themes) over soft shadows. The outer ring is the border, over the page like the app's. */
.oc-sdk-popup { --surface-foreground: ${fe}; border-color: var(--oc-sdk-float-edge); border-radius: 12px; background: ${je}; background-clip: padding-box; color: ${fe}; box-shadow: var(--oc-sdk-float); }
.oc-sdk-option { border-radius: 8px; }
.oc-sdk-option[data-active="true"] { background: ${N}; }
/* A selected option shows a check mark in the text colour, like the app's own pickers. Options without the mark come
   from bundles built before it existed and keep the selection fill as their only sign of the choice. */
.oc-sdk-option[aria-selected="true"]:not([data-mark]) { background: ${Xt}; color: ${Bt}; }
.oc-sdk-option-check { color: ${G}; }
.oc-sdk-option[data-destructive="true"] { color: ${Wt}; }
.oc-sdk-option[data-destructive="true"][data-active="true"] { background: ${C(I("status-error","red"),10)}; }
.oc-sdk-option-hint { color: ${x}; }
.oc-sdk-popup-empty { color: ${x}; }

/* Checked stays neutral: the mark carries the state, and the primary colour stays with primary actions. */
.oc-sdk-check-box { border-color: ${oe}; border-radius: 4px; color: ${G}; transition: border-color 150ms ease-out; }
.oc-sdk-check[aria-checked="true"] .oc-sdk-check-box { border-color: ${C(G,60,oe)}; }
.oc-sdk-check-thumb { border-radius: 9999px; background: ${oe}; transition: background 150ms ease-out; }
.oc-sdk-check-thumb::after { border-radius: 9999px; background: ${Y}; transition: transform 150ms ease-out; }
.oc-sdk-check[aria-checked="true"] .oc-sdk-check-thumb { background: ${q}; }
.oc-sdk-check[aria-checked="true"] .oc-sdk-check-thumb::after { transform: translateX(var(--oc-sdk-thumb-travel, 16px)); }
.oc-sdk-check:focus-visible { box-shadow: none; }
.oc-sdk-check:focus-visible .oc-sdk-check-box, .oc-sdk-check:focus-visible .oc-sdk-check-thumb { ${rr} }
.oc-sdk-check-desc { color: ${x}; }

.oc-sdk-tabs { border-radius: 10px; }
.oc-sdk-tabs[data-track="true"] { background: ${C(G,4)}; box-shadow: inset 0 1px 2px 0 rgb(0 0 0 / 0.16); }
.oc-sdk-tab { border-radius: 8px; color: ${x}; transition: color 150ms ease-out, background 150ms ease-out; }
.oc-sdk-tab:hover { color: ${G}; }
.oc-sdk-tab[aria-selected="true"] { color: ${Bt}; background: ${Xt}; border-color: ${oe}; }
.oc-sdk-tabs[data-track="true"] .oc-sdk-tab[aria-selected="true"] { color: ${fe}; background: var(--oc-sdk-raised-bg); ${Qt} }
.oc-sdk-tab-count { color: ${x}; }

/* The app's neutral badge: a step of the text colour, the same in every theme. */
.oc-sdk-badge { border-radius: 9999px; background: ${C(G,6)}; color: ${x}; }
.oc-sdk-badge[data-tone] { color: var(--oc-sdk-tone-text, var(--oc-sdk-tone)); background: ${C("var(--oc-sdk-tone)",15)}; }

.oc-sdk-row { border-radius: 6px; transition: background 120ms ease-out; }
.oc-sdk-row:hover, .oc-sdk-row[data-active="true"] { background: ${N}; }
.oc-sdk-row[aria-selected="true"] { background: ${Xt}; color: ${Bt}; }
.oc-sdk-row-lead { font-family: ${Kt}; color: ${x}; }
.oc-sdk-row-sub { color: ${x}; }
.oc-sdk-row-meta { color: ${x}; }
.oc-sdk-row[aria-selected="true"] .oc-sdk-row-lead, .oc-sdk-row[aria-selected="true"] .oc-sdk-row-sub, .oc-sdk-row[aria-selected="true"] .oc-sdk-row-meta { color: inherit; opacity: .75; }
.oc-sdk-list-empty { color: ${x}; }

.oc-sdk-empty-body { color: ${x}; }

.oc-sdk-spinner { color: ${x}; }
.oc-sdk-spinner-ring { border-color: ${oe}; border-top-color: ${q}; border-radius: 9999px; }

/* Set apart by its tint alone, like the app's banners. */
.oc-sdk-banner { border-color: transparent; border-radius: 8px; background: ${C("var(--oc-sdk-tone)",10)}; }
.oc-sdk-banner-title { color: var(--oc-sdk-tone-text, var(--oc-sdk-tone)); }
.oc-sdk-banner-body { color: ${x}; }

.oc-sdk-separator { color: ${x}; }
.oc-sdk-separator::before, .oc-sdk-separator::after { background: ${C(oe,40)}; }

.oc-sdk-progress-label { color: ${x}; }
/* The app's progress: a groove a step of the text colour, green once done. Older bundles mark done only through aria-valuenow. */
.oc-sdk-progress-track { border-radius: 9999px; background: ${C(G,6)}; }
.oc-sdk-progress-fill { border-radius: 9999px; background: var(--oc-sdk-tone, ${q}); }
.oc-sdk-progress-track[aria-valuenow="100"] > .oc-sdk-progress-fill:not([data-tone]) { background: ${I("status-success","currentColor")}; }
.oc-sdk-progress[data-done="true"] .oc-sdk-progress-value { color: ${I("success-text","inherit")}; }

.oc-sdk-text a { color: ${Ft}; text-decoration: underline; text-underline-offset: 2px; }
.oc-sdk-text img { border-radius: 8px; border: 1px solid ${C(oe,60)}; }
`,k=`
${pt}
${Wr}
${ir}`;var ve={saved:!1,providers:[],providerOrder:[],windows:{},collapsedProviders:[],collapsedQuota:{},hiddenBalances:[],cutoffPercent:10,resetTime:"relative",quotaDisplay:"remaining",encounteredBridgeProviders:[],initializedBridgeWindows:[],explicitProviderSelections:[],explicitWindowSelections:[]};var ye=[{id:"openrouter",connectionId:"bridge-openrouter",kind:"openrouter",label:"OpenRouter"},{id:"opencode-go",connectionId:"bridge-opencode-go",kind:"opencode-go",label:"OpenCode Go"},{id:"opencode",connectionId:"bridge-opencode-zen",kind:"opencode-zen",label:"OpenCode Zen"},{id:"openai",connectionId:"bridge-codex",kind:"codex",label:"OpenAI"},{id:"tavily",connectionId:"bridge-tavily",kind:"tavily",label:"Tavily"},{id:"exa",connectionId:"bridge-exa",kind:"exa",label:"Exa"}],w_=ye.map((e)=>e.id),ar="Exa needs a Team Management service key in OpenCode to read credits.",L_=new Map(ye.map((e)=>[e.id,e])),D_=ye.map((e)=>e.connectionId);var Ze=(e,o)=>{let n=new Set,a=[];for(let i of o)if(e.includes(i)&&!n.has(i))a.push(i),n.add(i);for(let i of e)if(!n.has(i))a.push(i),n.add(i);return a},Jt=(e,o)=>!e.saved&&!e.explicitProviderSelections.includes(o)||e.providers.includes(o),Oe=(e,o,n)=>!e.saved&&!e.explicitWindowSelections.includes(o)&&!e.initializedBridgeWindows.includes(o)||(e.windows[o]??[]).includes(n);var cr="The OpenCode plugin is unavailable; showing the last reading.",dr="The OpenCode plugin is not connected. If you just approved the extension, restart OpenCode or OpenChamber.",lr="Waiting for the next scheduled refresh.";var qr=(e)=>e.state==="unconfigured"||e.error?.code==="not_configured",Zt=(e)=>{let o=e.error?.message??"";return e.state==="error"&&e.error?.code==="provider_error"&&(o.startsWith("The OpenCode plugin ")||o===dr||o===cr)},Yr=(e)=>e.state==="error"&&e.error?.message===lr,eo=(e)=>!qr(e)&&!Zt(e)&&!Yr(e),et=(e)=>e.error?.code==="auth"&&e.error.message===ar,Jr=(e)=>e.error?.code==="auth"&&!et(e),tt=(e)=>eo(e)&&!Jr(e)&&!et(e),to=(e)=>{let o=e.filter((a)=>typeof a.remainingPercent==="number"&&!a.error),n=new Set(o.map((a)=>Date.parse(a.resetAt??"")).filter(Number.isFinite));return{leastRemaining:o.length>=2,earliestReset:n.size>=2}},me=(e,o)=>e==="window"&&!/^(?:window:|cap:|balance:|least-remaining$|earliest-reset$)/.test(o)?o:`${e}:${o}`,pr=(e,o)=>{let n=to(o);if(e==="least-remaining"&&n.leastRemaining)return e;if(e==="earliest-reset"&&n.earliestReset)return e;let a=o.find((i)=>me("window",i.id)===e)??o.find((i)=>i.id===e)??o.find((i)=>typeof i.remainingPercent==="number"&&!i.error);return a?me("window",a.id):e};var ur=(e,o,n)=>({...e,hiddenBalances:n?[...new Set([...e.hiddenBalances,o])]:e.hiddenBalances.filter((a)=>a!==o)});var _r=(e,o)=>({...e,cutoffPercent:Number.isFinite(o)?Math.min(100,Math.max(0,o)):ve.cutoffPercent}),Er=(e,o)=>({...e,resetTime:o}),Sr=(e,o)=>({...e,quotaDisplay:o}),Tr=(e,o,n,a)=>{let i=Ze([...a,...e.providerOrder],e.providerOrder),c=i.filter((K)=>a.includes(K)),h=c.indexOf(o),m=c[h+n];if(h<0||m===void 0)return e;let y=i.indexOf(o),L=i.indexOf(m);return[i[y],i[L]]=[i[L],i[y]],{...e,providerOrder:i}},fr=(e,o,n)=>({...e,collapsedQuota:{...e.collapsedQuota,[o]:n}}),he=(e,o)=>JSON.stringify(e)===JSON.stringify(o),Ar=(e,o)=>{let n={};if(e.saved!==o.saved)n.saved=o.saved;if(!he(e.providers,o.providers))n.providers=o.providers;if(!he(e.providerOrder,o.providerOrder))n.providerOrder=o.providerOrder;if(!he(e.collapsedQuota,o.collapsedQuota)){let a={};for(let[i,c]of Object.entries(o.collapsedQuota))if(e.collapsedQuota[i]!==c)a[i]=c;if(Object.keys(a).length>0)n.collapsedQuota=a}if(!he(e.windows,o.windows)){let a={};for(let[i,c]of Object.entries(o.windows))if(!he(e.windows[i],c))a[i]=c;if(Object.keys(a).length>0)n.windows=a}if(!he(e.hiddenBalances,o.hiddenBalances))n.hiddenBalances=o.hiddenBalances;if(e.cutoffPercent!==o.cutoffPercent)n.cutoffPercent=o.cutoffPercent;if(e.resetTime!==o.resetTime)n.resetTime=o.resetTime;if(e.quotaDisplay!==o.quotaDisplay)n.quotaDisplay=o.quotaDisplay;return n};var Or=(e)=>async(o)=>{let n=await e.serviceRequest({method:o.method,path:o.path,...o.body!==void 0?{body:JSON.stringify(o.body)}:{}}),a=n.body;if(typeof n.body==="string")try{a=JSON.parse(n.body)}catch{a=null}return{status:n.status,body:a}};var V=(e)=>e.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;"),W=(e)=>V(e);var hr=(e)=>`<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="currentColor" fill-rule="evenodd" clip-rule="evenodd"><path d="${e}"/></svg>`;var ot=(e)=>{if(e==="codex")return hr("M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.073zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z");if(e==="exa")return'<svg class="quota-exa-mark" viewBox="0 0 182 182" width="14" height="14" aria-hidden="true" fill="currentColor" fill-rule="evenodd" clip-rule="evenodd"><g transform="translate(15.5 0)"><path d="M150.5 14.1064C150.5 14.3356 150.421 14.5579 150.277 14.736L88.4766 91L150.277 167.264C150.421 167.442 150.5 167.664 150.5 167.894V181C150.5 181.552 150.052 182 149.5 182H1C0.44772 182 0 181.552 0 181V0.999995C0 0.44771 0.447715 0 1 0H149.5C150.052 0 150.5 0.447715 150.5 1V14.1064ZM30.4059 162.719H121.728L76.0664 106.326L30.4059 162.719ZM19.2949 100.261V145.787L56.1572 100.261H19.2949ZM19.2949 80.9801H55.5434L19.2949 36.2121V80.9801ZM76.0664 75.6731L121.728 19.281H30.4059L76.0664 75.6731Z"/></g></svg>';if(e==="opencode-go"||e==="opencode-zen")return'<svg viewBox="0 0 300 300" width="14" height="14" aria-hidden="true"><g transform="translate(30,0)"><path d="M180 240H60V120H180V240Z" fill="currentColor" opacity=".45"/><path d="M180 60H60V240H180V60ZM240 300H0V0H240V300Z" fill="currentColor"/></g></svg>';if(e==="openrouter")return hr("M16.778 1.844v1.919q-.569-.026-1.138-.032-.708-.008-1.415.037c-1.93.126-4.023.728-6.149 2.237-2.911 2.066-2.731 1.95-4.14 2.75-.396.223-1.342.574-2.185.798-.841.225-1.753.333-1.751.333v4.229s.768.108 1.61.333c.842.224 1.789.575 2.185.799 1.41.798 1.228.683 4.14 2.75 2.126 1.509 4.22 2.11 6.148 2.236.88.058 1.716.041 2.555.005v1.918l7.222-4.168-7.222-4.17v2.176c-.86.038-1.611.065-2.278.021-1.364-.09-2.417-.357-3.979-1.465-2.244-1.593-2.866-2.027-3.68-2.508.889-.518 1.449-.906 3.822-2.59 1.56-1.109 2.614-1.377 3.978-1.466.667-.044 1.418-.017 2.278.02v2.176L24 6.014Z");return'<svg class="quota-tavily-mark" viewBox="0 0 55 55" width="14" height="14" aria-hidden="true" fill="#1F1E1E" fill-rule="evenodd" clip-rule="evenodd"><path d="M38.8088 0C44.4762 0 47.3101 9.1895e-05 49.4748 1.10306C51.3788 2.07326 52.927 3.62135 53.8971 5.52544C55.0001 7.69013 55 10.524 55 16.1914V38.8088C55 44.4761 55.0001 47.3099 53.8971 49.4746C52.927 51.3786 51.3788 52.9267 49.4748 53.8969C47.3101 54.9999 44.4762 55 38.8088 55H16.1914C10.5239 55 7.69014 54.9999 5.52544 53.8969C3.62133 52.9267 2.07325 51.3787 1.10306 49.4746C0.000109958 47.3099 0 44.4762 0 38.8088V16.1912C0 10.5238 0.000107614 7.69012 1.10306 5.52544C2.07325 3.62133 3.62133 2.07326 5.52544 1.10306C7.69014 8.88436e-05 10.5239 0 16.1914 0H38.8088ZM23.3863 30.405C23.0885 30.405 22.7934 30.4638 22.5183 30.5782C22.2433 30.6926 21.9933 30.8603 21.7827 31.0716L17.4534 35.4188L16.3029 34.2638C15.4573 33.415 14.0099 33.8346 13.7471 35.0064L12.1073 42.3023C12.0498 42.5532 12.0568 42.8148 12.128 43.0621C12.199 43.3085 12.3313 43.5327 12.5123 43.7136L12.5108 43.7159C12.6915 43.8987 12.9155 44.0321 13.1619 44.1037C13.4083 44.1752 13.6688 44.1824 13.9188 44.1246L21.1862 42.4776C22.3527 42.2137 22.7715 40.7614 21.9259 39.9124L20.7754 38.7574L25.1056 34.411C25.5306 33.9842 25.7695 33.4049 25.7695 32.8013C25.7695 32.1977 25.5306 31.6185 25.1056 31.1916L25.0476 31.1334L25.0497 31.1319L24.9896 31.0716C24.7791 30.8603 24.529 30.6926 24.254 30.5782C23.979 30.4638 23.684 30.4051 23.3863 30.405ZM39.0054 27.6663C37.9941 27.0245 36.6768 27.7546 36.6766 28.9556V30.5884H27.3981C27.7081 31.1832 27.8847 31.8596 27.8847 32.5774C27.8846 33.6152 27.5181 34.5672 26.908 35.3099L36.6758 35.3096L36.6752 36.9424C36.6753 38.1434 37.9941 38.8736 39.0054 38.2319L45.3045 34.2387C45.7757 33.9384 46.0114 33.443 46.0115 32.948C46.0109 32.4536 45.7752 31.9592 45.303 31.6601L39.0054 27.6663ZM23.6104 10.2206C23.3539 10.2194 23.101 10.2839 22.8763 10.4081C22.6514 10.5325 22.4614 10.7132 22.3253 10.9318L18.3472 17.2549H18.3458C17.7067 18.2701 18.4346 19.5933 19.6307 19.5936H21.2578V28.9869C21.9327 28.5406 22.7403 28.2801 23.609 28.2801C24.4781 28.2801 25.2864 28.5407 25.9615 28.9875V19.5936H27.5884C28.7849 19.5936 29.5112 18.2702 28.8728 17.2541L24.8939 10.9318C24.5951 10.4584 24.1029 10.2212 23.6104 10.2206Z"/></svg>'};var Zr=(e)=>{if(et(e))return{label:"Warning",tone:"warning",detail:e.error?.message??""};if(e.error?.code==="auth")return{label:"Authentication failed",tone:"error",detail:e.error.message};if(e.state==="error")return{label:"Error",tone:"error",detail:e.error?.message??"The provider request failed."};if(e.state==="loading")return{label:"Checking",tone:"loading",detail:"Waiting for the first reading."};if(e.error)return{label:"Stale reading",tone:"warning",detail:e.error.message};return{label:"Connected",tone:"ok",detail:""}},en=(e)=>{if(e.kind==="tavily"||e.kind==="exa")return"OpenCode key or environment";return"OpenCode sign-in"},mr=(e)=>{let o=e.providers.filter((i)=>eo(i)),n=e.providers.some((i)=>Zt(i)),a=o.map((i)=>{let c=Zr(i);return`<tr data-provider-row="${V(i.connectionId)}">
        <td data-label="Provider">
          <span class="quota-provider-cell">
            <span class="quota-provider-icon">${ot(i.kind)}</span>
            <span>${V(i.label)}</span>
          </span>
        </td>
        <td data-label="Setup">${V(en(i))}</td>
        <td data-label="Status">
          <span class="quota-provider-status quota-provider-status-${c.tone}">${V(c.label)}</span>
        </td>
        <td data-label="Details" class="quota-provider-detail${c.tone==="error"?" quota-provider-detail-error":""}">${V(c.detail)}</td>
      </tr>`}).join("");return`<div class="quota-provider-status-block">
    <h4>Provider status</h4>
    <p class="quota-section-note">See what’s connected and what needs attention.</p>
    ${n?'<p class="quota-provider-notice" role="status">The OpenCode plugin is not connected yet. If you just approved the extension, restart OpenCode or OpenChamber.</p>':""}
    ${o?`<div class="quota-provider-table-wrap">
            <table class="quota-provider-table">
              <thead><tr><th>Provider</th><th>Setup</th><th>Status</th><th>Details</th></tr></thead>
              <tbody>${a}</tbody>
            </table>
          </div>`:'<p class="quota-muted">No providers connected yet.</p>'}
  </div>`};var Rr=(e)=>`<section class="quota-settings-section quota-providers-section">
    <div class="quota-section-heading">
      <div>
        <h3>Providers</h3>
        <p class="quota-section-note">Manage provider sign-ins and keys in OpenCode.</p>
      </div>
    </div>
    ${e?mr(e):""}
  </section>`;var gr=(e)=>e.filter((o)=>o.id!=="key-used"&&o.label!=="Key credits used");var Ir=(e,o)=>{let n=e.providers.filter((c)=>tt(c)),a=Ze(n.map((c)=>c.connectionId),o.providerOrder).map((c)=>n.find((h)=>h.connectionId===c)).filter((c)=>c!==void 0);return`<section class="quota-settings-section quota-display-section">
    <div class="quota-section-heading">
      <div>
        <h3>Display</h3>
        <p class="quota-section-note">Choose which providers and windows appear in the Quotas panel.</p>
      </div>
    </div>
    <div class="quota-selector">
      ${a.map((c,h)=>{let m=Jt(o,c.connectionId),y=gr(c.balances),L=y.length>0,K=!o.hiddenBalances.includes(c.connectionId),Z=c.windows.filter((f)=>Oe(o,c.connectionId,f.id)),se=c.windows.map((f)=>{let j=Oe(o,c.connectionId,f.id);return`<label class="quota-check quota-check-window">
            <input type="checkbox" data-window-toggle data-provider="${W(c.connectionId)}" data-window="${W(f.id)}" ${j?"checked":""} />
            ${V(f.label)}
          </label>`}).join(""),ie=L?`<label class="quota-check quota-check-window">
            <input type="checkbox" data-balance-toggle data-provider="${W(c.connectionId)}" ${K?"checked":""} />
            non-reporting balances
          </label>`:"",ee=`${se}${ie}`,z=o.collapsedQuota[c.connectionId]??"least-remaining",ae=to(Z),H=[...ae.leastRemaining?[{value:"least-remaining",label:"Least remaining"}]:[],...ae.earliestReset?[{value:"earliest-reset",label:"Earliest reset"}]:[],...Z.map((f)=>({value:me("window",f.id),label:f.label})),...c.caps.map((f)=>({value:me("cap",f.id),label:f.label})),...K?y.map((f)=>({value:me("balance",f.id),label:f.label})):[]],te=pr(z,Z),ce=H.find((f)=>f.value===z)??H.find((f)=>f.value===te)??H.find((f)=>/^(cap|balance):/.test(f.value))??H[0],de=H.map(({value:f,label:j})=>`<option value="${W(f)}" ${ce?.value===f?"selected":""}>${V(j)}</option>`).join("");return`<div class="quota-select-provider">
        <div class="quota-select-row">
          <label class="quota-check quota-provider-choice">
            <input type="checkbox" data-provider-toggle data-provider="${W(c.connectionId)}" ${m?"checked":""} />
            <span class="quota-select-icon">${ot(c.kind)}</span>
            <span class="quota-select-label">${V(c.label)}</span>
          </label>
          <span class="quota-reorder">
            <button type="button" data-action="move-provider-up" data-provider="${W(c.connectionId)}" aria-label="Move ${W(c.label)} up" title="Move up" ${h===0?"disabled":""}>↑</button>
            <button type="button" data-action="move-provider-down" data-provider="${W(c.connectionId)}" aria-label="Move ${W(c.label)} down" title="Move down" ${h===a.length-1?"disabled":""}>↓</button>
          </span>
        </div>
        ${ee?`<div class="quota-select-windows">${ee}</div>`:""}
        ${H.length>0?`<label class="quota-check quota-collapsed-choice">Collapsed shows
          <select data-collapsed-quota data-provider="${W(c.connectionId)}">${de}</select>
        </label>`:""}
      </div>`}).join("")||'<p class="quota-muted">No signed-in OpenCode providers. Sign in through OpenCode, then refresh.</p>'}
    </div>
    <div class="quota-preferences">
      <label class="quota-preference">Show quota as
        <select data-quota-display>
          <option value="remaining" ${o.quotaDisplay==="remaining"?"selected":""}>Remaining</option>
          <option value="used" ${o.quotaDisplay==="used"?"selected":""}>Used</option>
        </select>
      </label>
      <label class="quota-preference">Danger cutoff
        <span class="quota-cutoff-row">
          <input type="number" min="0" max="100" step="1" data-cutoff value="${o.cutoffPercent}" />
          <span aria-hidden="true">%</span>
        </span>
      </label>
      <label class="quota-preference">Reset time
        <select data-reset-time>
          <option value="relative" ${o.resetTime==="relative"?"selected":""}>Relative</option>
          <option value="absolute" ${o.resetTime==="absolute"?"selected":""}>Absolute</option>
        </select>
      </label>
    </div>
  </section>`};var xr=Vt(),rt=Or(xr),nt=document.querySelector("#root");if(!nt)throw Error("Missing #root");var ge=null,so={...ve},oo=0,ne="",br=!1,tn=async()=>{let e=await rt({method:"GET",path:"/snapshot"});if(e.status===200&&e.body&&typeof e.body==="object")ge=e.body},ro=(e)=>{let o=e;if(o?.version!==1||!o.selection||typeof o.revision!=="number")return!1;if(o.revision>=oo)so=o.selection,oo=o.revision;return!0},on=async()=>{let e=await rt({method:"GET",path:"/settings"});if(e.status===200)ro(e.body)},no=async(e)=>{try{for(let o=0;o<2;o++){let n=e(so);if(Object.keys(n).length===0)break;let a=await rt({method:"PATCH",path:"/settings",body:{expectedRevision:oo,changes:n}});if(a.status===200&&ro(a.body))break;if(a.status===409&&o===0&&ro(a.body))continue;ne="Could not save the display settings.";break}}catch{ne="Could not reach the quota service."}st()},Re=(e)=>no((o)=>Ar(o,e(o))),Cr=async()=>{await Promise.all([on(),tn()]),st()},rn=async()=>{await rt({method:"POST",path:"/refresh",body:{}}),await new Promise((e)=>setTimeout(e,600)),await Cr()},nn=(e)=>{ne=e instanceof Error?e.message:"The quota service is unavailable.",st()},st=()=>{nt.innerHTML=`<header class="quota-settings-header">
    <div>
      <h2>Quota settings</h2>
      <p class="quota-settings-subtitle">Choose providers and windows, reorder them, and set shared display options.</p>
    </div>
  </header>
  ${ne?`<div class="quota-error" role="alert">${V(ne)}</div>`:""}
  ${Rr(ge)}
  ${ge?Ir(ge,so):'<div class="quota-row-loading">Loading quota…</div>'}`};nt.addEventListener("click",(e)=>{let o=e.target.closest("[data-action]");if(!o)return;let n=o.dataset.action;if(n==="move-provider-up"||n==="move-provider-down"){let a=o.dataset.provider;if(!a)return;let i=n==="move-provider-up"?-1:1;Re((c)=>{let h=(ge?.providers??[]).filter(tt).map((m)=>m.connectionId);return Tr(c,a,i,h)});return}});nt.addEventListener("change",(e)=>{let o=e.target;if(o.matches("[data-provider-toggle]")){let n=o.getAttribute("data-provider"),a=o.checked;no(()=>({providerVisibility:{[n]:a}}));return}if(o.matches("[data-window-toggle]")){let n=o.getAttribute("data-provider"),a=o.getAttribute("data-window"),i=o.checked;no((c)=>{let h=new Set(c.windows[n]??[]),m=ge?.providers.find((y)=>y.connectionId===n);for(let y of m?.windows??[])if(Oe(c,n,y.id))h.add(y.id);if(i)h.add(a);else h.delete(a);return{windowSelection:{[n]:[...h]}}});return}if(o.matches("[data-balance-toggle]")){let n=o.getAttribute("data-provider"),a=!o.checked;Re((i)=>ur(i,n,a));return}if(o.matches("[data-collapsed-quota]")){let n=o.getAttribute("data-provider"),a=o.value;Re((i)=>fr(i,n,a));return}if(o.matches("[data-cutoff]")){let n=Number(o.value);Re((a)=>_r(a,n));return}if(o.matches("[data-quota-display]")){let n=o.value==="used"?"used":"remaining";Re((a)=>Sr(a,n));return}if(o.matches("[data-reset-time]")){let n=o.value==="absolute"?"absolute":"relative";Re((a)=>Er(a,n))}});xr.onReady((e)=>{if(Ht(e,document.documentElement),br)return;br=!0;let o=()=>{Cr().then(()=>{if(!ne)return;ne="",st()}).catch(nn)};window.setInterval(o,5000),o(),rn().catch(()=>{return})});})();
