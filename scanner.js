const MODEL_URL = CONFIG.modelUrl;
const APPS_SCRIPT_URL = CONFIG.appsScriptUrl;
const CONFIDENCE_THRESHOLD = 0.90; // Require at least 90% confidence before opening the bin.
const $ = (selector) => document.querySelector(selector);

let stream = null;
let model = null;
let scannerActive = false;
let cameraFrameId = 0;
let predictionFrameId = 0;
let qrDetector = null;
let qrCanvas = null;
let qrCanvasContext = null;
let studentId = '';
let serialPort = null;
let serialReader = null;
let serialWriter = null;
let serialBuffer = '';
let pendingWaste = null;
let requestBusy = false;
let stableLabel = '';
let stableFrames = 0;
let awaitingClear = false;
let clearFrames = 0;
let awaitingClose = false;
let readyPopupTimer = 0;

const setMessage = (message) => { $('#message').textContent = message; };
const setBoardStatus = (connected) => {
  const status = $('#board-status');
  status.classList.toggle('connected', connected);
  status.innerHTML = connected ? '<i></i> micro:bit เชื่อมต่อแล้ว' : '<i></i> micro:bit ยังไม่เชื่อมต่อ';
};
const getWastePoints = (label) => label === 'ขวดน้ำ' ? 2 : label === 'กระป๋อง' ? 1 : 0;

function showReadyPopup(title, message) {
  window.clearTimeout(readyPopupTimer);
  $('#result-title').textContent = title;
  $('#result-copy').textContent = message;
  $('#result-modal').hidden = false;
  readyPopupTimer = window.setTimeout(() => { $('#result-modal').hidden = true; }, 2500);
}

function extractStudentId(rawValue) {
  const text = String(rawValue || '').trim();
  if (/^\d{8}$/.test(text)) return text;
  const match = text.match(/\b\d{8}\b/);
  return match ? match[0] : '';
}

function setStudent(id) {
  studentId = id;
  $('#next-student').hidden = false;
  $('#student-chip').innerHTML = `<span class="avatar">${id.slice(-1)}</span><div><strong>รหัสนักเรียน ${id}</strong><small>ตรวจสอบกับชีตเมื่อบันทึกรายการ</small></div>`;
  setMessage('อ่าน QR แล้ว กำลังโหลดโมเดล AI');
  runPredictions();
}

function loadModel() {
  if (model) return Promise.resolve(model);
  if (!window.tmImage) return Promise.reject(new Error('โหลดไลบรารี AI ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่'));
  return tmImage.load(`${MODEL_URL}model.json`, `${MODEL_URL}metadata.json`).then((loaded) => {
    const labels = loaded.getClassLabels();
    const missing = ['ขวดน้ำ', 'กระป๋อง'].filter((label) => !labels.includes(label));
    if (missing.length) throw new Error(`ชื่อคลาสโมเดลไม่ตรง: ${labels.join(', ')}`);
    model = loaded;
    return model;
  });
}

async function classifyFrame() {
  if (!scannerActive || !model || !camera.videoWidth || requestBusy) return;
  const predictions = await model.predict($('#camera'), true);
  const result = predictions.reduce((best, current) => current.probability > best.probability ? current : best, predictions[0]);
  const bottle = predictions.find((item) => item.className === 'ขวดน้ำ')?.probability || 0;
  const can = predictions.find((item) => item.className === 'กระป๋อง')?.probability || 0;
  $('#bottle-meter').style.width = `${Math.round(bottle * 100)}%`;
  $('#can-meter').style.width = `${Math.round(can * 100)}%`;
  $('#bottle-score').textContent = `${Math.round(bottle * 100)}%`;
  $('#can-score').textContent = `${Math.round(can * 100)}%`;
  if (awaitingClear) {
    if (result.probability < 0.60) clearFrames++; else clearFrames = 0;
    if (clearFrames >= 5 && !awaitingClose) {
      awaitingClear = false;
      clearFrames = 0;
      stableLabel = '';
      stableFrames = 0;
      setMessage('พร้อมสแกนขยะชิ้นถัดไป');
    } else {
      setMessage(awaitingClose ? 'รายการรับรู้แล้ว รอ micro:bit ปิดฝาถังขยะ' : 'บันทึกรายการแล้ว นำขยะออกจากกรอบเพื่อเริ่มรายการถัดไป');
      if (!awaitingClose) showReadyPopup('พร้อมสแกนครั้งถัดไป', 'นำขยะชิ้นถัดไปมาวางหน้ากล้องได้เลย');
    }
    return;
  }
  if (result.className === stableLabel) stableFrames++; else { stableLabel = result.className; stableFrames = 1; }
  if (CONFIDENCE_THRESHOLD === null) {
    setMessage(`AI กำลังดูภาพ — ผลล่าสุด ${result.className} ${Math.round(result.probability * 100)}% (รอตั้งเกณฑ์ความมั่นใจก่อนสั่งเปิดฝา)`);
    return;
  }
  if (result.probability >= CONFIDENCE_THRESHOLD && stableFrames >= 5 && !pendingWaste) {
    await handleWasteClassification(result.className, result.probability);
  }
}

async function predictionLoop() {
  if (!scannerActive || !studentId) return;
  try { await classifyFrame(); }
  catch (error) { setMessage(`AI ทำงานไม่สำเร็จ: ${error.message}`); }
  if (scannerActive) predictionFrameId = requestAnimationFrame(predictionLoop);
}

async function runPredictions() {
  try {
    await loadModel();
    if (scannerActive && studentId) {
      setMessage('AI พร้อมแล้ว วางขยะทีละชิ้นกลางกรอบกล้อง');
      predictionLoop();
    }
  } catch (error) { setMessage(error.message); }
}

async function qrLoop() {
  if (!scannerActive || studentId || !$('#camera').videoWidth) {
    if (scannerActive && !studentId) cameraFrameId = requestAnimationFrame(qrLoop);
    return;
  }
  try {
    let rawValues = [];
    if ('BarcodeDetector' in window) {
      if (!qrDetector) qrDetector = new BarcodeDetector({ formats: ['qr_code'] });
      const codes = await qrDetector.detect($('#camera'));
      rawValues = codes.map((code) => code.rawValue);
    } else if (window.jsQR) {
      if (!qrCanvas) {
        qrCanvas = document.createElement('canvas');
        qrCanvasContext = qrCanvas.getContext('2d', { willReadFrequently: true });
      }
      const video = $('#camera');
      qrCanvas.width = video.videoWidth;
      qrCanvas.height = video.videoHeight;
      qrCanvasContext.drawImage(video, 0, 0, qrCanvas.width, qrCanvas.height);
      const image = qrCanvasContext.getImageData(0, 0, qrCanvas.width, qrCanvas.height);
      const code = window.jsQR(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' });
      if (code) rawValues = [code.data];
    } else {
      setMessage('โหลดตัวอ่าน QR ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วโหลดหน้าเว็บใหม่');
      return;
    }
    const id = rawValues.map(extractStudentId).find(Boolean);
    if (id) { setStudent(id); return; }
  } catch (error) { setMessage(`อ่าน QR ไม่สำเร็จ: ${error.message}`); }
  if (scannerActive && !studentId) cameraFrameId = requestAnimationFrame(qrLoop);
}

async function startCamera() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    $('#camera').srcObject = stream;
    await $('#camera').play();
    scannerActive = true;
    $('#camera-frame').classList.add('live');
    $('#start').disabled = true;
    $('#stop').disabled = false;
    setMessage('กล้องเปิดแล้ว กำลังค้นหา QR นักเรียน');
    cameraFrameId = requestAnimationFrame(qrLoop);
  } catch (error) {
    setMessage(error.name === 'NotAllowedError' ? 'อนุญาตให้เว็บใช้กล้องในเบราว์เซอร์ แล้วกดเริ่มสแกนอีกครั้ง' : `เปิดกล้องไม่ได้: ${error.message}`);
  }
}

function stopCamera() {
  scannerActive = false;
  cancelAnimationFrame(cameraFrameId);
  cancelAnimationFrame(predictionFrameId);
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = null;
  $('#camera').srcObject = null;
  $('#camera-frame').classList.remove('live');
  $('#start').disabled = false;
  $('#stop').disabled = true;
  studentId = '';
  pendingWaste = null;
  requestBusy = false;
  awaitingClear = false;
  awaitingClose = false;
  clearFrames = 0;
  $('#next-student').hidden = true;
  stableLabel = '';
  stableFrames = 0;
  $('#student-chip').innerHTML = '<span class="avatar">?</span><div><strong>ยังไม่มีผู้ใช้งาน</strong><small>สแกน QR นักเรียนเพื่อเริ่ม</small></div>';
  $('#bottle-meter').style.width = '0%'; $('#can-meter').style.width = '0%';
  $('#bottle-score').textContent = '—'; $('#can-score').textContent = '—';
  setMessage('สิ้นสุดการทำงานแล้ว กล้องปิดเรียบร้อย');
}

function sendAppsScript(action, data = {}) {
  return new Promise((resolve, reject) => {
    if (!APPS_SCRIPT_URL.startsWith('https://')) return reject(new Error('ยังไม่ได้ตั้งค่า Apps Script Web App URL'));
    const requestId = crypto.randomUUID();
    const frame = document.createElement('iframe');
    const form = document.createElement('form');
    const input = document.createElement('input');
    frame.name = `swp_${requestId}`; frame.hidden = true; form.hidden = true;
    form.method = 'POST'; form.action = APPS_SCRIPT_URL; form.target = frame.name;
    input.name = 'envelope'; input.value = JSON.stringify({ channel: 'SMART_WASTE_POINT_API', action, data, requestId, origin: location.origin }); form.appendChild(input);
    const timer = window.setTimeout(() => finish(new Error('Apps Script ไม่ตอบกลับภายในเวลาที่กำหนด')), 25000);
    const receive = (event) => {
      if (!/^https:\/\/(script\.google\.com|[a-z0-9-]+\.googleusercontent\.com)$/.test(event.origin)) return;
      if (event.source !== frame.contentWindow || event.data?.channel !== 'SMART_WASTE_POINT_API' || event.data.requestId !== requestId) return;
      finish(null, event.data.result);
    };
    function finish(error, result) {
      window.clearTimeout(timer); window.removeEventListener('message', receive); frame.remove(); form.remove();
      if (error) reject(error); else if (!result?.success) reject(new Error(result?.message || 'บันทึกข้อมูลไม่สำเร็จ')); else resolve(result);
    }
    window.addEventListener('message', receive); document.body.append(frame, form);
    try { form.submit(); } catch (error) { finish(error); }
  });
}

async function handleWasteClassification(wasteType, confidence) {
  if (!studentId || pendingWaste) return;
  pendingWaste = { wasteType, confidence, requestId: crypto.randomUUID() };
  requestBusy = true;
  $('#result-title').textContent = `พบ${wasteType}`;
  $('#result-copy').textContent = 'กำลังเปิดฝาถังขยะ รอปุ่ม A บน micro:bit เพื่อยืนยันการตรวจพบ';
  $('#result-modal').hidden = false;
  if (!serialWriter) {
    setMessage('ผล AI พร้อมแล้ว แต่ยังไม่ได้เชื่อมต่อ micro:bit');
    requestBusy = false;
    return;
  }
  try {
    await serialWriter.write(new TextEncoder().encode(`OPEN:${wasteType === 'ขวดน้ำ' ? 'BOTTLE' : 'CAN'}\n`));
    setMessage(`ส่งคำสั่งเปิดฝาสำหรับ ${wasteType} แล้ว รอปุ่ม A`);
  } catch (error) {
    pendingWaste = null; requestBusy = false;
    setMessage(`ส่งคำสั่งไปยังบอร์ดไม่สำเร็จ: ${error.message}`);
  }
}

async function connectBoard() {
  if (!('serial' in navigator)) { setMessage('เบราว์เซอร์นี้ไม่รองรับการเชื่อมต่อ micro:bit ผ่าน USB Serial'); return; }
  try {
    serialPort = await navigator.serial.requestPort();
    await serialPort.open({ baudRate: 115200 });
    serialWriter = serialPort.writable.getWriter();
    setBoardStatus(true);
    setMessage('micro:bit เชื่อมต่อแล้ว');
    readBoardMessages();
    if (pendingWaste) await sendOpenCommand_();
  } catch (error) { setMessage(`เชื่อมต่อ micro:bit ไม่สำเร็จ: ${error.message}`); }
}

async function sendOpenCommand_() {
  if (!serialWriter || !pendingWaste) return;
  await serialWriter.write(new TextEncoder().encode(`OPEN:${pendingWaste.wasteType === 'ขวดน้ำ' ? 'BOTTLE' : 'CAN'}\n`));
  setMessage(`ส่งคำสั่งเปิดฝาสำหรับ ${pendingWaste.wasteType} แล้ว รอปุ่ม A`);
}

async function readBoardMessages() {
  if (!serialPort?.readable) return;
  const decoder = new TextDecoder();
  try {
    serialReader = serialPort.readable.getReader();
    while (scannerActive || serialPort) {
      const { value, done } = await serialReader.read();
      if (done) break;
      serialBuffer += decoder.decode(value, { stream: true });
      const lines = serialBuffer.split(/\r?\n/); serialBuffer = lines.pop() || '';
      for (const line of lines) {
        if (line.trim() === 'DETECTED') {
          awaitingClose = true;
          await confirmWasteDetected();
        } else if (line.trim() === 'CLOSED') {
          awaitingClose = false;
          if (awaitingClear) {
            setMessage('ฝาปิดแล้ว นำขยะออกจากกรอบเพื่อเริ่มรายการถัดไป');
            $('#result-title').textContent = 'ฝาถังปิดแล้ว';
            $('#result-copy').textContent = 'นำขยะออกจากกรอบกล้อง แล้วระบบจะแจ้งเมื่อพร้อมสแกนครั้งถัดไป';
            $('#result-modal').hidden = false;
          }
        } else if (line.trim() === 'BUSY') {
          awaitingClose = true;
          pendingWaste = null;
          requestBusy = false;
          awaitingClear = true;
          clearFrames = 0;
          setMessage('ถังยังทำงานรอบก่อนอยู่ รอให้ฝาปิดก่อน');
        } else if (line.trim() === 'TIMEOUT') {
          awaitingClose = false;
          pendingWaste = null;
          requestBusy = false;
          awaitingClear = true;
          clearFrames = 0;
          $('#result-title').textContent = 'หมดเวลารอตรวจพบขยะ';
          $('#result-copy').textContent = 'ยังไม่มีการบันทึกแต้ม นำขยะออกจากกรอบแล้วเตรียมสแกนรายการถัดไป';
          $('#result-modal').hidden = false;
          setMessage('หมดเวลารอตรวจพบขยะ ยังไม่ได้เพิ่มแต้ม');
        }
      }
    }
  } catch (error) { if (serialPort) setMessage(`อ่านข้อมูลจากบอร์ดไม่ได้: ${error.message}`); }
  finally { try { serialReader?.releaseLock(); } catch (_) {} serialReader = null; }
}

async function confirmWasteDetected() {
  if (!pendingWaste || !studentId) return;
  const record = pendingWaste;
  try {
    const saved = await sendAppsScript('recordWaste', { studentId, wasteType: record.wasteType, requestId: record.requestId });
    $('#result-title').textContent = 'สำเร็จ!';
    $('#result-copy').textContent = `ตรวจพบขยะแล้ว เพิ่ม ${saved.pointsEarned} แต้ม`;
    setMessage(`บันทึกสำเร็จ เพิ่ม ${saved.pointsEarned} แต้ม กล้องยังเปิดเพื่อสแกนรายการถัดไป`);
  } catch (error) {
    $('#result-title').textContent = 'ยังบันทึกไม่สำเร็จ';
    $('#result-copy').textContent = error.message;
    setMessage(error.message);
  } finally {
    awaitingClear = true;
    clearFrames = 0;
    pendingWaste = null; requestBusy = false; stableLabel = ''; stableFrames = 0;
  }
}

$('#start').addEventListener('click', startCamera);
$('#stop').addEventListener('click', stopCamera);
$('#connect-board').addEventListener('click', connectBoard);
$('#next-student').addEventListener('click', () => {
  if (pendingWaste || requestBusy) return;
  studentId = '';
  $('#next-student').hidden = true;
  $('#student-chip').innerHTML = '<span class="avatar">?</span><div><strong>รอสแกน QR นักเรียนคนถัดไป</strong><small>กล้องยังเปิดอยู่</small></div>';
  stableLabel = '';
  stableFrames = 0;
  setMessage('นำ QR นักเรียนคนถัดไปมาไว้ในกรอบกล้อง');
  cameraFrameId = requestAnimationFrame(qrLoop);
});
$('#close-modal').addEventListener('click', () => { $('#result-modal').hidden = true; });
$('#manual-qr').addEventListener('submit', (event) => {
  event.preventDefault();
  const id = extractStudentId(new FormData(event.currentTarget).get('studentId'));
  if (!id) { setMessage('กรอกรหัสนักเรียน 8 หลักให้ถูกต้อง'); return; }
  setStudent(id);
});
$('#portal-link').href = CONFIG.portalUrl;
if (!CONFIG.portalUrl.startsWith('https://')) $('#portal-link').addEventListener('click', (event) => { event.preventDefault(); setMessage('ยังไม่ได้ตั้งค่า Apps Script Portal URL'); });

