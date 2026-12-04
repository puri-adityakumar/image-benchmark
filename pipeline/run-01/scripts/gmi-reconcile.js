// Function body for a Factory Script. Never creates or retries a generation.
return (async () => {
  const {root, run, knownOrphans = [], archiveAmbiguous = false} = options;
  const dir = `${root}/runs/${run}/records`;
  const files = (await tools.LS({directory_path:dir})).filter(f=>f.name.endsWith(".json"));
  const rows = await Promise.all(files.map(async f=>JSON.parse(await tools.Read({file_path:`${dir}/${f.name}`}))));
  const known = new Set(rows.map(r=>r.request_id).filter(Boolean));
  const gap = rows.filter(r=>["error","processing","queued","download_failed","media_missing"].includes(r.status));
  const gmi = tools.mcp.gmi_cloud;
  const providers = [...new Set(gap.map(r=>r.model_id))];
  const recent = Object.fromEntries(await Promise.all(providers.map(async model_id=>[
    model_id,(await gmi.list_generations({model_id,limit:40})).generations??[]
  ])));
  const noId = gap.filter(r=>!r.request_id);
  const candidates = Object.fromEntries(noId.map(r=>[r.id,recent[r.model_id].filter(g=>
    !known.has(g.request_id) && Math.abs(Date.parse(g.created_at) - Date.parse(r.started_at)) <= 2400
  )]));
  const claim = id=>Object.values(candidates).filter(found=>found.some(g=>g.request_id===id)).length;
  const quote = s=>"'"+String(s).replace(/'/g,"'\"'\"'")+"'";
  async function persist(row,target){
    const g = await gmi.get_generation({request_id:row.request_id});
    if(g.error) return {id:row.id,status:row.status,error:g.error.code};
    const old = row.status;
    row.status = g.status;
    row.original_status = old;
    row.error = String(g.failure_reason??"").replace(/https?:\/\/[^\s]+/g,"[url]");
    // A recovered request does not have a fair submit-to-completion measurement.
    if(!["failed","cancelled"].includes(g.status)) row.observed_seconds=null;
    const u = g.media?.find(m=>m.type==="image"||m.mime_type?.startsWith("image/"))?.url;
    if (g.status==="success"&&!u) return {id:row.id,status:"media_missing"};
    if (!["success","failed","cancelled"].includes(g.status)) return {id:row.id,status:g.status};
    const command=`python3 ${quote(`${root}/scripts/media.py`)} receive ${quote(target)} ${quote(JSON.stringify(row))}${u?` ${quote(u)}`:""}`;
    const a=await tools.Execute({command,summary:"Reconcile and retain existing GMI output",riskLevel:"medium",timeout:170});
    return {id:row.id,status:a.exitCode===0?row.status:"save_error"};
  }
  const work = [];
  const orphanIds = new Set(knownOrphans);
  for(const row of gap) {
    if(row.request_id) work.push(persist(row,run));
    else {
      const matches = candidates[row.id];
      if(matches.length===1 && claim(matches[0].request_id)===1) {
        const [hit]=matches;
        work.push(persist({...row, request_id:hit.request_id,reconciled_from:"unique same-endpoint creation timestamp"},run));
      } else {
        text({id:row.id,status:"unresolved",candidateCount:matches.length});
        if (archiveAmbiguous && matches.every(m => claim(m.request_id) > 1)) {
          for (const candidate of matches) orphanIds.add(candidate.request_id);
        }
      }
    }
  }
  for (const request_id of orphanIds) {
    if(!known.has(request_id)) work.push(persist({id:request_id,request_id,status:"unassigned",observed_seconds:null},"diagnostics"));
  }
  const r = await Promise.allSettled(work);
  for (const a of r) text(a.status==="fulfilled"?a.value:String(a.reason));
})();
