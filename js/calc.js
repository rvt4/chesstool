// ═══ CALC TAB · V2.35 ═══════════════════════════════════════════════════════
// Four trainers that share the main board:
//   Calculate  – think with the board visible, hide it, then enter the whole
//                line (your move, their reply, ...) by tapping squares on a
//                board that does NOT move. Graded against Stockfish's line.
//   Visualize  – see a position, board hides, a list of moves is shown as text,
//                then answer questions about the resulting position.
//   Notation   – coordinates, read a SAN move on the board, write the SAN move.
//   Blindfold  – a full game vs the bot with the board hidden; you type SAN.
// Depends on core.js (legalMoves, applyUci, uci2san, parseFen, ...) and the
// board/engine helpers in app.js. Pure helpers are exported on CalcLogic so
// they can be unit-tested outside the browser.
(function(){
'use strict';
const G=(typeof window!=='undefined')?window:globalThis;
const KEY='chesstool_calc_v1';
const EMPTY_FEN='8/8/8/8/8/8/8/8 w - - 0 1';
const PN={P:'pawn',N:'knight',B:'bishop',R:'rook',Q:'queen',K:'king'};

// ─── pure helpers ───────────────────────────────────────────────────────────
function rnd(n){return Math.floor(Math.random()*n);}
function pick(a){return a[rnd(a.length)];}
function shuffle(a){const b=a.slice();for(let i=b.length-1;i>0;i--){const j=rnd(i+1);const t=b[i];b[i]=b[j];b[j]=t;}return b;}
function sqRF(s){return{r:+s[1]-1,f:s.charCodeAt(0)-97};}
function pieceAt(fen,sq){const{bd}=parseFen(fen);const x=sqRF(sq);return GP(bd,x.r,x.f);}
function pieceLabel(p){return p?((isW(p)?'White ':'Black ')+PN[p.toUpperCase()]):'Empty';}
function isDark(sq){const x=sqRF(sq);return(x.r+x.f)%2===0;}

// SAN including the check / mate suffix (core's uci2san leaves it off).
function sanFull(fen,uci){
  let s=uci2san(fen,uci);
  const nf=applyUci(fen,uci),opp=parseFen(nf).turn;
  if(inCheck(nf,opp))s+=legalMoves(nf).length?'+':'#';
  return s;
}
// Walk UCI moves from fen, stopping at the first illegal one.
function walkLine(fen,ucis){
  const out={ucis:[],sans:[],fens:[fen]};let cur=fen;
  for(const u of (ucis||[])){
    if(!legalMoves(cur).includes(u))break;
    out.sans.push(sanFull(cur,u));cur=applyUci(cur,u);out.ucis.push(u);out.fens.push(cur);
  }
  return out;
}
// "21. Qxa6 Rxa6 22. Kg2" (or "21...Rxa6 22. Kg2" when black moves first)
function fmtLine(fen,sans){
  const p=parseFen(fen);let n=p.fm,t=p.turn;const out=[];
  sans.forEach((s,i)=>{
    if(t==='w')out.push(n+'.'+s);
    else{out.push((i===0?n+'...':'')+s);n++;}
    t=t==='w'?'b':'w';
  });
  return out.join(' ');
}
function normSan(s){return String(s).replace(/[x+#=!?\s]/g,'').replace(/0/g,'O').replace(/[–—]/g,'-');}
// Forgiving SAN input. Returns {uci} or {error:'empty'|'illegal'|'ambiguous'|'castle'}.
function parseSanInput(fen,text){
  const t=String(text||'').trim();if(!t)return{error:'empty'};
  const moves=legalMoves(fen),lower=t.toLowerCase();
  if(/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(lower)&&moves.includes(lower))return{uci:lower};
  const cs=t.replace(/0/g,'O').replace(/o/g,'O').replace(/[+#!?\s]/g,'');
  if(/^O-?O(-?O)?$/.test(cs)){
    const want=cs.replace(/-/g,'').length===3?'O-O-O':'O-O';
    const m=moves.find(u=>uci2san(fen,u)===want);
    return m?{uci:m}:{error:'castle'};
  }
  const n=normSan(t);
  const table=moves.map(u=>({u,k:normSan(uci2san(fen,u))}));
  let hit=table.filter(x=>x.k===n);
  if(!hit.length&&/^[nrqkb]/.test(n)&&n.length>=3){const alt=n[0].toUpperCase()+n.slice(1);hit=table.filter(x=>x.k===alt);}
  if(!hit.length&&/[1-8][qrbn]$/.test(n)){const alt=n.slice(0,-1)+n.slice(-1).toUpperCase();hit=table.filter(x=>x.k===alt);}
  if(!hit.length&&/^[NBRQK][a-h1-8]?[a-h][1-8]$/.test(n)&&n.length>=4){ // over-disambiguated
    const base=n[0]+n.slice(-2);hit=table.filter(x=>x.k===base&&(n[1]===x.u[0]||n[1]===x.u[1]));
  }
  if(!hit.length&&/^[NBRQK][a-h][1-8]$/.test(n)){ // omitted needed disambiguation
    const hs=table.filter(x=>/^[NBRQK]/.test(x.k)&&x.k[0]+x.k.slice(-2)===n);
    if(hs.length>1)return{error:'ambiguous'};
  }
  if(hit.length===1)return{uci:hit[0].u};
  if(hit.length>1)return{error:'ambiguous'};
  return{error:'illegal'};
}
// A random legal line that prefers captures, checks and piece moves.
function randomLine(fen,plies){
  const out=[];let cur=fen;
  for(let i=0;i<plies;i++){
    const ms=legalMoves(cur);if(!ms.length)break;
    const{bd}=parseFen(cur);
    const w=ms.map(u=>{
      let x=1;
      if(GP(bd,+u[3]-1,u.charCodeAt(2)-97))x+=3;
      const pc=GP(bd,+u[1]-1,u.charCodeAt(0)-97);
      if(pc&&pc.toUpperCase()!=='P')x+=1;
      if(pc&&pc.toUpperCase()==='K')x-=0.7;
      const nf=applyUci(cur,u);
      if(inCheck(nf,parseFen(nf).turn))x+=2;
      return Math.max(0.2,x);
    });
    let r=Math.random()*w.reduce((a,b)=>a+b,0),idx=0;
    for(let j=0;j<w.length;j++){r-=w[j];if(r<=0){idx=j;break;}idx=j;}
    out.push(ms[idx]);cur=applyUci(cur,ms[idx]);
  }
  return out;
}
function piecesOfSide(fen,side){
  const{bd}=parseFen(fen);const order='KQRBNP',list=[];
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){
    const p=GP(bd,r,f);if(!p||(side==='w'?!isW(p):!isB(p)))continue;
    const t=p.toUpperCase();list.push({t,s:(t==='P'?'':t)+S2A(r,f)});
  }
  list.sort((a,b)=>order.indexOf(a.t)-order.indexOf(b.t)||(a.s<b.s?-1:1));
  return list.map(x=>x.s);
}
function buildPgn(sans,result,white,black){
  let mv='';sans.forEach((s,i)=>{if(i%2===0)mv+=(Math.floor(i/2)+1)+'. ';mv+=s+' ';});
  return '[Event "ChessTool blindfold"]\n[White "'+white+'"]\n[Black "'+black+'"]\n[Result "'+result+'"]\n\n'+mv+result;
}
// Questions about the position after a random line (used by Visualize).
function buildVisQuestions(walk){
  const fens=walk.fens,fin=fens[fens.length-1],qs=[];
  const dests=walk.ucis.map(u=>u.slice(2,4)),origs=walk.ucis.map(u=>u.slice(0,2));
  const labels=()=>{
    const have=[];const{bd}=parseFen(fin);
    for(let r=0;r<8;r++)for(let f=0;f<8;f++){const p=GP(bd,r,f);if(p)have.push(pieceLabel(p));}
    return[...new Set(have)];
  };
  function what(sq){
    const right=pieceLabel(pieceAt(fin,sq));
    const pool=shuffle(labels().concat(['Empty']).filter(x=>x!==right));
    return{type:'what',sq,answer:right,options:shuffle([right].concat(pool.slice(0,5)))};
  }
  const half=Math.max(0,Math.floor(dests.length/2));
  qs.push(what(dests[half+rnd(dests.length-half)]||dests[dests.length-1]));
  let os=origs[rnd(origs.length)];
  if(qs[0].sq===os&&origs.length>1)os=origs[(origs.indexOf(os)+1)%origs.length];
  qs.push(what(os));
  // where is a unique piece that actually moved in the line
  const{bd}=parseFen(fin);const cnt={};
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){const p=GP(bd,r,f);if(p)cnt[p]=(cnt[p]||0)+1;}
  const moved=[];
  walk.ucis.forEach((u,i)=>{const p=pieceAt(fens[i],u.slice(0,2));if(p&&p.toUpperCase()!=='P')moved.push(p);});
  // a piece that moved may have been promoted/captured; only unique survivors qualify
  const cand=moved.filter(p=>cnt[p]===1);
  let ch=cand.length?pick(cand):(Math.random()<0.5?'K':'k');
  if(!cnt[ch])ch='K';
  let sq='';for(let r=0;r<8;r++)for(let f=0;f<8;f++)if(GP(bd,r,f)===ch)sq=S2A(r,f);
  qs.push({type:'where',sq,label:pieceLabel(ch).toLowerCase()});
  return qs;
}
// SAN option set for "write the move" (right answer + 3 look-alikes).
function sanOptions(fen,uci){
  const right=sanFull(fen,uci);
  const pc=pieceAt(fen,uci.slice(0,2));const ms=legalMoves(fen).filter(u=>u!==uci);
  const same=shuffle(ms.filter(u=>{const p=pieceAt(fen,u.slice(0,2));return p&&pc&&p===pc;}));
  const rest=shuffle(ms.filter(u=>!same.includes(u)));
  const out=[right];
  for(const u of same.concat(rest)){const s=sanFull(fen,u);if(!out.includes(s))out.push(s);if(out.length>=4)break;}
  return shuffle(out);
}
// Pick an instructive move to read/write: captures, checks, castles,
// disambiguated piece moves and promotions score higher.
function interestingMove(fen){
  const ms=legalMoves(fen);if(!ms.length)return null;
  const w=ms.map(u=>{
    const s=sanFull(fen,u);let x=1;
    if(s.includes('x'))x+=1.5;
    if(/[+#]/.test(s))x+=1.5;
    if(s.startsWith('O-O'))x+=2;
    if(/^[NBRQK][a-h1-8]x?[a-h][1-8]/.test(s))x+=2; // needs disambiguation
    if(s.includes('='))x+=2;
    return x;
  });
  let r=Math.random()*w.reduce((a,b)=>a+b,0);
  for(let j=0;j<w.length;j++){r-=w[j];if(r<=0)return ms[j];}
  return ms[ms.length-1];
}
G.CalcLogic={sanFull,walkLine,fmtLine,parseSanInput,randomLine,piecesOfSide,buildPgn,buildVisQuestions,sanOptions,interestingMove,isDark,pieceLabel,pieceAt};
if(typeof document==='undefined'){if(typeof module!=='undefined')module.exports=G.CalcLogic;return;}

// ─── progress ───────────────────────────────────────────────────────────────
function defProg(){return{
  calc:{lvl:2,mode:'forcing',log:[]},
  vis:{lvl:4,log:[]},
  not:{tap:{n:0,c:0,ms:0},color:{n:0,c:0},read:{n:0,c:0},write:{n:0,c:0},best:0},
  blind:{games:0,illegal:0,peeks:0,longest:0,log:[]}
};}
function loadProg(){
  const d=defProg();
  try{
    const raw=JSON.parse(localStorage.getItem(KEY)||'null');
    if(raw){for(const k of Object.keys(d)){if(raw[k]&&typeof raw[k]==='object')d[k]=Object.assign(d[k],raw[k]);}}
  }catch(e){}
  return d;
}
function saveProg(){try{localStorage.setItem(KEY,JSON.stringify(C.prog));}catch(e){}}

// ─── state ──────────────────────────────────────────────────────────────────
const C={
  active:false,sub:'calc',prog:loadProg(),timers:[],
  calc:{token:0,phase:'idle',recent:[]},
  vis:{token:0,phase:'idle'},
  not:{type:'sq',phase:'idle',view:'white',labels:false},
  blind:{on:false,token:0,rating:1400,color:'white',maxPeeks:3,peeks:0,illegal:0,msg:'',sans:[],thinking:false,done:false}
};
function later(fn,ms){const t=setTimeout(fn,ms);C.timers.push(t);return t;}
function clearTimers(){C.timers.forEach(clearTimeout);C.timers=[];}
function el(id){return document.getElementById(id);}

// ─── board helpers ──────────────────────────────────────────────────────────
function setLabels(on){['rlabels','flabels'].forEach(id=>{const e=el(id);if(e)e.style.visibility=on?'visible':'hidden';});}
function hidePieces(on){const b=el('board');if(b)b.classList.toggle('calchide',!!on);}
function setBoard(fen,o){
  o=o||{};
  FEN=fen;HIST=[fen];SANS=[];SEL=null;LDOTS=[];LF=null;LT=null;
  FLIPPED=!!o.flip;
  hidePieces(o.hide);setLabels(o.labels!==false);
  drawBoard();drawMoveList();
}
function mark(uci){if(uci)setLastUci(uci);}
function say(msg,cls){setStat(msg,cls||'info');setCoach(msg);}

// ─── position pools ─────────────────────────────────────────────────────────
function poolItems(){
  const a=[];
  if(typeof MY_PUZZLES!=='undefined'&&Array.isArray(MY_PUZZLES))MY_PUZZLES.forEach(p=>a.push({id:p.id,fen:p.fen,bestUci:p.bestUci,bestSan:p.bestSan,kind:'game',note:'In your real game you played '+p.playedSan+'.',title:'From your games'}));
  if(typeof POS_PUZZLES!=='undefined'&&Array.isArray(POS_PUZZLES))POS_PUZZLES.forEach(p=>a.push({id:p.id,fen:p.fen,bestUci:p.bestUci,bestSan:p.bestSan,kind:'positional',title:p.title,game:p.game,explanation:p.explanation}));
  return a;
}
function widePool(){
  const a=poolItems().map(x=>x.fen);
  try{const keys=Object.keys(DB||{});for(let i=0;i<60&&keys.length;i++)a.push(pick(keys));}catch(e){}
  return a.length?a:[INIT];
}

// ═══ CALCULATE ═════════════════════════════════════════════════════════════
const FORCING=/[x+#]/;
const QUIET_PLIES=3;
// Forcing pool: bundled positions whose best move is a check/capture, plus
// "punish it" positions (right after your real blunder) that the engine
// confirms start with a check or capture.
function punishItems(){
  if(typeof MY_PUZZLES==='undefined')return[];
  const out=[];
  MY_PUZZLES.forEach(p=>{
    try{
      const u=legalMoves(p.fen).find(m=>sanFull(p.fen,m).replace(/[+#]/g,'')===String(p.playedSan).replace(/[+#?!]/g,''));
      if(!u)return;
      const fen=applyUci(p.fen,u);if(!legalMoves(fen).length)return;
      out.push({id:'pun-'+p.id,fen,kind:'punish',title:'Punish the mistake',note:'This is the position after you played '+p.playedSan+' in a real game.'});
    }catch(e){}
  });
  return out;
}
function modePool(mode){
  const base=poolItems();
  if(mode==='quiet')return base.filter(x=>x.bestSan&&!FORCING.test(x.bestSan));
  return base.filter(x=>FORCING.test(x.bestSan||'')).concat(punishItems());
}
function calcNew(){
  const S=C.calc;S.token++;const tok=S.token,mode=C.prog.calc.mode;
  clearTimers();
  const pool=modePool(mode);
  if(!pool.length){S.phase='empty';render();return;}
  const recent=new Set(S.recent||[]);
  let cand=shuffle(pool.filter(x=>!recent.has(x.id)));if(!cand.length)cand=shuffle(pool);
  S.phase='loading';render();say('Finding a position…','info');
  const start=(it,res)=>{
    S.recent=[it.id].concat(S.recent||[]).slice(0,40);
    S.item=it;S.fen=it.fen;S.side=parseFen(it.fen).turn;S.mode=mode;
    S.plies=mode==='quiet'?QUIET_PLIES:2*C.prog.calc.lvl-1;
    S.phase='think';S.line=[];S.fens=[it.fen];S.misses=0;S.peeks=0;
    S.root=res;S.result=null;S.judge=null;S.replay=null;
    setBoard(it.fen,{flip:S.side==='b',hide:false,labels:true});
    say((S.side==='w'?'White':'Black')+' to move.','info');
    render();
  };
  coachWaitForEngine(()=>{
    if(!C.active||C.calc.token!==tok)return;
    const on=!!(SF&&SF_READY&&!SF_FAILED);
    let i=0;
    (function next(){
      let it=cand[i++];
      if(!on){it=cand.find(x=>x.kind!=='punish');if(it)start(it,null);else{S.phase='empty';render();}return;}
      sfAnalyzePositionFresh(it.fen,14,res=>{
        if(!C.active||C.calc.token!==tok)return;
        if(it.kind==='punish'&&i<Math.min(8,cand.length)&&!(res&&FORCING.test(sanFull(it.fen,res.best))))return next();
        if(it.kind==='punish'&&!(res&&FORCING.test(sanFull(it.fen,res.best))))it=cand.find(x=>x.kind!=='punish')||it;
        start(it,it===cand[i-1]?res:null);
      });
    })();
  });
}
function calcHide(){
  const S=C.calc;if(S.phase!=='think')return;
  S.phase='enter';SEL=null;hidePieces(true);drawBoard();
  say('Board hidden. Tap the piece, then its square — the board will not move.','info');
  render();
}
function calcPeek(){
  const S=C.calc;if(S.phase!=='enter')return;
  S.peeks++;hidePieces(false);render();
  later(()=>{if(C.calc.phase==='enter'){hidePieces(true);}},2500);
}
function calcTap(rank,file){
  const S=C.calc;if(S.phase!=='enter'||S.line.length>=S.plies)return;
  const fen=S.fens[S.fens.length-1],pr=parseFen(fen),p=GP(pr.bd,rank,file),sq=S2A(rank,file);
  if(!SEL){
    if(p&&friendly(p,pr.turn)){SEL={r:rank,f:file};drawBoard();return;}
    S.misses++;
    say('No '+(pr.turn==='w'?'white':'black')+' piece on '+sq+' in the position you calculated to. Your mental board has drifted.','bad');
    render();return;
  }
  if(SEL.r===rank&&SEL.f===file){SEL=null;drawBoard();return;}
  if(p&&friendly(p,pr.turn)){SEL={r:rank,f:file};drawBoard();return;}
  let u=S2A(SEL.r,SEL.f)+sq;const ms=legalMoves(fen);
  if(!ms.includes(u)&&ms.includes(u+'q'))u+='q';
  SEL=null;
  if(!ms.includes(u)){
    S.misses++;drawBoard();
    say('Illegal from the position you calculated to — recheck what is on the board.','bad');
    render();return;
  }
  S.line.push(u);S.fens.push(applyUci(fen,u));drawBoard();
  const nxt=S.fens[S.fens.length-1];
  if(!legalMoves(nxt).length)say('Line ends here ('+(inCheck(nxt,parseFen(nxt).turn)?'checkmate':'stalemate')+'). Commit it.','ok');
  else if(S.line.length>=S.plies)say('Line complete. Commit it to see how you did.','ok');
  else say('Entered '+S.line.length+'/'+S.plies+'. '+(S.line.length%2?'Now predict their reply.':'Your next move.'),'info');
  render();
}
function calcUndo(){
  const S=C.calc;
  if(C.sub==='calc'&&S.phase==='enter'&&S.line.length){S.line.pop();S.fens.pop();SEL=null;drawBoard();render();}
}
function calcCommit(){
  const S=C.calc;if(S.phase!=='enter'||!S.line.length)return;
  S.phase='done';hidePieces(false);SEL=null;drawBoard();
  gradeCalc();
}
function evTxt(v){if(v==null)return'?';if(Math.abs(v)>=99)return v>0?'mate for you':'mate against you';return(v>=0?'+':'')+v.toFixed(1);}
const TOL=0.5; // pawns a move may give up and still count
const clampEv=v=>Math.max(-10,Math.min(10,v));
// Judge every ply on its own: is it close to the best move for whoever is
// moving? Equally good moves pass; the engine's exact line is not required.
function gradeCalc(){
  const S=C.calc,tok=S.token,user=walkLine(S.fen,S.line);
  const alive=()=>C.active&&C.calc.token===tok;
  const marks=[];let rootPv=null,endEv=null;
  const finish=()=>{
    const bad=marks.findIndex(m=>m&&!m.ok);
    const graded=marks.length===user.ucis.length&&marks.every(m=>m);
    const complete=user.ucis.length>=S.plies||!legalMoves(user.fens[user.fens.length-1]).length;
    const verdict=!graded&&bad<0?'ungraded':bad===0?'miss':(bad<0&&complete)?'perfect':'good';
    S.result={verdict,user,marks,bad,pv:rootPv,endEv,complete};
    if(verdict!=='ungraded'){const P=C.prog.calc;P.log.push({l:S.mode==='quiet'?2:P.lvl,md:S.mode,v:verdict,m:S.misses,p:S.peeks,t:Date.now()});P.log=P.log.slice(-200);saveProg();}
    setBoard(S.fen,{flip:S.side==='b',hide:false,labels:true});
    say(verdict==='perfect'?'Every move holds up.':verdict==='good'?(bad<0?'Good so far, but the line stopped short.':'Check move '+(bad+1)+' of your line.'):verdict==='miss'?'The first move does not hold up.':'Engine unavailable — not graded.',verdict==='miss'?'bad':'info');
    render();
  };
  if(!(SF&&SF_READY&&!SF_FAILED)){finish();return;}
  const score=(fen,res)=>{const v=res&&whiteEvalToSide(infoWhiteEval(fen,res.info),parseFen(fen).turn);return v==null?null:clampEv(v);};
  const step=i=>{
    if(!alive())return;
    if(i>=user.ucis.length){
      const end=user.fens[user.fens.length-1];
      const done=v=>{endEv=v;finish();};
      if(!legalMoves(end).length){done(inCheck(end,parseFen(end).turn)?(parseFen(end).turn===S.side?-10:10):0);return;}
      sfAnalyzePositionFresh(end,14,r=>{if(!alive())return;const v=score(end,r);done(v==null?null:(parseFen(end).turn===S.side?v:-v));});
      return;
    }
    const fen=user.fens[i],u=user.ucis[i];
    const withBest=res=>{
      if(!alive())return;
      const best=score(fen,res);
      if(best==null){marks[i]=null;step(i+1);return;}
      if(i===0)rootPv=walkLine(fen,(res.info.pv&&res.info.pv.length?res.info.pv:[res.best]).slice(0,S.plies));
      const bestSan=sanFull(fen,res.best);
      if(u===res.best){marks[i]={ok:true,bestSan};step(i+1);return;}
      sfAnalyzePlayedMoveFresh(fen,u,14,r=>{
        if(!alive())return;
        const mine=score(fen,r);
        marks[i]=mine==null?null:{ok:best-mine<=TOL,bestSan,loss:best-mine};
        step(i+1);
      });
    };
    if(i===0&&S.root)withBest(S.root);else sfAnalyzePositionFresh(fen,14,withBest);
  };
  say('Checking each move with Stockfish…','info');render();
  step(0);
}
function calcJudge(k){const S=C.calc;if(S.result&&S.result.endEv!=null&&S.judge==null){S.judge=k;render();}}
function slipTrend(){
  const log=C.prog.calc.log;if(!log.length)return'';
  const avg=a=>(a.reduce((n,x)=>n+(x.m||0),0)/a.length).toFixed(1);
  const now=log.slice(-10),before=log.slice(-20,-10);
  return'<div class="cxnote">Slips per position, last '+now.length+': <b>'+avg(now)+'</b>'+(before.length?' · '+before.length+' before that: '+avg(before):'')+'</div>';
}
function calcReplay(which,i){
  const S=C.calc;if(!S.result)return;
  const w=which==='pv'?S.result.pv:S.result.user;if(!w)return;
  i=Math.max(0,Math.min(w.fens.length-1,i));S.replay={which,i};
  FEN=w.fens[i];HIST=[FEN];SANS=[];SEL=null;LDOTS=[];LF=null;LT=null;
  if(i>0)mark(w.ucis[i-1]);
  drawBoard();render();
}
function calcAdvice(){
  const P=C.prog.calc,here=P.log.filter(x=>x.l===P.lvl&&x.md==='forcing').slice(-6);
  if(P.mode!=='forcing'||here.length<4)return'';
  const good=here.filter(x=>x.v!=='miss').length,perf=here.filter(x=>x.v==='perfect').length;
  if(perf>=4&&P.lvl<6)return'You are cruising at this depth — try '+(P.lvl+1)+' moves.';
  if(good<=1&&P.lvl>2)return'Rough stretch — drop to '+(P.lvl-1)+' moves and rebuild.';
  return'';
}
function renderCalc(){
  const S=C.calc,P=C.prog.calc;let h='';
  const q=P.mode==='quiet';
  h+='<div class="cxrow">'+[['forcing','Forcing'],['quiet','Quiet']].map(m=>'<button class="skb'+(P.mode===m[0]?' on':'')+'" onclick="calcUI(\'cmode\',\''+m[0]+'\')">'+m[1]+'</button>').join('')+'</div>';
  if(!q)h+='<div class="cxrow">'+[2,3,4,5,6].map(n=>'<button class="skb'+(P.lvl===n?' on':'')+'" onclick="calcUI(\'lvl\','+n+')">'+n+' mv</button>').join('')+'</div>';
  const here=P.log.filter(x=>x.md===P.mode&&(q||x.l===P.lvl)).slice(-10);
  h+='<div class="cxnote">'+(q?'Look 2 moves ahead, then judge the position.':'Follow the checks, captures and threats.')+' Last '+here.length+': <b>'+here.filter(x=>x.v==='perfect').length+' clean</b> · '+here.filter(x=>x.v==='good').length+' partial · '+here.filter(x=>x.v==='miss').length+' missed.</div>'+slipTrend();
  if(S.phase==='loading')return h+'<div class="cxnote">Finding a position…</div>';
  if(S.phase==='empty')return h+'<div class="cxnote">No positions are bundled in this build.</div>';
  if(S.phase==='idle')return h+'<button class="cb p" style="width:100%" onclick="calcUI(\'new\')">▶ Start</button>';
  const it=S.item,sideName=S.side==='w'?'White':'Black';
  if(S.phase==='think'){
    h+='<div class="cxq"><b>'+escHtml(it.title||'Position')+'</b> · '+sideName+' to move.</div>';
    h+='<div class="cxnote">Enter '+S.plies+' moves in total, yours and theirs. When you have a line, hide the board.</div>';
    h+='<div class="cxrow"><button class="cb p" onclick="calcUI(\'hide\')">🙈 Hide board &amp; enter line</button><button class="cb" onclick="calcUI(\'new\')">Skip</button></div>';
    return h;
  }
  if(S.phase==='enter'){
    const san=walkLine(S.fen,S.line).sans;
    h+='<div class="cxq"><b>Ply '+Math.min(S.line.length+1,S.plies)+' of '+S.plies+'</b> · '+(S.line.length%2?'their reply':'your move')+'</div>';
    h+='<div class="cxline">'+(san.length?escHtml(fmtLine(S.fen,san)):'<span class="dim">Tap a square to start…</span>')+'</div>';
    h+='<div class="cxnote">Slips so far: <b>'+S.misses+'</b> · Peeks: '+S.peeks+'. Castle by moving the king two squares.</div>';
    h+='<div class="cxrow"><button class="cb p" onclick="calcUI(\'commit\')"'+(S.line.length?'':' disabled')+'>✓ Commit line</button><button class="cb" onclick="calcUI(\'undo\')">↩ Undo</button><button class="cb" onclick="calcUI(\'peek\')">👁 Peek (start)</button></div>';
    return h;
  }
  if(S.phase==='done'){
    const R=S.result;
    if(!R)return h+'<div class="cxnote">Checking each move with Stockfish…</div>';
    const mine=R.user.sans.map((s,i)=>{const m=R.marks[i];return'<span class="'+(!m?'dim':m.ok?'ok':'no')+'">'+escHtml(s)+'</span>';}).join(' ');
    const showLine='<div class="cxnote">Your line (<span class="ok">green</span> = holds up, <span class="no">red</span> = gives something away)</div><div class="cxline">'+mine+'</div>';
    const choices=[['better','Better'],['equal','About equal'],['worse','Worse']];
    // Quiet mode: judge the final position before anything is revealed.
    if(S.mode==='quiet'&&R.endEv!=null&&S.judge==null){
      h+='<div class="cxq"><b>After your line, how do you stand?</b></div><div class="cxline">'+escHtml(fmtLine(S.fen,R.user.sans))+'</div>';
      return h+'<div class="cxrow">'+choices.map(c=>'<button class="cb" onclick="calcUI(\'judge\',\''+c[0]+'\')">'+c[1]+'</button>').join('')+'</div>';
    }
    h+='<div class="cxq"><b>'+({perfect:'✓ Clean line',good:'◐ Partly right',miss:'✗ Missed',ungraded:'Not graded'})[R.verdict]+'</b></div>'+showLine;
    R.marks.forEach((m,i)=>{if(m&&!m.ok)h+='<div class="cxnote">'+escHtml(R.user.sans[i])+(i%2?' is not their best reply':' gives up about '+m.loss.toFixed(1))+'. Better: <b>'+escHtml(m.bestSan)+'</b>.</div>';});
    if(R.pv)h+='<div class="cxnote">One engine line</div><div class="cxline">'+escHtml(fmtLine(S.fen,R.pv.sans))+'</div>';
    if(S.judge){
      const truth=R.endEv>0.7?'better':R.endEv<-0.7?'worse':'equal';
      h+='<div class="cxnote">Your judgment: <b>'+(S.judge===truth?'correct':'off')+'</b>. Stockfish has the end position at '+evTxt(R.endEv)+' for you.</div>';
    }
    h+='<div class="cxnote">Visualization slips: <b>'+S.misses+'</b> · Peeks: '+S.peeks+'.</div>';
    if(S.item.note)h+='<div class="cxnote">'+escHtml(S.item.note)+'</div>';
    if(S.item.explanation)h+='<div class="cxnote"><b>The idea:</b> '+escHtml(S.item.explanation)+'</div>';
    const rp=S.replay;
    h+='<div class="cxrow"><button class="skb'+(rp&&rp.which==='pv'?' on':'')+'" onclick="calcUI(\'rp\',\'pv\')">▶ Engine line</button><button class="skb'+(rp&&rp.which==='me'?' on':'')+'" onclick="calcUI(\'rp\',\'me\')">▶ My line</button></div>';
    if(rp){const w=rp.which==='pv'?R.pv:R.user;h+='<div class="cxrow"><button class="cb" onclick="calcUI(\'step\',-1)">◀</button><span class="cxnote" style="flex:1;text-align:center;margin:8px 0">ply '+rp.i+' / '+(w?w.ucis.length:0)+'</span><button class="cb" onclick="calcUI(\'step\',1)">▶</button></div>';}
    h+='<div class="cxrow"><button class="cb p" style="flex:1" onclick="calcUI(\'new\')">Next position →</button></div>';
    const adv=calcAdvice();if(adv)h+='<div class="cxnote"><b>'+adv+'</b></div>';
    return h;
  }
  return h;
}

// ═══ VISUALIZE ═════════════════════════════════════════════════════════════
function visNew(){
  const V=C.vis;V.token++;
  const lvl=C.prog.vis.lvl;let start,walk,tries=0;
  do{start=pick(widePool());walk=walkLine(start,randomLine(start,lvl));tries++;}while(walk.ucis.length<Math.min(2,lvl)&&tries<8);
  if(walk.ucis.length<1){V.phase='empty';render();return;}
  V.start=start;V.walk=walk;V.final=walk.fens[walk.fens.length-1];
  V.qs=buildVisQuestions(walk);V.qi=0;V.right=0;V.phase='study';V.answered=false;V.fb='';
  setBoard(start,{flip:parseFen(start).turn==='b',hide:false,labels:true});
  say('Study the position, then hide the board.','info');render();
}
function visHide(){
  const V=C.vis;if(V.phase!=='study')return;
  V.phase='ask';hidePieces(true);drawBoard();
  say('Board hidden. Hold the position and play the moves in your head.','info');render();
}
function visFinish(){
  const V=C.vis;V.phase='review';
  const P=C.prog.vis;P.log.push({l:P.lvl,c:V.right,n:V.qs.length,t:Date.now()});P.log=P.log.slice(-40);saveProg();
  FEN=V.final;HIST=[FEN];SANS=[];SEL=null;LDOTS=[];
  LF=null;LT=null;mark(V.walk.ucis[V.walk.ucis.length-1]);
  hidePieces(false);drawBoard();
  say('You got '+V.right+' of '+V.qs.length+'. Board shows the final position.',V.right===V.qs.length?'ok':'info');
  render();
}
function visAnswer(opt){
  const V=C.vis;if(V.phase!=='ask'||V.answered)return;
  const q=V.qs[V.qi];if(q.type!=='what')return;
  V.answered=true;const ok=q.options[opt]===q.answer;if(ok)V.right++;
  V.fb=(ok?'✓ ':'✗ ')+q.sq+' holds: '+q.answer+'.';render();
}
function visTap(rank,file){
  const V=C.vis;if(V.phase!=='ask'||V.answered)return;
  const q=V.qs[V.qi];if(q.type!=='where')return;
  const sq=S2A(rank,file),ok=sq===q.sq;V.answered=true;if(ok)V.right++;
  V.fb=ok?'✓ '+sq+'.':'✗ You tapped '+sq+'. It is on '+q.sq+'.';
  SEL=null;LF=null;LT=sqRF(q.sq);drawBoard();render(); // highlight shows even with pieces hidden
}
function visNext(){
  const V=C.vis;if(!V.answered)return;
  V.qi++;V.answered=false;V.fb='';LF=null;LT=null;
  if(V.qi>=V.qs.length){visFinish();return;}
  drawBoard();render();
}
function renderVis(){
  const V=C.vis,P=C.prog.vis;let h='';
  h+='<div class="cxrow">'+[2,4,6,8,10].map(n=>'<button class="skb'+(P.lvl===n?' on':'')+'" onclick="calcUI(\'vlvl\','+n+')">'+n+' plies</button>').join('')+'</div>';
  const here=P.log.filter(x=>x.l===P.lvl).slice(-8);
  const tot=here.reduce((a,x)=>a+x.n,0),cor=here.reduce((a,x)=>a+x.c,0);
  h+='<div class="cxnote">Recent at this length: <b>'+(tot?Math.round(cor/tot*100)+'%':'—')+'</b> correct. Start at 2–4 plies; move up when you are consistently above 80%.</div>';
  if(V.phase==='empty')return h+'<div class="cxnote">Could not build a line from that position — tap Start again.</div><button class="cb p" onclick="calcUI(\'vnew\')">Start</button>';
  if(V.phase==='idle')return h+'<button class="cb p" style="width:100%" onclick="calcUI(\'vnew\')">▶ Start</button>';
  if(V.phase==='study'){
    h+='<div class="cxnote">Study the position. When you are ready the board hides and the moves are listed as text; then you answer 3 questions about the final position.</div>';
    h+='<div class="cxrow"><button class="cb p" onclick="calcUI(\'vhide\')">🙈 Hide board &amp; show moves</button><button class="cb" onclick="calcUI(\'vnew\')">Skip</button></div>';
    return h;
  }
  const line=fmtLine(V.start,V.walk.sans);
  h+='<div class="cxnote">Moves to play in your head:</div><div class="cxline">'+escHtml(line)+'</div>';
  if(V.phase==='ask'){
    const q=V.qs[V.qi];
    h+='<div class="cxq"><b>Q'+(V.qi+1)+'/'+V.qs.length+'</b> · ';
    if(q.type==='what'){
      h+='What is on <b>'+q.sq+'</b> after those moves?</div>';
      h+='<div class="qmovelist cxopts">'+q.options.map((o,i)=>'<button class="cb" onclick="calcUI(\'vans\','+i+')"'+(V.answered?' disabled':'')+'>'+escHtml(o)+'</button>').join('')+'</div>';
    }else{
      h+='Tap the square of the <b>'+q.label+'</b> on the board.</div>';
    }
    if(V.fb)h+='<div class="cxq">'+escHtml(V.fb)+'</div><button class="cb p" style="width:100%" onclick="calcUI(\'vnext\')">'+(V.qi+1>=V.qs.length?'Show final position':'Next question →')+'</button>';
    return h;
  }
  if(V.phase==='review'){
    h+='<div class="cxq"><b>'+V.right+' / '+V.qs.length+'</b> correct. The board now shows the position after the moves.</div>';
    h+='<div class="cxrow"><button class="cb p" style="flex:1" onclick="calcUI(\'vnew\')">Next position →</button></div>';
  }
  return h;
}

// ═══ NOTATION ═════════════════════════════════════════════════════════════
function notNew(){
  const N=C.not,P=C.prog.not;N.phase='ask';N.fb='';N.t0=Date.now();N.answered=false;SEL=null;
  if(N.type==='sq'){
    const view=N.view==='random'?pick(['white','black']):N.view;
    let sq;do{sq=S2A(rnd(8),rnd(8));}while(sq===N.sq);
    N.sq=sq;N.kind=Math.random()<0.25?'color':'tap';
    setBoard(EMPTY_FEN,{flip:view==='black',hide:false,labels:N.labels});
    say(N.kind==='tap'?'Tap '+sq+'.':'Light or dark: '+sq+'?','info');
  }else{
    const pool=widePool();let fen,u,tries=0;
    do{fen=pick(pool);u=interestingMove(fen);tries++;}while(!u&&tries<10);
    if(!u){return;}
    N.fen=fen;N.uci=u;N.san=sanFull(fen,u);
    setBoard(fen,{flip:parseFen(fen).turn==='b',hide:false,labels:true});
    if(N.type==='read'){say('Play '+N.san+' on the board.','info');}
    else{
      mark(u);drawBoard();N.opts=sanOptions(fen,u);
      say('Which notation is the highlighted move?','info');
    }
  }
  render();
}
function notRecord(kind,ok,ms){
  const P=C.prog.not,b=P[kind];b.n++;if(ok)b.c++;if(ms)b.ms=(b.ms||0)+ms;
  if(kind==='tap'||kind==='color'){C.not.streak=ok?(C.not.streak||0)+1:0;if(C.not.streak>P.best)P.best=C.not.streak;}
  saveProg();
}
function notTap(rank,file){
  const N=C.not;
  if(N.type==='sq'){
    if(N.answered||N.kind!=='tap')return;
    const sq=S2A(rank,file),ok=sq===N.sq,ms=Date.now()-N.t0;
    N.answered=true;notRecord('tap',ok,ms);
    say(ok?'✓ '+sq+' ('+(ms/1000).toFixed(1)+'s)':'✗ That was '+sq+'. You wanted '+N.sq+'.',ok?'ok':'bad');
    if(!ok){LF=null;LT=sqRF(N.sq);drawBoard();}
    later(notNew,ok?450:1300);render();return;
  }
  if(N.type!=='read'||N.answered)return;
  const pr=parseFen(FEN),p=GP(pr.bd,rank,file);
  if(!SEL){if(p&&friendly(p,pr.turn)){SEL={r:rank,f:file};drawBoard();}return;}
  if(SEL.r===rank&&SEL.f===file){SEL=null;drawBoard();return;}
  if(p&&friendly(p,pr.turn)){SEL={r:rank,f:file};drawBoard();return;}
  let u=S2A(SEL.r,SEL.f)+S2A(rank,file);const ms=legalMoves(FEN);
  if(!ms.includes(u)&&ms.includes(u+'q'))u+='q';
  SEL=null;
  if(u===N.uci){
    N.answered=true;notRecord('read',true);mark(u);drawBoard();say('✓ '+N.san,'ok');later(notNew,600);render();return;
  }
  N.answered=true;notRecord('read',false);
  const theirs=ms.includes(u)?sanFull(FEN,u):null;
  say('✗ '+N.san+' is the highlighted move'+(theirs?' — you played '+theirs+'.':'.'),'bad');
  mark(N.uci);drawBoard();render();
}
function notColor(isDarkAnswer){
  const N=C.not;if(N.type!=='sq'||N.kind!=='color'||N.answered)return;
  const ok=isDarkAnswer===isDark(N.sq),ms=Date.now()-N.t0;N.answered=true;notRecord('color',ok,ms);
  say((ok?'✓ ':'✗ ')+N.sq+' is '+(isDark(N.sq)?'dark':'light')+'.',ok?'ok':'bad');
  later(notNew,ok?450:1300);render();
}
function notChoose(i){
  const N=C.not;if(N.type!=='write'||N.answered)return;
  const ok=N.opts[i]===N.san;N.answered=true;notRecord('write',ok);
  say(ok?'✓ '+N.san:'✗ It was '+N.san+'.',ok?'ok':'bad');render();
}
function renderNot(){
  const N=C.not,P=C.prog.not;let h='';
  const tabs=[['sq','Squares'],['read','Read move'],['write','Write move']];
  h+='<div class="cxrow">'+tabs.map(t=>'<button class="skb'+(N.type===t[0]?' on':'')+'" onclick="calcUI(\'ntype\',\''+t[0]+'\')">'+t[1]+'</button>').join('')+'</div>';
  const pct=b=>b.n?Math.round(b.c/b.n*100)+'% of '+b.n:'—';
  if(N.type==='sq'){
    const avg=P.tap.n?((P.tap.ms/P.tap.n)/1000).toFixed(1)+'s avg':'';
    h+='<div class="cxnote">Tap the named square on an empty board, or say whether it is light or dark. Tap: <b>'+pct(P.tap)+'</b> '+avg+' · Color: <b>'+pct(P.color)+'</b> · Best streak <b>'+P.best+'</b> · current '+(N.streak||0)+'.</div>';
    h+='<div class="cxrow"><button class="skb'+(N.view==='white'?' on':'')+'" onclick="calcUI(\'nview\',\'white\')">White view</button><button class="skb'+(N.view==='black'?' on':'')+'" onclick="calcUI(\'nview\',\'black\')">Black view</button><button class="skb'+(N.view==='random'?' on':'')+'" onclick="calcUI(\'nview\',\'random\')">Random</button><button class="skb'+(N.labels?' on':'')+'" onclick="calcUI(\'nlabels\')">Labels '+(N.labels?'on':'off')+'</button></div>';
    if(N.phase==='idle')return h+'<button class="cb p" style="width:100%" onclick="calcUI(\'nnew\')">▶ Start</button>';
    h+='<div class="cxq"><b>'+(N.kind==='tap'?'Tap '+N.sq:'Is '+N.sq+' light or dark?')+'</b></div>';
    if(N.kind==='color')h+='<div class="cxrow"><button class="cb" style="flex:1" onclick="calcUI(\'ncolor\',0)"'+(N.answered?' disabled':'')+'>Light</button><button class="cb" style="flex:1" onclick="calcUI(\'ncolor\',1)"'+(N.answered?' disabled':'')+'>Dark</button></div>';
    return h;
  }
  if(N.type==='read'){
    h+='<div class="cxnote">A move is written in text; find it on the board. Includes captures, checks, castling and "which knight?" disambiguation. Accuracy: <b>'+pct(P.read)+'</b>.</div>';
    if(N.phase==='idle')return h+'<button class="cb p" style="width:100%" onclick="calcUI(\'nnew\')">▶ Start</button>';
    h+='<div class="cxq">Play: <b style="font-size:1.1rem">'+escHtml(N.san)+'</b> <span class="cxnote">('+(parseFen(N.fen).turn==='w'?'White':'Black')+' to move)</span></div>';
    h+='<div class="cxrow">'+(N.answered?'<button class="cb p" style="flex:1" onclick="calcUI(\'nnew\')">Next →</button>':'<button class="cb" onclick="calcUI(\'nnew\')">Skip</button>')+'</div>';
    return h;
  }
  h+='<div class="cxnote">The highlighted squares show a move. Pick its correct notation. Accuracy: <b>'+pct(P.write)+'</b>.</div>';
  if(N.phase==='idle')return h+'<button class="cb p" style="width:100%" onclick="calcUI(\'nnew\')">▶ Start</button>';
  h+='<div class="cxq">Which is the highlighted move? <span class="cxnote">('+(parseFen(N.fen).turn==='w'?'White':'Black')+' to move)</span></div>';
  h+='<div class="qmovelist cxopts">'+N.opts.map((o,i)=>'<button class="cb" onclick="calcUI(\'nchoose\','+i+')"'+(N.answered?' disabled':'')+'>'+escHtml(o)+'</button>').join('')+'</div>';
  if(N.answered)h+='<button class="cb p" style="width:100%;margin-top:6px" onclick="calcUI(\'nnew\')">Next →</button>';
  return h;
}

// ═══ BLINDFOLD ════════════════════════════════════════════════════════════
function blindStart(){
  const B=C.blind;B.token++;
  let col=B.color;if(col==='random')col=pick(['white','black']);
  B.user=col;B.on=true;B.done=false;B.peeks=0;B.illegal=0;B.msg='';B.sans=[];B.thinking=false;B.pgn='';
  setBoard(INIT,{flip:col==='black',hide:true,labels:true});
  say('Blindfold game. You are '+col+'. Type moves like e4, Nf3, exd5, O-O.','info');
  render();
  if(col==='black')later(blindBot,500);
  else focusInput();
}
function focusInput(){later(()=>{const i=el('cxmove');if(i)i.focus();},60);}
function blindPlay(uci,byBot){
  const B=C.blind,san=sanFull(FEN,uci);
  setLastUci(uci);
  const nf=applyUci(FEN,uci);
  FEN=nf;HIST.push(nf);SANS.push(san);B.sans.push(san);SEL=null;
  drawBoard();
  return san;
}
function blindCheckEnd(){
  const B=C.blind,ms=legalMoves(FEN);
  if(!ms.length){
    const mate=inCheck(FEN,parseFen(FEN).turn);
    if(mate){const userToMove=parseFen(FEN).turn===(B.user==='white'?'w':'b');blindEnd(userToMove?'You were checkmated.':'Checkmate — you win!',userToMove?'loss':'win');}
    else blindEnd('Stalemate — draw.','draw');
    return true;
  }
  const ad=(typeof autoDrawReason==='function')?autoDrawReason():null;
  if(ad){blindEnd(ad,'draw');return true;}
  return false;
}
function blindEnd(text,res){
  const B=C.blind;B.on=false;B.done=true;B.thinking=false;B.result=res;B.endText=text;
  const P=C.prog.blind;P.games++;P.illegal+=B.illegal;P.peeks+=B.peeks;P.longest=Math.max(P.longest,B.sans.length);
  P.log.push({r:res,pl:B.sans.length,il:B.illegal,pk:B.peeks,rt:B.rating,t:Date.now()});P.log=P.log.slice(-30);saveProg();
  const resultStr=res==='win'?(B.user==='white'?'1-0':'0-1'):res==='loss'?(B.user==='white'?'0-1':'1-0'):res==='draw'?'1/2-1/2':'*';
  B.pgn=buildPgn(B.sans,resultStr,B.user==='white'?'Me (blindfold)':'Bot '+B.rating,B.user==='white'?'Bot '+B.rating:'Me (blindfold)');
  hidePieces(false);drawBoard();
  say(text,res==='win'?'ok':'info');
  render();
}
function blindBot(){
  const B=C.blind;if(!B.on)return;
  B.thinking=true;const tok=B.token;blindUpdate();
  chooseRatedMoveWithTactics(FEN,B.rating,(uci)=>{
    if(!C.active||!B.on||B.token!==tok)return;
    B.thinking=false;
    if(!uci||!legalMoves(FEN).includes(uci)){const lm=legalMoves(FEN);if(!lm.length){blindCheckEnd();return;}uci=lm[0];}
    const san=blindPlay(uci,true);
    B.msg='Bot played <b>'+escHtml(san)+'</b>. Your move.';
    if(!blindCheckEnd()){blindUpdate();focusInput();}
  });
}
function blindSubmit(){
  const B=C.blind;if(!B.on||B.thinking)return;
  const inp=el('cxmove');if(!inp)return;
  const text=inp.value;if(!text.trim())return;
  const r=parseSanInput(FEN,text);
  if(r.error){
    B.illegal++;
    B.msg=r.error==='ambiguous'?'More than one piece can do that — add the file or rank (e.g. Nbd2). Not counted against you.':'<b>'+escHtml(text.trim())+'</b> is not legal in the position. Recount the board.';
    if(r.error==='ambiguous')B.illegal--;
    blindUpdate();inp.select();return;
  }
  inp.value='';
  const san=blindPlay(r.uci,false);
  B.msg='You played <b>'+escHtml(san)+'</b>.';
  if(blindCheckEnd())return;
  blindUpdate();
  later(blindBot,350);
}
function blindPeek(){
  const B=C.blind;if(!B.on||B.thinking||B.peeks>=B.maxPeeks)return;
  B.peeks++;hidePieces(false);blindUpdate();
  later(()=>{if(C.blind.on)hidePieces(true);},3000);
}
function blindPieces(){
  const B=C.blind;if(!B.on||B.thinking||B.peeks>=B.maxPeeks)return;
  B.peeks++;
  B.msg='<b>White:</b> '+piecesOfSide(FEN,'w').join(' ')+'<br><b>Black:</b> '+piecesOfSide(FEN,'b').join(' ');
  blindUpdate();
}
function blindResign(){
  const B=C.blind;if(!B.on)return;
  if(!B.arm){B.arm=true;blindUpdate();later(()=>{B.arm=false;if(C.sub==='blind'&&B.on)blindUpdate();},3000);return;}
  B.arm=false;blindEnd('You resigned.','loss');
}
function blindUpdate(){
  const B=C.blind;
  const m=el('cxbmsg'),l=el('cxblog'),a=el('cxbact');
  if(!m||!l||!a){render();return;}
  const half=B.sans.length;
  m.innerHTML=B.thinking?'<span class="cxnote">Bot is thinking…</span>':(B.msg||'');
  l.textContent=B.sans.length?fmtLine(INIT,B.sans):'(no moves yet)';
  const left=B.maxPeeks-B.peeks;
  a.innerHTML='<button class="cb" onclick="calcUI(\'bpeek\')"'+(left>0?'':' disabled')+'>👁 Peek 3s ('+left+')</button><button class="cb" onclick="calcUI(\'bpieces\')"'+(left>0?'':' disabled')+'>📋 Pieces ('+left+')</button><button class="cb" onclick="calcUI(\'bresign\')">'+(B.arm?'Tap again':'🏳 Resign')+'</button>';
}
function renderBlind(){
  const B=C.blind,P=C.prog.blind;let h='';
  if(B.on){
    h+='<div class="cxq"><b>You are '+B.user+'.</b> Board hidden — keep it in your head.</div>';
    h+='<div id="cxbmsg" class="cxq"></div>';
    h+='<input id="cxmove" class="cxinput" type="text" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send" placeholder="Your move: e4, Nf3, exd5, O-O" onkeydown="if(event.key===\'Enter\'){calcUI(\'bsubmit\');}">';
    h+='<div class="cxrow"><button class="cb p" style="flex:1" onclick="calcUI(\'bsubmit\')">Play move</button></div>';
    h+='<div class="cxrow" id="cxbact"></div>';
    h+='<div class="cxnote">Moves so far:</div><div class="cxline" id="cxblog"></div>';
    later(blindUpdate,0);
    return h;
  }
  if(B.done){
    h+='<div class="cxq"><b>'+escHtml(B.endText||'Game over')+'</b></div>';
    h+='<div class="cxnote">'+B.sans.length+' plies · illegal tries: '+B.illegal+' · peeks used: '+B.peeks+'. The board now shows the final position.</div>';
    h+='<div class="cxnote">PGN (paste into chess.com analysis):</div><textarea class="cxinput" rows="5" readonly onclick="this.select()">'+escHtml(B.pgn)+'</textarea>';
    h+='<div class="cxrow"><button class="cb p" style="flex:1" onclick="calcUI(\'bstart\')">New game</button></div>';
    return h;
  }
  h+='<div class="cxnote">A full game with the board hidden. You type each move; the bot answers in text. Illegal tries show you where your picture slipped. Record: <b>'+P.games+'</b> games · longest <b>'+P.longest+'</b> plies.</div>';
  h+='<div class="cxnote">Bot strength</div><div class="cxrow">'+[1200,1400,1600,1800].map(r=>'<button class="skb'+(B.rating===r?' on':'')+'" onclick="calcUI(\'brate\','+r+')">'+r+'</button>').join('')+'</div>';
  h+='<div class="cxnote">You play</div><div class="cxrow">'+['white','black','random'].map(c=>'<button class="skb'+(B.color===c?' on':'')+'" onclick="calcUI(\'bcolor\',\''+c+'\')">'+c[0].toUpperCase()+c.slice(1)+'</button>').join('')+'</div>';
  h+='<div class="cxnote">Tip: start with 8-10 moves from a known opening line (your Caro-Kann as Black is ideal), then keep playing. You get '+B.maxPeeks+' peeks per game.</div>';
  h+='<button class="cb p" style="width:100%" onclick="calcUI(\'bstart\')">▶ Start game</button>';
  return h;
}

// ─── shell ──────────────────────────────────────────────────────────────────
function render(){
  const body=el('calcbody');if(!body)return;
  const tabs=[['calc','Calculate'],['vis','Visualize'],['not','Notation'],['blind','Blindfold']];
  let h='<div class="cxrow">'+tabs.map(t=>'<button class="skb'+(C.sub===t[0]?' on':'')+'" onclick="calcUI(\'sub\',\''+t[0]+'\')">'+t[1]+'</button>').join('')+'</div>';
  h+=C.sub==='calc'?renderCalc():C.sub==='vis'?renderVis():C.sub==='not'?renderNot():renderBlind();
  body.innerHTML=h;
  const sc=el('calcscore');
  if(sc)sc.textContent=C.sub==='calc'?(C.prog.calc.mode==='quiet'?'quiet':C.prog.calc.lvl+'-move lines'):C.sub==='vis'?C.prog.vis.lvl+' plies':C.sub==='not'?'notation':'blindfold';
}
function enterSub(k){
  clearTimers();
  C.calc.token++;C.vis.token++;
  if(C.blind.on&&k!=='blind'){C.blind.on=false;C.blind.token++;}
  C.sub=k;SEL=null;LDOTS=[];
  if(k==='calc'){C.calc.phase='idle';setBoard(INIT,{flip:false,hide:false,labels:true});say('Calculate: think, hide the board, then enter the whole line.','info');}
  if(k==='vis'){C.vis.phase='idle';setBoard(INIT,{flip:false,hide:false,labels:true});say('Visualize: study, hide, follow the moves in your head, answer questions.','info');}
  if(k==='not'){C.not.phase='idle';setBoard(C.not.type==='sq'?EMPTY_FEN:INIT,{flip:false,hide:false,labels:C.not.type!=='sq'||C.not.labels});say('Notation trainer.','info');}
  if(k==='blind'){C.blind.done=false;setBoard(INIT,{flip:false,hide:false,labels:true});say('Blindfold: play a whole game without seeing the board.','info');}
  render();
}
G.calcUI=function(a,x){
  switch(a){
    case 'sub':enterSub(x);break;
    case 'lvl':C.prog.calc.lvl=x;saveProg();calcNew();break;
    case 'new':calcNew();break;
    case 'cmode':C.prog.calc.mode=x;saveProg();calcNew();break;
    case 'judge':calcJudge(x);break;
    case 'hide':calcHide();break;
    case 'commit':calcCommit();break;
    case 'undo':calcUndo();break;
    case 'peek':calcPeek();break;
    case 'rp':calcReplay(x,0);break;
    case 'step':{const S=C.calc;if(S.replay)calcReplay(S.replay.which,S.replay.i+x);}break;
    case 'vlvl':C.prog.vis.lvl=x;saveProg();visNew();break;
    case 'vnew':visNew();break;
    case 'vhide':visHide();break;
    case 'vans':visAnswer(x);break;
    case 'vnext':visNext();break;
    case 'ntype':C.not.type=x;enterSub('not');break;
    case 'nview':C.not.view=x;render();break;
    case 'nlabels':C.not.labels=!C.not.labels;setLabels(C.not.labels);render();break;
    case 'nnew':notNew();break;
    case 'ncolor':notColor(!!x);break;
    case 'nchoose':notChoose(x);break;
    case 'brate':C.blind.rating=x;render();break;
    case 'bcolor':C.blind.color=x;render();break;
    case 'bstart':blindStart();break;
    case 'bsubmit':blindSubmit();break;
    case 'bpeek':blindPeek();break;
    case 'bpieces':blindPieces();break;
    case 'bresign':blindResign();break;
  }
};
G.calcClick=function(rank,file){
  if(!C.active)return;
  if(C.sub==='calc')calcTap(rank,file);
  else if(C.sub==='vis')visTap(rank,file);
  else if(C.sub==='not')notTap(rank,file);
};
G.calcUndo=calcUndo;
G.CalcState=C; // exposed for debugging / tests
G.calcRestart=function(){
  if(C.sub==='calc'&&C.calc.phase==='enter'){C.calc.line=[];C.calc.fens=[C.calc.fen];SEL=null;drawBoard();render();}
  else if(C.sub==='calc'&&C.calc.phase!=='idle')calcNew();
};
G.calcEnter=function(){
  C.active=true;document.body.classList.add('calcmode');
  initSF();
  enterSub(C.sub);
};
G.calcLeave=function(){
  if(!C.active)return;
  C.active=false;document.body.classList.remove('calcmode');clearTimers();C.calc.token++;C.vis.token++;C.blind.token++;
  C.blind.on=false;
  hidePieces(false);setLabels(true);
};
})();
