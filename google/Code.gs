/**
 * 똑!똑! redcap 3번방: Google Apps Script 서버
 *
 * - 웹앱 실행 권한: "나(소유자)"로 실행, 액세스: "모든 사용자"
 * - 직원은 로그인 없이 사용합니다. 브라우저에는 아무것도 저장하지 않고, 내 예약은 이름 + 비밀번호로 조회·취소합니다.
 * - 관리 화면은 소유자 본인(구글 로그인 상태) 또는 관리 링크(?key=...)로만 열립니다.
 * - 데이터는 소유자 드라이브의 스프레드시트 한 개에 저장합니다.
 * - 구글 캘린더는 소유자 권한으로 서버에서 직접 읽고 씁니다. 일정 제목은 관리 화면에만 내려갑니다.
 */

const SHEET_NAME = "docs";
const MAX_DOC_CHARS = 45000;
const AUTH_SHEET = "auth"; // 이름별 비밀번호 해시 (공유 데이터와 분리, 브라우저로 내려가지 않음)
const CREATE_KEYS = ["pw", "mail", "date", "start", "duration", "asap", "kind", "title", "repName", "extra", "urgent", "urgentReason", "status", "createdAt"];
const STAFF_PATCH_KEYS = ["seenChange", "ack", "ackAt", "updatedAt", "status"];

// ---------- 최초 1회: 편집기에서 setup 실행 ----------
function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("SHEET_ID")) {
    const ss = SpreadsheetApp.create("똑!똑! redcap 3번방 데이터 (지우지 마세요)");
    const sh = ss.getSheets()[0];
    sh.setName(SHEET_NAME);
    sh.getRange(1, 1, 1, 3).setValues([["path", "json", "updatedAt"]]);
    props.setProperty("SHEET_ID", ss.getId());
  }
  if (!props.getProperty("EXEC_KEY")) props.setProperty("EXEC_KEY", Utilities.getUuid().replace(/-/g, ""));
  CalendarApp.getDefaultCalendar(); // 캘린더 권한 요청
  const url = ScriptApp.getService().getUrl() || "(아직 배포 전: 배포 후 다시 실행하면 링크가 나옵니다)";
  Logger.log("데이터 시트: https://docs.google.com/spreadsheets/d/" + props.getProperty("SHEET_ID"));
  Logger.log("직원용 링크: " + url);
  Logger.log("관리 화면 링크 (나만 보관): " + url + "?key=" + props.getProperty("EXEC_KEY"));
}

// 관리 링크가 새어 나갔을 때: 편집기에서 실행하면 새 관리 링크가 만들어지고 예전 링크는 막힙니다.
function resetExecKey() {
  PropertiesService.getScriptProperties().deleteProperty("EXEC_KEY");
  setup();
}

// ---------- 웹앱 진입 ----------
function doGet(e) {
  const p = (e && e.parameter) || {};
  const exec = isOwnerRequest_(p.key);
  const cfg = {
    inviteUrl: ScriptApp.getService().getUrl(),
    isExec: exec,
    execKey: exec ? execKey_() : "",
    view: exec && p.view !== "reporter" ? "exec" : "reporter",
  };
  // JS 문자열 리터럴로 넣음: '<' 는 \u003c 로 바꿔 </script> 조기 종료를 막음
  const lit = JSON.stringify(JSON.stringify(cfg)).replace(/</g, "\\u003c");
  const html = HtmlService.createHtmlOutputFromFile("Index").getContent().replace('"__RB_CFG__"', function () { return lit; });
  return HtmlService.createHtmlOutput(html)
    .setTitle("똑!똑! redcap 3번방")
    .addMetaTag("viewport", "width=device-width, initial-scale=1, viewport-fit=cover")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function execKey_() { return PropertiesService.getScriptProperties().getProperty("EXEC_KEY") || ""; }
function isOwnerRequest_(key) {
  const k = execKey_();
  if (k && key && String(key) === k) return true;
  try {
    const a = Session.getActiveUser().getEmail(), o = Session.getEffectiveUser().getEmail();
    return !!a && a === o;
  } catch (_) { return false; }
}

// ---------- 저장소 ----------
function sheet_() {
  const id = PropertiesService.getScriptProperties().getProperty("SHEET_ID");
  if (!id) throw new Error("not_setup");
  return SpreadsheetApp.openById(id).getSheetByName(SHEET_NAME);
}
function readAll_() {
  const sh = sheet_(), n = sh.getLastRow();
  const out = {};
  if (n < 2) return out;
  sh.getRange(2, 1, n - 1, 2).getValues().forEach(function (r) {
    if (!r[0]) return;
    try { out[r[0]] = JSON.parse(r[1]); } catch (_) {}
  });
  return out;
}
function writeDoc_(path, data) {
  const sh = sheet_(), n = sh.getLastRow();
  const json = JSON.stringify(data);
  if (json.length > MAX_DOC_CHARS) throw new Error("too_large");
  const paths = n >= 2 ? sh.getRange(2, 1, n - 1, 1).getValues().map(function (r) { return r[0]; }) : [];
  const i = paths.indexOf(path);
  if (i >= 0) sh.getRange(i + 2, 2, 1, 2).setValues([[json, new Date()]]);
  else sh.appendRow([path, json, new Date()]);
}
function version_() {
  const c = CacheService.getScriptCache().get("ver");
  if (c) return c;
  const v = PropertiesService.getScriptProperties().getProperty("VER") || "0";
  CacheService.getScriptCache().put("ver", v, 21600);
  return v;
}
function bump_() {
  const v = String(Date.now());
  PropertiesService.getScriptProperties().setProperty("VER", v);
  CacheService.getScriptCache().put("ver", v, 21600);
  CacheService.getScriptCache().remove("snap");
  return v;
}
function snapshot_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get("snap");
  if (hit) { try { return JSON.parse(hit); } catch (_) {} }
  const s = { v: version_(), docs: readAll_() };
  const str = JSON.stringify(s);
  if (str.length < 95000) cache.put("snap", str, 600);
  return s;
}

function deepMerge_(a, b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return b;
  const out = a && typeof a === "object" && !Array.isArray(a) ? Object.assign({}, a) : {};
  Object.keys(b).forEach(function (k) { out[k] = deepMerge_(out[k], b[k]); });
  return out;
}

// 직원 쓰기 검사: 자기 문서만, 새 예약은 '승인 대기'로만, 기존 예약은 취소·확인 표시만
function checkStaffPatch_(cur, data) {
  const keys = Object.keys(data || {});
  if (keys.length !== 1 || keys[0] !== "bookings" || typeof data.bookings !== "object") throw new Error("forbidden");
  const curB = (cur && cur.bookings) || {};
  const clean = {};
  Object.keys(data.bookings).forEach(function (bid) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(bid)) throw new Error("forbidden");
    const patch = data.bookings[bid] || {}, had = curB[bid];
    const allowed = had ? STAFF_PATCH_KEYS : CREATE_KEYS;
    const c = {};
    Object.keys(patch).forEach(function (k) {
      if (allowed.indexOf(k) < 0) throw new Error("forbidden");
      c[k] = patch[k];
    });
    if (!had && c.status !== "pending") throw new Error("forbidden");
    if (had && "status" in c && c.status !== "cancelled") throw new Error("forbidden");
    if (had && c.status === "cancelled" && ["pending", "approved", "called"].indexOf(had.status) < 0) throw new Error("forbidden");
    clean[bid] = c;
  });
  return { bookings: clean };
}
function hash_(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s)));
}

// ---------- 이름 + 비밀번호 ----------
// 대표 참석자 칸의 첫 단어(이름)와 비밀번호로 어느 기기에서든 내 예약을 찾습니다.
function authSheet_() {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  let sh = ss.getSheetByName(AUTH_SHEET);
  if (!sh) { sh = ss.insertSheet(AUTH_SHEET); sh.getRange(1, 1, 1, 6).setValues([["name", "path", "bid", "salt", "hash", "mail"]]); sh.hideSheet(); }
  return sh;
}
function nameKey_(s) { return String(s || "").trim().split(/\s+/)[0].slice(0, 20); }
function validMail_(m) { return typeof m === "string" && m.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.trim()); }
function validPw_(pw) { return typeof pw === "string" && pw.length >= 4 && pw.length <= 20; }
// 새 예약에서 비밀번호를 떼어 내 해시만 따로 저장하고, 공유 데이터에는 그날의 신청 순번(seq)만 남김 (잠금 안에서 호출)
function takePasswords_(path, cur, data, required, docs) {
  const bs = (data && data.bookings) || {}, curB = (cur && cur.bookings) || {};
  Object.keys(bs).forEach(function (bid) {
    const b = bs[bid];
    if (!b || typeof b !== "object" || curB[bid]) { if (b) { delete b.pw; delete b.mail; } return; }
    const mail = validMail_(b.mail) ? String(b.mail).trim() : "";
    delete b.mail;
    if (!("pw" in b)) { if (required) throw new Error("pw_required"); return; }
    if (!validPw_(b.pw) || !nameKey_(b.repName)) throw new Error("pw_required");
    let seq = 0; // 같은 날짜로 들어온 신청 수 + 1
    Object.keys(docs).forEach(function (p) {
      if (p.indexOf("requests/") !== 0) return;
      const all = (docs[p] && docs[p].bookings) || {};
      Object.keys(all).forEach(function (k) { if (all[k] && all[k].date === b.date) seq = Math.max(seq, Number(all[k].seq) || 1); });
    });
    const salt = Utilities.getUuid();
    authSheet_().appendRow([nameKey_(b.repName), path, bid, salt, hash_(salt + b.pw), mail]);
    delete b.pw;
    b.seq = seq + 1;
    if (!docs[path]) docs[path] = { bookings: {} };
    if (!docs[path].bookings) docs[path].bookings = {};
    docs[path].bookings[bid] = b; // 같은 요청에 여러 건이 와도 순번이 겹치지 않게
  });
}
// 이름·비밀번호 확인 (10분에 5번 틀리면 그 이름은 잠김). 맞는 예약들의 위치를 돌려줌
function checkPw_(name, pw) {
  const key = nameKey_(name);
  if (!key || typeof pw !== "string") throw new Error("bad_login");
  const cache = CacheService.getScriptCache(), fk = "fail_" + hash_(key).slice(0, 40);
  const fails = Number(cache.get(fk) || "0");
  if (fails >= 5) throw new Error("locked");
  const sh = authSheet_(), n = sh.getLastRow();
  const rows = n >= 2 ? sh.getRange(2, 1, n - 1, 6).getValues() : [];
  const hits = [];
  rows.forEach(function (r, i) { if (r[0] === key && hash_(r[3] + pw) === r[4]) hits.push({ path: r[1], bid: r[2], mail: String(r[5] || ""), row: i + 2 }); });
  if (!hits.length) { cache.put(fk, String(fails + 1), 600); throw new Error("bad_login"); }
  cache.remove(fk);
  return hits;
}
function itemsOut_(hits, docs) {
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
  return hits.map(function (a) {
    const d = docs[a.path], b = d && d.bookings && d.bookings[a.bid];
    return b ? { uid: a.path.split("/")[1], id: a.bid, booking: b, mail: a.mail } : null;
  }).filter(function (x) { return x && x.booking.date >= today; })
    .sort(function (x, y) { return (x.booking.date + x.booking.start).localeCompare(y.booking.date + y.booking.start); });
}
function rbLookup(req) {
  req = req || {};
  return { items: itemsOut_(checkPw_(req.name, req.pw), readAll_()) };
}
// 이름·비밀번호로 확인한 뒤 알림 메일을 고치거나 지움. 이미 확정된 예약이면 확정 메일을 바로 보냄
function rbSetMail(req) {
  req = req || {};
  const hits = checkPw_(req.name, req.pw);
  const a = hits.filter(function (h) { return h.path === "requests/" + req.uid && h.bid === req.id; })[0];
  if (!a) throw new Error("bad_login");
  const mail = String(req.mail || "").trim();
  if (mail && !validMail_(mail)) throw new Error("bad_mail");
  authSheet_().getRange(a.row, 6).setValue(mail);
  a.mail = mail;
  const docs = readAll_(), b = docs[a.path] && docs[a.path].bookings && docs[a.path].bookings[a.bid];
  let sent = false;
  if (mail && b && ["approved", "called"].indexOf(b.status) >= 0) { sendMail_(confirmMail_(b, mail)); sent = true; }
  return { items: itemsOut_(hits, docs), sent: sent };
}
function rbCancel(req) {
  req = req || {};
  const hits = checkPw_(req.name, req.pw);
  const a = hits.filter(function (h) { return h.path === "requests/" + req.uid && h.bid === req.id; })[0];
  if (!a) throw new Error("bad_login");
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const docs = readAll_(), cur = docs[a.path] && docs[a.path].bookings && docs[a.path].bookings[a.bid];
    if (!cur || ["pending", "approved", "called"].indexOf(cur.status) < 0) throw new Error("not_cancellable");
    const patch = { bookings: {} }; patch.bookings[a.bid] = { status: "cancelled", updatedAt: Date.now() };
    writeDoc_(a.path, deepMerge_(docs[a.path], patch));
    bump_();
  } finally { lock.releaseLock(); }
  const snap = snapshot_();
  return { snap: snap, items: itemsOut_(hits, snap.docs) };
}

// ---------- 브라우저에서 부르는 함수 ----------
function rbPoll(sinceV) {
  const v = version_();
  if (sinceV && String(sinceV) === v) return { v: v, same: true };
  return snapshot_();
}

function rbWrite(req) {
  req = req || {};
  const path = String(req.path || ""), mode = req.mode === "set" ? "set" : "update";
  const auth = req.auth || {};
  const isExec = !!auth.key && auth.key === execKey_();
  let m;
  if (path === "exec/state" || path === "exec/gcal") {
    if (!isExec) throw new Error("forbidden");
  } else if ((m = /^requests\/([A-Za-z0-9_-]{8,64})$/.exec(path))) {
    if (!isExec) {
      if (auth.uid !== m[1] || !auth.secret) throw new Error("forbidden");
      const props = PropertiesService.getScriptProperties();
      const saved = props.getProperty("sec_" + m[1]);
      if (saved && saved !== hash_(auth.secret)) throw new Error("forbidden");
      if (!saved) props.setProperty("sec_" + m[1], hash_(auth.secret));
    }
  } else throw new Error("forbidden");

  let mails = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const docs = readAll_(), cur = docs[path];
    const before = JSON.parse(JSON.stringify(cur || {}));
    let data = req.data;
    if (!isExec && path.indexOf("requests/") === 0) { data = checkStaffPatch_(cur, data); }
    if (path.indexOf("requests/") === 0) takePasswords_(path, cur, data, !isExec, docs);
    const next = (mode === "set" && isExec) ? data : deepMerge_(cur || {}, data);
    writeDoc_(path, next);
    bump_();
    if (isExec && path.indexOf("requests/") === 0) mails = mailsFor_(path, before, next, data);
  } finally { lock.releaseLock(); }
  mails.forEach(sendMail_);
  return snapshot_();
}

// ---------- 메일 알림 (메일 주소는 숨긴 auth 탭에만 있음) ----------
const WD_ = ["일", "월", "화", "수", "목", "금", "토"];
function when_(b) {
  const p = String(b.date).split("-"), d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  const sm = String(b.start).split(":"), s = Number(sm[0]) * 60 + Number(sm[1]), e = s + (Number(b.duration) || 15);
  const hm = function (m) { return ("0" + Math.floor(m / 60)).slice(-2) + ":" + ("0" + (m % 60)).slice(-2); };
  return (d.getMonth() + 1) + "월 " + d.getDate() + "일 " + WD_[d.getDay()] + "요일 " + hm(s) + "–" + hm(e);
}
function mailOf_(path, bid) {
  const sh = authSheet_(), n = sh.getLastRow();
  if (n < 2) return "";
  const rows = sh.getRange(2, 1, n - 1, 6).getValues();
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i][1] === path && rows[i][2] === bid) return String(rows[i][5] || "");
  return "";
}
// 관리자가 '승인 대기 → 확정'으로 바꾼 예약에만 확정 메일을 보냄
function mailsFor_(path, before, next, data) {
  const out = [], bs = (data && data.bookings) || {};
  Object.keys(bs).forEach(function (bid) {
    const a = (before.bookings || {})[bid], b = (next.bookings || {})[bid];
    if (!a || !b || a.status === b.status) return;
    if (!(a.status === "pending" && b.status === "approved")) return; // 메일은 내가 확정할 때만
    const to = mailOf_(path, bid);
    if (to) out.push(confirmMail_(b, to));
  });
  return out;
}
function confirmMail_(b, to) {
  const title = "[" + (b.kind || "미팅") + "] " + (b.title || "");
  return { to: to, subject: "확정되었습니다 · " + when_(b),
    body: title + "\n" + when_(b) + "로 확정되었습니다." + (b.timeChanged ? "\n(요청하신 " + (b.reqStart || "") + "에서 시간이 바뀌었습니다.)" : "") + "\n시간에 맞춰 와 주세요." };
}
function sendMail_(m) {
  try {
    if (MailApp.getRemainingDailyQuota() < 1) return;
    const url = ScriptApp.getService().getUrl();
    MailApp.sendEmail({ to: m.to, subject: "[똑!똑! redcap 3번방] " + m.subject, name: "똑!똑! redcap 3번방",
      body: m.body + "\n\n" + (url ? "내 예약 보기: " + url + "\n" : "") + "이 메일은 신청할 때 알림 메일을 적어 주셔서 보내 드렸습니다." });
  } catch (e) { console.error("mail failed", e); }
}

// ---------- 구글 캘린더 (관리 화면 전용) ----------
function rbCalendar(req) {
  req = req || {};
  if (!req.key || req.key !== execKey_()) throw new Error("forbidden");
  const cal = CalendarApp.getDefaultCalendar(), tz = Session.getScriptTimeZone();
  const iso = function (d) { return Utilities.formatDate(d, tz, "yyyy-MM-dd'T'HH:mm:ssXXX"); };
  const args = req.args || {};
  if (req.tool === "list_events") {
    const s = Utilities.parseDate(String(args.startTime), tz, "yyyy-MM-dd'T'HH:mm:ss");
    const e = Utilities.parseDate(String(args.endTime), tz, "yyyy-MM-dd'T'HH:mm:ss");
    const events = cal.getEvents(s, e).map(function (ev) {
      const all = ev.isAllDayEvent();
      let my = "accepted";
      try { if (ev.getMyStatus() === CalendarApp.GuestStatus.NO) my = "declined"; } catch (_) {}
      return {
        id: ev.getId(), status: "confirmed", summary: ev.getTitle(),
        start: all ? { date: Utilities.formatDate(ev.getAllDayStartDate(), tz, "yyyy-MM-dd") } : { dateTime: iso(ev.getStartTime()) },
        end: all ? { date: Utilities.formatDate(ev.getAllDayEndDate(), tz, "yyyy-MM-dd") } : { dateTime: iso(ev.getEndTime()) },
        attendees: [{ self: true, responseStatus: my }],
      };
    });
    return { payload: { events: events } };
  }
  if (req.tool === "create_event") {
    const s = Utilities.parseDate(String(args.startTime), tz, "yyyy-MM-dd'T'HH:mm:ss");
    const e = Utilities.parseDate(String(args.endTime), tz, "yyyy-MM-dd'T'HH:mm:ss");
    // 내 캘린더에만 등록 (참석자 초대 없음)
    const ev = cal.createEvent(String(args.summary || "미팅"), s, e, { description: String(args.description || "") });
    return { payload: { id: ev.getId() } };
  }
  if (req.tool === "delete_event") {
    const ev = cal.getEventById(String(args.eventId || ""));
    if (!ev) throw new Error("tool_error: not found");
    ev.deleteEvent();
    return { payload: {} };
  }
  throw new Error("unknown tool");
}
