// Function body for Factory Script. No direct I/O: everything goes through tools.
return (async () => {
  const {root, run, phase, reference, concurrency = 9, exclude = [], include = [], corrective = []} = options;
  const config = JSON.parse(await tools.Read({file_path: `${root}/benchmark.json`}));
  const gmi = tools.mcp.gmi_cloud;
  const quote = s => "'" + String(s).replace(/'/g, "'\"'\"'") + "'";
  const escapeUrls = s => String(s ?? "").replace(/https?:\/\/[^\s<>"']+/g, "[url]").slice(0, 600);
  const pause = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const jobs = [];
  for (let attempt = 1; attempt <= config.attempts; attempt++) {
    for (const test of config.tests) for (const model of config.models) {
      const edit = test.id === "edit";
      const pilot = attempt === 1 && (test.id === "poster" || edit);
      if (phase === "pilot" && !pilot) continue;
      if (exclude.includes(model.id) || exclude.includes(`${test.id}:${model.id}`)) continue;
      if (include.length && !include.includes(model.id) && !include.includes(`${test.id}:${model.id}`)) continue;
      if (phase === "estimate" && attempt !== 1) continue;
      const id = `${test.id}-${model.id}-${attempt}`;
      const params = {...model.text_args, ...(edit ? model.edit_args : {})};
      if (model.text_arg) params[model.text_arg] = test.prompt;
      if (edit) params[model.reference] = reference;
      // Different seeds for independent repeats on endpoints whose default seed is fixed.
      if (model.explicit_seed) params.seed = [12731, 27011, 59107][attempt - 1];
      jobs.push({id, attempt, test: test.id, model: model.id,
        model_id: (edit && model.edit) || model.generate,
        prompt: test.prompt, parameters: params, reference_key: edit ? model.reference : null});
    }
  }
  const rows = await tools.LS({directory_path:`${root}/runs/${run}/records`}).catch(() => []);
  const completed = new Set(rows.filter(r => r.name.endsWith(".json")).map(r => r.name.slice(0, -5)));
  const queue = phase === "estimate" ? jobs : phase === "corrective"
    ? jobs.filter(j => corrective.includes(j.id) && completed.has(j.id))
    : jobs.filter(j => !completed.has(j.id));
  const groups = phase === "estimate" ? queue.map(j => [j]) : Object.values(Object.groupBy(queue, j => j.model_id));
  let index = 0;
  const results = [];
  const count = {};
  const limit = Math.min(concurrency, groups.length);
  const save = async (row, url) => {
    const end = url ? ` ${quote(url)}` : "";
    const out = await tools.Execute({
      command: `python3 ${quote(`${root}/scripts/media.py`)} receive ${quote(run)} ${quote(JSON.stringify(row))}${end}`,
      summary: "Store image and generation record",
      riskLevel: "medium",
      timeout: 170,
    });
    if (out.exitCode !== 0) throw new Error(escapeUrls(out.output));
  };
  const statusOf = (r) => r?.error ? "error" : (r?.status ?? "error").toLowerCase();
  const terminal = new Set(["success", "failed", "cancelled", "error", "succeeded", "completed"]);
  async function processJob(job) {
    const {id, attempt, test, model, model_id, prompt, parameters, reference_key} = job;
    const input = {model_id, prompt, n:1, parameters};
    if (phase === "estimate") {
      const e = await gmi.estimate_generation(input);
      return {id, status:e.error ? "error" : "estimated", unit:e.price_usd, micro:e.price_micro_usd,
        error:e.error?.code, guidance:escapeUrls(e.error?.guidance)};
    }
    if (phase === "corrective") {
      const a=await tools.Execute({
        command:`python3 ${quote(`${root}/scripts/media.py`)} archive ${quote(run)} ${quote(id)}`,
        summary:"Archive unresolved original trial record",riskLevel:"medium",
      });
      if(a.exitCode!==0) return {id,status:"not_repeated",error:escapeUrls(a.output)};
    }
    const safeParams = {...parameters};
    if (reference_key) safeParams[reference_key] = "[shared reference]";
    const started = Date.now();
    const row = {id, attempt, test, model, model_id, parameters:safeParams,
      started_at:new Date(started).toISOString()};
    let result;
    if (phase === "corrective") row.corrective_trial = true;
    const request = {...input, idempotency_nonce:`${run}-${id}${row.corrective_trial ? "-corrective" : ""}`, wait_seconds:12};
    try {
      result = await gmi.submit_generation(request);
    } catch (e) {
      // The MCP error may follow an accepted, charged request. Do not resubmit it.
      row.error = escapeUrls(e);
    }
    const initial = result;
    row.request_id = result?.request_id;
    const deadline = started + 240_000;
    while (!terminal.has(statusOf(result)) && row.request_id && Date.now() < deadline) {
      await pause(6_000);
      try {
        const next = await gmi.get_generation({request_id:row.request_id});
        if (next && !next.error?.retryable) result = next;
      } catch {}
    }
    row.initial_status = statusOf(initial);
    row.status = statusOf(result);
    if (["succeeded","completed"].includes(row.status)) row.status = "success";
    row.observed_seconds = Math.round((Date.now() - started)/100)/10;
    row.error = escapeUrls(result?.failure_reason ?? result?.error?.guidance ?? result?.note ?? row.error);
    const url = result?.media?.find(m => m.type === "image" || m.mime_type?.startsWith("image/"))?.url;
    if (row.status === "success" && !url) {
      row.status = "media_missing";
      row.error = "No image URL returned by GMI.";
    }
    try {await save(row, row.status === "success" ? url : null);}
    catch (e) {
      row.status = "download_failed";
      row.error = escapeUrls(e);
      await save(row, null);
    }
    return {id, model, test, status:row.status, seconds:row.observed_seconds, error:row.error || undefined};
  }
  await Promise.allSettled(Array.from({length:limit}, async () => {
    while (index < groups.length) {
      for (const job of groups[index++]) {
        let r;
        try {r = await processJob(job);}
        catch (e) {r = {id:job.id, status:"transport_error", error:escapeUrls(e)};}
        count[r.status] = (count[r.status] ?? 0) + 1;
        results.push(r);
        if (phase !== "estimate" && (r.status !== "success" || results.length % 9 === 0)) {
          text({done:results.length, queued:queue.length, count, last:r});
        }
      }
    }
  }));
  text({phase, run, queued:queue.length, skipped:jobs.length - queue.length, statuses:count,
    ...(phase === "estimate" ? {listPriceForThreeTrials:+(results.reduce((n,x)=>n+(x.micro??0),0)*3/1e6).toFixed(4), estimates:results} : {failures:results.filter(r=>r.status!=="success")})});
  return {results, count};
})();
