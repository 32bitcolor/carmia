// A strict SCORM 1.2 / 2004 runtime for tests. It validates every call against
// the data model (call order, read-only/write-only elements, vocabularies,
// formats, lengths) and records violations in window.__violations, so a
// package that an easygoing LMS would accept still fails here if it's wrong.
// Configure with window.__flavor ("1.2" | "2004") and window.__stored (a
// previous session's data model, for resume) before this script runs.
(() => {
  const flavor = window.__flavor;
  const dm = { ...(window.__stored || {}) };
  const log = (window.__log = []);
  const violations = (window.__violations = []);
  window.__dm = dm;
  let state = "new"; // new → running → done
  let lastError = "0";
  const bad = (code, msg) => {
    violations.push(`${msg} (error ${code})`);
    lastError = code;
    return "false";
  };

  const TIMESPAN12 = /^\d{2,4}:\d{2}:\d{2}(\.\d{1,2})?$/;
  const DURATION = /^P(?:\d+Y)?(?:\d+M)?(?:\d+D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+(?:\.\d{1,2})?S)?)?$/;
  const TIME2004 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,2})?(Z|[+-]\d{2}(:\d{2})?)?$/;
  const IDENT12 = /^[^\s]{1,255}$/;
  const num = (v, min, max) => v !== "" && !Number.isNaN(Number(v)) && Number(v) >= min && Number(v) <= max;

  const RULES12 = {
    "cmi.core.student_id": { ro: true },
    "cmi.core.student_name": { ro: true },
    "cmi.core.entry": { ro: true },
    "cmi.core.lesson_mode": { ro: true },
    "cmi.core.credit": { ro: true },
    "cmi.core.total_time": { ro: true },
    "cmi.launch_data": { ro: true },
    "cmi.interactions._count": { ro: true },
    "cmi.core.lesson_status": { vocab: ["passed", "completed", "failed", "incomplete", "browsed", "not attempted"] },
    "cmi.core.lesson_location": { max: 255 },
    "cmi.core.score.raw": { check: (v) => v === "" || num(v, 0, 100) },
    "cmi.core.score.min": { check: (v) => v === "" || num(v, 0, 100) },
    "cmi.core.score.max": { check: (v) => v === "" || num(v, 0, 100) },
    "cmi.core.exit": { wo: true, vocab: ["time-out", "suspend", "logout", ""] },
    "cmi.core.session_time": { wo: true, check: (v) => TIMESPAN12.test(v) },
    "cmi.suspend_data": { max: 4096 },
  };
  const RULES2004 = {
    "cmi.learner_id": { ro: true },
    "cmi.learner_name": { ro: true },
    "cmi.entry": { ro: true },
    "cmi.mode": { ro: true },
    "cmi.credit": { ro: true },
    "cmi.total_time": { ro: true },
    "cmi.launch_data": { ro: true },
    "cmi.scaled_passing_score": { ro: true },
    "cmi.interactions._count": { ro: true },
    "cmi.completion_status": { vocab: ["completed", "incomplete", "not attempted", "unknown"] },
    "cmi.success_status": { vocab: ["passed", "failed", "unknown"] },
    "cmi.location": { max: 1000 },
    "cmi.progress_measure": { check: (v) => num(v, 0, 1) },
    "cmi.score.scaled": { check: (v) => num(v, -1, 1) },
    "cmi.score.raw": { check: (v) => !Number.isNaN(Number(v)) },
    "cmi.score.min": { check: (v) => !Number.isNaN(Number(v)) },
    "cmi.score.max": { check: (v) => !Number.isNaN(Number(v)) },
    "cmi.exit": { wo: true, vocab: ["time-out", "suspend", "logout", "normal", ""] },
    "cmi.session_time": { wo: true, check: (v) => DURATION.test(v) },
    "cmi.suspend_data": { max: 64000 },
    "adl.nav.request": { vocab: ["continue", "previous", "exit", "exitAll", "abandon", "abandonAll", "suspendAll", "_none_"] },
  };
  const RULES = flavor === "1.2" ? RULES12 : RULES2004;

  // Interactions: written in index order, with typed responses.
  const types12 = ["true-false", "choice", "fill-in", "matching", "performance", "sequencing", "likert", "numeric"];
  const types2004 = [...types12.filter((t) => t !== "fill-in"), "fill-in", "long-fill-in", "other"];
  const response = (type, v) => {
    if (flavor === "1.2") {
      if (type === "choice" || type === "sequencing") return /^[a-z0-9](,[a-z0-9])*$/.test(v);
      if (type === "matching") return /^[a-z0-9]\.[a-z0-9](,[a-z0-9]\.[a-z0-9])*$/.test(v);
      if (type === "fill-in") return v.length <= 255;
      if (type === "numeric") return /^-?\d+(\.\d+)?$/.test(v);
      if (type === "likert") return /^[a-z0-9]?$/.test(v);
    } else {
      if (type === "numeric") return /^-?\d+(\.\d+)?$/.test(v) || /^(-?\d+(\.\d+)?)?\[:\](-?\d+(\.\d+)?)?$/.test(v);
      if (type === "likert") return v.length <= 250 && !/\s/.test(v);
      if (type === "long-fill-in") return v.length <= 4000;
      if (type === "choice" || type === "sequencing") return v === "" || /^[^\s\[\]]+(\[,\][^\s\[\]]+)*$/.test(v);
      if (type === "matching") return /^[^\s\[\]]+\[\.\][^\s\[\]]+(\[,\][^\s\[\]]+\[\.\][^\s\[\]]+)*$/.test(v);
      if (type === "fill-in") return v.length <= 250;
    }
    return true;
  };
  const interaction = (k, v, set) => {
    const m = k.match(/^cmi\.interactions\.(\d+)\.(.+)$/);
    if (!m) return null;
    const n = Number(m[1]);
    const field = m[2];
    const count = Number(dm["cmi.interactions._count"] || 0);
    if (!set) {
      if (flavor === "1.2") return bad("404", `${k} is write-only in SCORM 1.2`);
      return dm[k] ?? "";
    }
    if (n > count) return bad("351", `${k}: interactions must be written in order (count is ${count})`);
    if (n === count) {
      if (field !== "id") return bad("408", `${k}: the first element of a new interaction must be its id`);
      dm["cmi.interactions._count"] = String(count + 1);
    }
    const type = dm[`cmi.interactions.${n}.type`];
    if (field === "id" && !(flavor === "1.2" ? IDENT12.test(v) : v.length > 0 && v.length <= 4000 && !/\s/.test(v))) return bad("405", `${k}: bad identifier "${v}"`);
    if (field === "type" && !(flavor === "1.2" ? types12 : types2004).includes(v)) return bad("405", `${k}: bad type ${v}`);
    if ((field === "student_response" || field === "learner_response" || /^correct_responses\.\d+\.pattern$/.test(field)) && !response(type, v)) return bad("405", `${k}: "${v}" isn't a valid ${type} response`);
    if (field === "student_response" && flavor === "2004") return bad("401", `${k}: SCORM 2004 uses learner_response`);
    if (field === "result" && !(flavor === "1.2" ? ["correct", "wrong", "unanticipated", "neutral"] : ["correct", "incorrect", "unanticipated", "neutral"]).includes(v) && Number.isNaN(Number(v))) return bad("405", `${k}: bad result ${v}`);
    if (field === "latency" && !(flavor === "1.2" ? TIMESPAN12 : DURATION).test(v)) return bad("405", `${k}: bad latency ${v}`);
    if (field === "time" && !(flavor === "1.2" && /^\d{2}:\d{2}:\d{2}(\.\d{1,2})?$/.test(v))) return bad("405", `${k}: bad time ${v}`);
    if (field === "timestamp" && !TIME2004.test(v)) return bad("405", `${k}: bad timestamp ${v}`);
    if (field === "description" && v.length > 250) return bad("405", `${k}: description too long`);
    dm[k] = v;
    return "true";
  };

  const get = (k) => {
    log.push(["get", k]);
    if (state !== "running") return (bad(flavor === "1.2" ? "301" : "122", `GetValue(${k}) outside a session`), "");
    const r = interaction(k, undefined, false);
    if (r !== null) return r;
    const rule = RULES[k];
    if (!rule && !k.startsWith("cmi.interactions")) return (bad("401", `GetValue: unknown element ${k}`), "");
    if (rule?.wo) return (bad(flavor === "1.2" ? "404" : "405", `${k} is write-only`), "");
    lastError = "0";
    return dm[k] ?? "";
  };
  const set = (k, v) => {
    log.push(["set", k, v]);
    if (typeof v !== "string") return bad("405", `SetValue(${k}) value must be a string, got ${typeof v}`);
    if (state !== "running") return bad(flavor === "1.2" ? "301" : "132", `SetValue(${k}) outside a session`);
    const r = interaction(k, v, true);
    if (r !== null) return r;
    const rule = RULES[k];
    if (!rule) return bad("401", `SetValue: unknown element ${k}`);
    if (rule.ro) return bad("403", `${k} is read-only`);
    if (rule.vocab && !rule.vocab.includes(v)) return bad("405", `${k}: "${v}" isn't allowed`);
    if (rule.max !== undefined && v.length > rule.max) return bad("405", `${k}: ${v.length} characters exceeds ${rule.max}`);
    if (rule.check && !rule.check(v)) return bad("405", `${k}: bad value "${v}"`);
    dm[k] = v;
    lastError = "0";
    return "true";
  };
  const begin = () => {
    log.push(["init"]);
    if (state !== "new") return bad(flavor === "1.2" ? "101" : "103", "Initialize called twice");
    state = "running";
    return "true";
  };
  const end = () => {
    log.push(["finish"]);
    if (state !== "running") return bad(flavor === "1.2" ? "301" : "113", "Terminate outside a session");
    state = "done";
    window.__finished = true;
    return "true";
  };
  const commit = () => {
    log.push(["commit"]);
    return state === "running" ? "true" : bad(flavor === "1.2" ? "301" : "142", "Commit outside a session");
  };
  if (flavor === "1.2") {
    window.API = { LMSInitialize: begin, LMSFinish: end, LMSGetValue: get, LMSSetValue: set, LMSCommit: commit, LMSGetLastError: () => lastError, LMSGetErrorString: () => "", LMSGetDiagnostic: () => "" };
  } else {
    window.API_1484_11 = { Initialize: begin, Terminate: end, GetValue: get, SetValue: set, Commit: commit, GetLastError: () => lastError, GetErrorString: () => "", GetDiagnostic: () => "" };
  }
})();
