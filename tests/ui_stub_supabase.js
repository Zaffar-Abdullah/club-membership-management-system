// In-memory stand-in for supabase-js, ONLY for UI smoke testing (does not test RLS/SQL; those are tested in PostgreSQL).
(function(){
  const db={profiles:[{id:'a1',full_name:'Club Admin',email:'admin@example.test',phone:null,role:'admin',created_at:'x'}],
    membership_categories:[{category_id:1,category_name:'Regular Member',description:'Standard',is_active:true},{category_id:2,category_name:'Student Member',description:null,is_active:true}],
    applications:[],certificates:[],admin_actions:[]};
  const pw={'admin@example.test':'adminpass1'}; let session=null, listeners=[], seq=1000, aid=0;
  const emit=(ev)=>listeners.forEach(f=>f(ev,session));
  const view=()=>db.applications.map(a=>{const p=db.profiles.find(x=>x.id===a.user_id),c=db.membership_categories.find(x=>x.category_id===a.category_id),ct=db.certificates.find(x=>x.application_id===a.application_id);
    return {application_id:a.application_id,user_id:a.user_id,full_name:p.full_name,email:p.email,phone:p.phone,category_id:c.category_id,category_name:c.category_name,status:a.status,motivation:a.motivation,admin_remark:a.admin_remark,submitted_at:a.submitted_at,reviewed_at:a.reviewed_at,certificate_no:ct?.certificate_no??null,issue_date:ct?.issue_date??null}});
  const me=()=>db.profiles.find(p=>p.id===session?.user.id);
  const isAdmin=()=>me()?.role==='admin';
  function rows(t){ if(t==='v_application_details'){const v=view(); return isAdmin()?v:v.filter(a=>a.user_id===session.user.id);} 
    if(t==='applications') return isAdmin()?db.applications:db.applications.filter(a=>a.user_id===session.user.id);
    if(t==='profiles') return isAdmin()?db.profiles:db.profiles.filter(p=>p.id===session.user.id);
    if(t==='admin_actions') return isAdmin()?db.admin_actions.map(a=>({...a,admin:{full_name:db.profiles.find(p=>p.id===a.admin_user_id).full_name}})):[];
    return db[t]; }
  function qb(t){const q={t,f:[],ord:null,lim:null,op:'select',payload:null,one:false};
    const b={select(){return b},eq(k,v){q.f.push([k,v]);return b},order(k,o){q.ord=[k,o];return b},limit(n){q.lim=n;return b},
      insert(p){q.op='insert';q.payload=p;return b},update(p){q.op='update';q.payload=p;return b},
      maybeSingle(){q.one='maybe';return b},single(){q.one='single';return b},
      then(res,rej){return Promise.resolve().then(()=>{
        if(!session&&t!=='x') return {data:null,error:{message:'permission denied',code:'42501'}};
        let r=rows(t).filter(x=>q.f.every(([k,v])=>String(x[k])===String(v)));
        if(q.op==='insert'){ if(t!=='applications') return {data:null,error:{code:'42501',message:'denied'}};
          if(db.applications.some(a=>a.user_id===session.user.id&&['pending','approved'].includes(a.status))) return {data:null,error:{code:'23505',message:'duplicate'}};
          db.applications.push({application_id:++aid,user_id:session.user.id,category_id:q.payload.category_id,motivation:q.payload.motivation,status:'pending',admin_remark:null,submitted_at:new Date().toISOString(),reviewed_at:null}); return {data:null,error:null};}
        if(q.op==='update'){ r.forEach(x=>Object.assign(x,q.payload)); const o=r[0]; return {data:q.one?o:r,error:null};}
        if(q.ord) r=[...r].sort((a,b)=>String(a[q.ord[0]])<String(b[q.ord[0]])?1:-1); if(q.lim) r=r.slice(0,q.lim);
        if(q.one) return {data:r[0]??null,error:null}; return {data:r,error:null};}).then(res,rej)}};
    return b;}
  const rpc=async(name,a)=>{ if(name==='verify_certificate'){const c=db.certificates.find(x=>x.certificate_no===a.p_certificate_no.toUpperCase()); if(!c) return {data:[],error:null};
      const ap=db.applications.find(x=>x.application_id===c.application_id); return {data:[{certificate_no:c.certificate_no,issue_date:c.issue_date,member_name:db.profiles.find(p=>p.id===ap.user_id).full_name,category_name:db.membership_categories.find(x=>x.category_id===ap.category_id).category_name,is_valid:ap.status==='approved'}],error:null};}
    if(!isAdmin()) return {data:null,error:{code:'42501',message:'Only an admin can do this'}};
    if(name==='admin_dashboard_counts'){const s=x=>db.applications.filter(a=>a.status===x).length; return {data:[{pending:s('pending'),approved:s('approved'),rejected:s('rejected'),total:db.applications.length,certificates:db.certificates.length}],error:null};}
    if(name==='review_application'){const ap=db.applications.find(x=>x.application_id===a.p_application_id); if(ap.status!=='pending') return {data:null,error:{message:'already reviewed'}};
      ap.status=a.p_status;ap.admin_remark=a.p_remark;ap.reviewed_at=new Date().toISOString(); db.admin_actions.push({action_id:db.admin_actions.length+1,admin_user_id:session.user.id,application_id:ap.application_id,action:a.p_status,remarks:a.p_remark,action_date:new Date().toISOString()});
      let no=null; if(a.p_status==='approved'){no='CMS-2026-0'+(++seq);db.certificates.push({application_id:ap.application_id,certificate_no:no,issue_date:'2026-12-01'});} return {data:no,error:null};}
    if(name==='update_application_remark'){db.applications.find(x=>x.application_id===a.p_application_id).admin_remark=a.p_remark;return {data:null,error:null};}
    if(name==='admin_update_member'){const p=db.profiles.find(x=>x.id===a.p_user_id);p.full_name=a.p_full_name;p.phone=a.p_phone;return {data:null,error:null};}
    return {data:null,error:{message:'unknown rpc'}};};
  const auth={async signInWithPassword({email,password}){const p=db.profiles.find(x=>x.email===email); if(!p||pw[email]!==password) return {data:{},error:{message:'Invalid login credentials'}};
      session={user:{id:p.id}}; emit('SIGNED_IN'); return {data:{session},error:null};},
    async signUp({email,password,options}){ if(db.profiles.some(p=>p.email===email)) return {data:{},error:{message:'User already registered'}};
      const id='u'+(db.profiles.length+1); db.profiles.push({id,full_name:options.data.full_name,email,phone:options.data.phone,role:'member',created_at:'x'}); pw[email]=password;
      session={user:{id}}; emit('SIGNED_IN'); return {data:{session},error:null};},
    async signOut(){session=null;emit('SIGNED_OUT');return {error:null}}, onAuthStateChange(f){listeners.push(f);return {data:{subscription:{}}}}, async getSession(){return {data:{session}}}};
  window.supabase={createClient:()=>({auth,from:qb,rpc})};
})();
