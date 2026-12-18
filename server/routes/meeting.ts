import { Router } from "express";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { YoutubeTranscript } from "youtube-transcript";
import { MAX_MEDIA_FILE_SIZE_BYTES, UPLOAD_DIR } from "../config.js";
import { getMeetingStore } from "../services/meetingStore.js";
import { activeMeeting, getMeetingToken, startImportJob, startMeeting, stopMeeting, enumerateDevices } from "../services/meetingSupervisor.js";
import { validLanguage, validSource } from "../../shared/meeting.js";
import { extractYoutubeId } from "../services/fileService.js";
import { meetingNotes } from "../services/meetingNotes.js";
import { meetingQuestions } from "../services/meetingQuestions.js";
const router=Router();
const meetingUploadDir = path.join(UPLOAD_DIR, "meeting-imports");
const audioUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(meetingUploadDir, { recursive: true });
      cb(null, meetingUploadDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "").replace(/[^a-zA-Z0-9.]/g, "").slice(0, 12);
      cb(null, `meeting-${Date.now()}-${randomUUID().slice(0, 8)}${ext}`);
    },
  }),
  limits: { fileSize: MAX_MEDIA_FILE_SIZE_BYTES },
});
const handleAudioUpload = (req: any, res: any, next: any) => {
  audioUpload.single("file")(req, res, (err: any) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "Tệp ghi âm vượt quá giới hạn dung lượng cho phép." });
    }
    return res.status(400).json({ error: err?.message || "Invalid audio upload" });
  });
};
function local(req:any):boolean { const ip=req.socket?.remoteAddress||""; return ip==="127.0.0.1"||ip==="::1"||ip==="::ffff:127.0.0.1"; }
router.use((req,res,next)=>{ if(!local(req)) return res.status(403).json({error:"Loopback only"}); const host=req.get("host"); if(!host||!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host))return res.status(403).json({error:"Host rejected"}); const origin=req.get("origin"); if(origin){try{const u=new URL(origin);if(u.host!==host||!(u.hostname==="localhost"||u.hostname==="127.0.0.1"||u.hostname==="[::1]"))return res.status(403).json({error:"Origin rejected"});}catch{return res.status(403).json({error:"Origin rejected"});}} if(req.path!=="/token"&&req.get("x-meeting-token")!==getMeetingToken())return res.status(401).json({error:"Meeting token required"}); next();});
router.post("/sessions/:id/question",async(req,res)=>{
  const question=req.body?.question;
  if(typeof question!=="string"||!question.trim()||question.length>1000)return res.status(400).json({error:"Question must contain 1–1000 characters"});
  if(!getMeetingStore().get(req.params.id))return res.status(404).json({error:"Session not found"});
  try{res.json(await meetingQuestions.ask(req.params.id,question));}catch(e:any){res.status(409).json({error:e.message});}
});
router.get("/sessions/:id/note",(req,res)=>{try{res.json(meetingNotes.state(req.params.id));}catch(e:any){res.status(404).json({error:e.message});}});
router.post("/sessions/:id/note",(req,res)=>{try{res.status(202).json(meetingNotes.request(req.params.id));}catch(e:any){res.status(409).json({error:e.message});}});
router.get("/token",(_req,res)=>res.json({token:getMeetingToken()}));
router.get("/sessions",(_req,res)=>res.json({sessions:getMeetingStore().list()}));
router.get("/devices",async(req,res)=>{if(!validSource(req.query.source))return res.status(400).json({error:"Invalid source"});if(req.query.source==="web"||req.query.source==="file")return res.json({devices:[]});try{res.json({devices:await enumerateDevices(req.query.source)});}catch(e:any){res.status(503).json({error:e.message});}});
router.post("/sessions/import-web",async(req,res)=>{
  const {url,title,mode="auto",final_engine="whisper",language="auto",vocabulary="",max_seconds}=req.body||{};
  if(typeof url!=="string"||!url.trim()||url.length>2000)return res.status(400).json({error:"Invalid web URL"});
  const videoId=extractYoutubeId(url.trim());
  if(!videoId)return res.status(400).json({error:"Chỉ hỗ trợ đường dẫn YouTube hợp lệ (watch, shorts, youtu.be)."});
  if(title!==undefined&&(typeof title!=="string"||title.length>200))return res.status(400).json({error:"Invalid title"});
  if(!["auto","asr","captions"].includes(mode))return res.status(400).json({error:"Invalid import mode"});
  if(!["sherpa","whisper","funasr"].includes(final_engine))return res.status(400).json({error:"Invalid final_engine"});
  if(!validLanguage(language))return res.status(400).json({error:"Invalid language"});
  if(typeof vocabulary!=="string"||vocabulary.length>1000)return res.status(400).json({error:"Invalid vocabulary"});
  let parsedMaxSeconds: number | undefined;
  if(max_seconds!==undefined){
    const n=Number(max_seconds);
    if(!Number.isFinite(n)||n<=0||n>14400)return res.status(400).json({error:"Invalid max_seconds"});
    parsedMaxSeconds=n;
  }
  const canonicalUrl=`https://www.youtube.com/watch?v=${videoId}`;
  const sessionTitle=title?.trim()||`YouTube [${videoId}]`;
  const store=getMeetingStore();

  if(mode==="captions"||mode==="auto"){
    try{
      const raw=await YoutubeTranscript.fetchTranscript(videoId);
      const cleaned=(raw||[])
        .map(item=>({
          text:String(item.text||"").replace(/&amp;#39;/g,"'").replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&amp;/g,"&").replace(/\s+/g," ").trim(),
          start_ms:Math.max(0,Math.round(Number(item.offset)||0)),
          duration:Math.max(0,Number(item.duration)||0),
        }))
        .filter(item=>Boolean(item.text));
      if(cleaned.length){
        const session=store.create("web",null,sessionTitle);
        for(const item of cleaned){
          store.append(session.id,{type:"transcript.final",segment:{id:randomUUID(),revision:1,start_ms:item.start_ms,end_ms:Math.round(item.start_ms+item.duration),source:"web",text_raw:item.text}});
        }
        store.append(session.id,{type:"status",status:"stopped"});
        try{meetingNotes.request(session.id);}catch{}
        return res.status(201).json({session:store.get(session.id)});
      }
      if(mode==="captions")return res.status(404).json({error:"Video không có phụ đề để trích xuất."});
    }catch(e:any){
      if(e?.message?.includes("active"))return res.status(409).json({error:e.message});
      if(mode==="captions")return res.status(500).json({error:e?.message||"Không thể trích xuất phụ đề từ video."});
    }
  }

  try{
    if(activeMeeting())return res.status(409).json({error:"A meeting session is already active"});
    const session=store.create("web",null,sessionTitle);
    startImportJob({
      id:session.id,
      source:"web",
      sourceType:"youtube",
      input:canonicalUrl,
      finalEngine:final_engine,
      language,
      vocabulary,
      maxSeconds:parsedMaxSeconds,
    });
    return res.status(201).json({session:store.get(session.id)});
  }catch(e:any){
    return res.status(e.message?.includes("active")?409:500).json({error:e.message||"Không thể xử lý âm thanh từ video."});
  }
});
router.post("/sessions/import-audio",handleAudioUpload,async(req,res)=>{
  const file=req.file;
  let handedOff=false;
  const cleanupUpload=async()=>{
    if(!handedOff&&file?.path){
      await fs.promises.rm(file.path,{force:true}).catch(()=>{});
    }
  };
  try{
    if(!file||file.size<=0)return res.status(400).json({error:"Vui lòng chọn tệp ghi âm hợp lệ."});
    const {title,consent,final_engine="whisper",language="auto",vocabulary="",max_seconds}=req.body||{};
    const consented=consent===true||consent==="true";
    if(!consented)return res.status(400).json({error:"Explicit consent is required"});
    if(!["sherpa","whisper","funasr"].includes(final_engine))return res.status(400).json({error:"Invalid final_engine"});
    if(!validLanguage(language))return res.status(400).json({error:"Invalid language"});
    if(typeof vocabulary!=="string"||vocabulary.length>1000)return res.status(400).json({error:"Invalid vocabulary"});
    if(title!==undefined&&(typeof title!=="string"||title.length>200))return res.status(400).json({error:"Invalid title"});
    let parsedMaxSeconds: number | undefined;
    if(max_seconds!==undefined&&max_seconds!==""){
      const n=Number(max_seconds);
      if(!Number.isFinite(n)||n<=0||n>14400)return res.status(400).json({error:"Invalid max_seconds"});
      parsedMaxSeconds=n;
    }
    if(activeMeeting())return res.status(409).json({error:"A meeting session is already active"});
    const store=getMeetingStore();
    const fallbackTitle=path.basename(file.originalname||"Tệp ghi âm").slice(0,200)||"Tệp ghi âm";
    const session=store.create("file",null,title?.trim()||fallbackTitle);
    handedOff=true;
    startImportJob({
      id:session.id,
      source:"file",
      sourceType:"audio",
      input:file.path,
      finalEngine:final_engine,
      language,
      vocabulary,
      maxSeconds:parsedMaxSeconds,
      cleanupPaths:[file.path],
    });
    return res.status(201).json({session:store.get(session.id)});
  }catch(e:any){
    return res.status(e.message?.includes("active")?409:500).json({error:e.message||"Không thể nhập tệp ghi âm."});
  }finally{
    await cleanupUpload();
  }
});
router.post("/sessions",(req,res)=>{const {source,device,title,consent,final_engine="sherpa",language="auto",vocabulary=""}=req.body||{};if(source==="web"||source==="file")return res.status(400).json({error:"Use /sessions/import-web or /sessions/import-audio for web/file sources"});if(!["sherpa","whisper","funasr"].includes(final_engine)||!validLanguage(language)||typeof vocabulary!=="string"||vocabulary.length>1000||!validSource(source)||consent!==true|| (device!==undefined&&(typeof device!=="string"||!/^\d{1,5}$/.test(device))) || (title!==undefined&&(typeof title!=="string"||title.length>200)))return res.status(400).json({error:"Invalid session request; explicit consent is required"});try{if(meetingNotes.busy())throw new Error("Wait for the local note job to finish before starting capture");const session=getMeetingStore().create(source,device||null,title?.trim()||new Date().toLocaleString());startMeeting(session.id,source,device,final_engine,vocabulary,undefined,language);res.status(201).json({session:getMeetingStore().get(session.id)});}catch(e:any){res.status(409).json({error:e.message});}});
router.get("/sessions/:id/events",(req,res)=>{if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:"Invalid session id"});const after=Number(req.query.after??0);if(!Number.isSafeInteger(after)||after<0)return res.status(400).json({error:"Invalid cursor"});try{const events=getMeetingStore().events(req.params.id,after);res.json({events,next_seq:events.at(-1)?.seq??after});}catch(e:any){res.status(404).json({error:e.message});}});
router.get("/sessions/:id/export",(req,res)=>{const s=getMeetingStore().get(req.params.id);if(!s)return res.status(404).json({error:"Session not found"});const events=getMeetingStore().events(s.id,0,100000);const lines=[`# ${s.title}`,``, `Source: ${s.source}`,`Created: ${s.created_at}`,``];for(const e of events){if(e.type==="transcript.final")lines.push(`- [${e.segment.start_ms}–${e.segment.end_ms} ms] ${e.segment.source}: ${e.segment.text_raw}`);else if(e.type==="gap")lines.push(`- Gap ${e.start_ms}–${e.end_ms} ms: ${e.reason}`);else if(e.type==="error")lines.push(`- Error: ${e.message}`);}res.type("text/markdown").attachment(`${s.id}.md`).send(lines.join("\n"));});
router.get("/sessions/:id",(req,res)=>{const session=getMeetingStore().get(req.params.id);if(session) res.json({session}); else res.status(404).json({error:"Session not found"});});
router.post("/sessions/:id/stop",async(req,res)=>{const s=getMeetingStore().get(req.params.id);if(!s)return res.status(404).json({error:"Session not found"});await stopMeeting(s.id);const current=getMeetingStore().get(s.id);if(current?.status==="starting"||current?.status==="recording")getMeetingStore().append(s.id,{type:"status",status:"stopped"});res.json({session:getMeetingStore().get(s.id)});});
router.delete("/sessions/:id",(req,res)=>{try{const deleted=getMeetingStore().delete(req.params.id);if(deleted){meetingNotes.cancel(req.params.id);meetingQuestions.cancel(req.params.id);}res.json({deleted});}catch(e:any){res.status(409).json({error:e.message});}});
export default router;
