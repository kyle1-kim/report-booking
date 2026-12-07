/**
 * 똑!똑! redcap 3번방: Google Apps Script 서버
 *
 * - 웹앱 실행 권한: "나(소유자)"로 실행, 액세스: "모든 사용자"
 * - 직원은 로그인 없이 사용합니다. 각 브라우저가 무작위 ID와 비밀값을 만들어 자기 예약만 고칠 수 있습니다.
 * - 관리 화면은 소유자 본인(구글 로그인 상태) 또는 관리 링크(?key=...)로만 열립니다.
 * - 데이터는 소유자 드라이브의 스프레드시트 한 개에 저장합니다.
 * - 구글 캘린더는 소유자 권한으로 서버에서 직접 읽고 씁니다. 일정 제목은 관리 화면에만 내려갑니다.
 */

const SHEET_NAME = "docs";
const MAX_DOC_CHARS = 45000;
const AUTH_SHEET = "auth"; // 예약 번호별 비밀번호 해시 (공유 데이터와 분리, 브라우저로 내려가지 않음)
const CREATE_KEYS = ["pw", "date", "start", "duration", "asap", "kind", "title", "repName", "extra", "urgent", "urgentReason", "status", "createdAt"];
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
  const json = JSON.stringify(cfg).replace(/</g, "\\u003c");
  const html = HtmlService.createHtmlOutputFromFile("Index").getContent().replace("/*__RB_CFG__*/null", json);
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

// ---------- 예약 번호 + 비밀번호 ----------
function authSheet_() {
  const ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  let sh = ss.getSheetByName(AUTH_SHEET);
  if (!sh) { sh = ss.insertSheet(AUTH_SHEET); sh.getRange(1, 1, 1, 5).setValues([["no", "path", "bid", "salt", "hash"]]); sh.hideSheet(); }
  return sh;
}
function validPw_(pw) { return typeof pw === "string" && pw.length >= 4 && pw.length <= 20; }
// 새 예약에서 비밀번호를 떼어 내 해시만 따로 저장하고, 공유 데이터에는 예약 번호(no)만 남김 (잠금 안에서 호출)
function takePasswords_(path, cur, data, required) {
  const bs = (data && data.bookings) || {}, curB = (cur && cur.bookings) || {};
  Object.keys(bs).forEach(function (bid) {
    const b = bs[bid];
    if (!b || typeof b !== "object" || curB[bid]) { if (b && "pw" in b) delete b.pw; return; }
    if (!("pw" in b)) { if (required) throw new Error("pw_required"); return; }
    if (!validPw_(b.pw)) throw new Error("pw_required");
    const props = PropertiesService.getScriptProperties();
    const no = Number(props.getProperty("SEQ") || "0") + 1;
    props.setProperty("SEQ", String(no));
    const salt = Utilities.getUuid();
    authSheet_().appendRow([no, path, bid, salt, hash_(salt + b.pw)]);
    delete b.pw;
    b.no = no;
  });
}
function findAuth_(no) {
  const sh = authSheet_(), n = sh.getLastRow();
  if (n < 2) return null;
  const rows = sh.getRange(2, 1, n - 1, 5).getValues();
  for (let i = 0; i < rows.length; i++) if (Number(rows[i][0]) === no) return { path: rows[i][1], bid: rows[i][2], salt: rows[i][3], hash: rows[i][4] };
  return null;
}
// 번호·비밀번호 확인 (10분에 5번 틀리면 그 번호는 잠김)
function checkPw_(no, pw) {
  no = Number(no);
  if (!(no > 0) || typeof pw !== "string") throw new Error("bad_login");
  const cache = CacheService.getScriptCache(), fk = "fail_" + no;
  const fails = Number(cache.get(fk) || "0");
  if (fails >= 5) throw new Error("locked");
  const a = findAuth_(no);
  if (!a || hash_(a.salt + pw) !== a.hash) { cache.put(fk, String(fails + 1), 600); throw new Error("bad_login"); }
  cache.remove(fk);
  return a;
}
function bookingOut_(a, docs) {
  const d = docs[a.path], b = d && d.bookings && d.bookings[a.bid];
  if (!b) throw new Error("bad_login");
  return { uid: a.path.split("/")[1], id: a.bid, booking: b };
}
function rbLookup(req) {
  req = req || {};
  const a = checkPw_(req.no, req.pw);
  return bookingOut_(a, readAll_());
}
function rbCancel(req) {
  req = req || {};
  const a = checkPw_(req.no, req.pw);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const docs = readAll_(), cur = bookingOut_(a, docs).booking;
    if (["pending", "approved", "called"].indexOf(cur.status) < 0) throw new Error("not_cancellable");
    const patch = { bookings: {} }; patch.bookings[a.bid] = { status: "cancelled", updatedAt: Date.now() };
    writeDoc_(a.path, deepMerge_(docs[a.path], patch));
    bump_();
  } finally { lock.releaseLock(); }
  const snap = snapshot_();
  return { snap: snap, result: bookingOut_(a, snap.docs) };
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

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const docs = readAll_(), cur = docs[path];
    let data = req.data;
    if (!isExec && path.indexOf("requests/") === 0) { data = checkStaffPatch_(cur, data); }
    if (path.indexOf("requests/") === 0) takePasswords_(path, cur, data, !isExec);
    const next = (mode === "set" && isExec) ? data : deepMerge_(cur || {}, data);
    writeDoc_(path, next);
    bump_();
  } finally { lock.releaseLock(); }
  return snapshot_();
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
    const ev = cal.createEvent(String(args.summary || "소통"), s, e, { description: String(args.description || "") });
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
