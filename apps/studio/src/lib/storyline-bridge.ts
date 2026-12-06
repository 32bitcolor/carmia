/**
 * The Storyline bridge (Rise's "Track using a Storyline block").
 *
 * A Storyline package published for LMS looks for a SCORM API (`API` for 1.2, `API_1484_11` for 2004) starting
 * with its own window. It runs in a sandboxed, opaque-origin frame, so it can never reach the player's window:
 * instead this script gives it a small in-page SCORM runtime of its own and relays what matters (completion,
 * pass/fail, score) to the player with postMessage. The player's Storyline block checks that the message came
 * from its own frame and reports it to the course's tracking (see StorylineBlock and Tracker.storyline).
 *
 * Injected into every HTML page of a package when it's served and when it's exported, so packages uploaded
 * before the bridge existed get it too. Plain ES5: it runs before Storyline's own scripts, in any browser.
 * Nothing is persisted inside the frame (an opaque origin has no storage); the player keeps the best result.
 */

/** Must match STORYLINE_MESSAGE in packages/blocks/src/media-extra.tsx. */
export const STORYLINE_MESSAGE = "cf-storyline-result";

export const BRIDGE_JS = `(function(){
if(window.__cfStorylineBridge)return;window.__cfStorylineBridge=1;
var dm={},err="0",sent="",timer=0;
var D12={"cmi.core.lesson_status":"not attempted","cmi.core.entry":"ab-initio","cmi.core.lesson_mode":"normal","cmi.core.credit":"credit","cmi.core.student_name":"","cmi.core.student_id":"","cmi.core.lesson_location":"","cmi.core.total_time":"0000:00:00","cmi.suspend_data":"","cmi.launch_data":"","cmi.student_data.mastery_score":"","cmi.core._children":"student_id,student_name,lesson_location,credit,lesson_status,entry,score,total_time,lesson_mode,exit,session_time","cmi.core.score._children":"raw,min,max","cmi.interactions._count":"0","cmi.objectives._count":"0","cmi._version":"3.4"};
var D04={"cmi.completion_status":"unknown","cmi.success_status":"unknown","cmi.entry":"ab-initio","cmi.mode":"normal","cmi.credit":"credit","cmi.learner_name":"","cmi.learner_id":"","cmi.location":"","cmi.suspend_data":"","cmi.launch_data":"","cmi.scaled_passing_score":"","cmi.completion_threshold":"","cmi.total_time":"PT0S","cmi.interactions._count":"0","cmi.objectives._count":"0","cmi._version":"1.0"};
function num(k){var v=parseFloat(dm[k]);return isNaN(v)?undefined:v;}
function result(){
var s=dm["cmi.core.lesson_status"],c=dm["cmi.completion_status"],x=dm["cmi.success_status"];
var completed=s==="completed"||s==="passed"||s==="failed"||c==="completed";
var success=s==="passed"?"passed":s==="failed"?"failed":"unknown";
if(x==="passed"||x==="failed")success=x;
var score,scaled=num("cmi.score.scaled");
if(scaled!==undefined)score=scaled*100;else{
var p=dm["cmi.core.score.raw"]!==undefined?"cmi.core.score.":"cmi.score.",raw=num(p+"raw"),min=num(p+"min")||0,max=num(p+"max");
if(raw!==undefined)score=max!==undefined&&max>min?(raw-min)/(max-min)*100:raw;}
if(!completed&&success==="unknown"&&score===undefined)return null;
var r={type:"${STORYLINE_MESSAGE}",completed:completed,success:success};
if(score!==undefined)r.score=Math.round(Math.max(0,Math.min(100,score))*100)/100;
return r;}
function post(){
clearTimeout(timer);var r=result();if(!r)return;var key=JSON.stringify(r);if(key===sent)return;sent=key;
var w=window;for(var i=0;i<8&&w.parent&&w.parent!==w;i++){w=w.parent;try{w.postMessage(r,"*");}catch(e){}}}
function later(){clearTimeout(timer);timer=setTimeout(post,0);}
function get(defs){return function(k){k=String(k);err="0";if(dm.hasOwnProperty(k))return dm[k];if(defs.hasOwnProperty(k))return defs[k];return "";};}
function set(k,v){k=String(k);v=String(v);dm[k]=v;err="0";
var m=/^cmi\\.(interactions|objectives)\\.(\\d+)\\./.exec(k);
if(m){var ck="cmi."+m[1]+"._count";var n=Math.max(parseInt(dm[ck]||"0",10),parseInt(m[2],10)+1);dm[ck]=String(n);}
if(/status|score/.test(k))later();return "true";}
function ok(){err="0";return "true";}
function done(){post();return "true";}
var common={LMSGetLastError:function(){return err;},LMSGetErrorString:function(){return "";},LMSGetDiagnostic:function(){return "";}};
window.API={LMSInitialize:ok,LMSFinish:done,LMSGetValue:get(D12),LMSSetValue:set,LMSCommit:done,LMSGetLastError:common.LMSGetLastError,LMSGetErrorString:common.LMSGetErrorString,LMSGetDiagnostic:common.LMSGetDiagnostic};
window.API_1484_11={Initialize:ok,Terminate:done,GetValue:get(D04),SetValue:set,Commit:done,GetLastError:function(){return err;},GetErrorString:function(){return "";},GetDiagnostic:function(){return "";}};
window.addEventListener("pagehide",post);
})();`;

const TAG = `<script data-cf-storyline-bridge>${BRIDGE_JS}</script>`;

/** The page with the bridge as its first script (before Storyline's own LMS driver looks for an API). */
export function injectBridge(html: string): string {
  if (html.includes("data-cf-storyline-bridge")) return html;
  const head = /<head\b[^>]*>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + TAG + html.slice(head.index + head[0].length);
  const root = /<html\b[^>]*>/i.exec(html);
  if (root) return html.slice(0, root.index + root[0].length) + TAG + html.slice(root.index + root[0].length);
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  return doctype ? doctype[0] + TAG + html.slice(doctype[0].length) : TAG + html;
}

export const isHtml = (name: string) => /\.html?$/i.test(name);
