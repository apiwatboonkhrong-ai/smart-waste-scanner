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
let studentLookupBusy = false;
let serialPort = null;
let serialReader = null;
let serialWriter = null;
let serialBuffer = '';
let pendingWaste = null;
let requestBusy = false;
let stableLabel = '';
let stableFrames = 0;
let unknownShown = false;
let invalidQrShown = false;
let qrStartedAt = 0;
let qrNoReadShown = false;
let awaitingClear = false;
let clearFrames = 0;
let awaitingClose = false;
let readyPopupTimer = 0;
let signatureCanvas = null;
let signatureContext = null;
let referenceSignature = null;
let waitingForNewWaste = false;
let sceneChangeFrames = 0;

const setMessage = (message) => { $('#message').textContent = message; };
const setBoardStatus = (connected) => {
  const status = $('#board-status');
  status.classList.toggle('connected', connected);
  status.innerHTML = connected ? '<i></i> micro:bit เชื่อมต่อแล้ว' : '<i></i> micro:bit ยังไม่เชื่อมต่อ';
};
const getWastePoints = (label) => label === 'ขวดน้ำ' ? 2 : label === 'กระป๋อง' ? 1 : 0;

function showReadyPopup(title, message) {
  window.clearTimeout(readyPopupTimer);
  $('#result-eyebrow').textContent = 'พร้อมสำหรับรายการใหม่';
  $('#result-icon').textContent = '✓';
  $('#result-icon').classList.remove('loading');
  $('#close-modal').hidden = true;
  $('#result-title').textContent = title;
  $('#result-copy').textContent = message;
  $('#result-modal').hidden = false;
  readyPopupTimer = window.setTimeout(() => { $('#result-modal').hidden = true; }, 3000);
}

function showStatusPopup(eyebrow, title, message, loading = false) {
  window.clearTimeout(readyPopupTimer);
  $('#result-eyebrow').textContent = eyebrow;
  $('#result-icon').textContent = loading ? '' : '✓';
  $('#result-icon').classList.toggle('loading', loading);
  $('#close-modal').hidden = loading || Boolean(pendingWaste);
  $('#result-title').textContent = title;
  $('#result-copy').textContent = message;
  $('#session-count').hidden = !pendingWaste;
  $('#session-count').textContent = pendingWaste ? `ตรวจพบ ${pendingWaste.quantity || 0} ชิ้น` : '';
  $('#result-modal').hidden = false;
}

function showUnknownPopup(title, message) {
  window.clearTimeout(readyPopupTimer);
  $('#result-eyebrow').textContent = 'ไม่สามารถยืนยันผลได้';
  $('#result-icon').textContent = '?';
  $('#result-icon').classList.remove('loading');
  $('#close-modal').hidden = false;
  $('#result-title').textContent = title;
  $('#result-copy').textContent = message;
  $('#session-count').hidden = true;
  $('#result-modal').hidden = false;
}

function extractStudentId(rawValue) {
  const text = String(rawValue || '').trim();
  if (/^\d{8}$/.test(text)) return text;
  const match = text.match(/\b\d{8}\b/);
  return match ? match[0] : '';
}

function captureSceneSignature() {
  const video = $('#camera');
  if (!video.videoWidth) return null;
  if (!signatureCanvas) {
    signatureCanvas = document.createElement('canvas');
    signatureCanvas.width = 16;
    signatureCanvas.height = 12;
    signatureContext = signatureCanvas.getContext('2d', { willReadFrequently: true });
  }
  signatureContext.drawImage(video, 0, 0, 16, 12);
  const pixels = signatureContext.getImageData(0, 0, 16, 12).data;
  const signature = new Uint8Array(16 * 12);
  for (let i = 0; i < signature.length; i++) {
    const offset = i * 4;
    signature[i] = Math.round(pixels[offset] * 0.299 + pixels[offset + 1] * 0.587 + pixels[offset + 2] * 0.114);
  }
  return signature;
}

function sceneDifference(first, second) {
  if (!first || !second) return 255;
  let sum = 0;
  for (let i = 0; i < first.length; i++) sum += Math.abs(first[i] - second[i]);
  return sum / first.length;
}

function waitForNewWaste() {
  referenceSignature = captureSceneSignature();
  waitingForNewWaste = Boolean(referenceSignature);
  sceneChangeFrames = 0;
}

async function setStudent(id) {
  if (studentId || studentLookupBusy) return;
  studentLookupBusy = true;
  setMessage('อ่านรหัสแล้ว กำลังตรวจสอบกับรายชื่อนักเรียน');
  showStatusPopup('กำลังตรวจสอบ QR', 'กำลังค้นหารหัสนักเรียน', 'รอสักครู่ ระบบกำลังตรวจสอบข้อมูลในชีต', true);
  try {
    const response = await sendAppsScript('scannerStudentLookup', { studentId: id });
    const student = response.student;
    studentId = student.id;
    $('#next-student').hidden = false;
    $('#student-chip').innerHTML = `<span class="avatar">${student.id.slice(-1)}</span><div><strong>${escHtml(student.name)}</strong><small>${escHtml(student.id)} · ${escHtml(student.className)}</small></div>`;
    setMessage('ตรวจสอบนักเรียนสำเร็จ กำลังเตรียมกล้อง AI');
    showStatusPopup('ตรวจสอบสำเร็จ', 'ยืนยันนักเรียนแล้ว', `${student.name} · ${student.id}`, false);
    window.setTimeout(() => {
      $('#result-modal').hidden = true;
      if (scannerActive) runPredictions();
    }, 1000);
  } catch (error) {
    $('#student-chip').innerHTML = '<span class="avatar">?</span><div><strong>ยังไม่มีผู้ใช้งาน</strong><small>สแกน QR นักเรียนเพื่อเริ่ม</small></div>';
    setMessage(error.message || 'ไม่พบรหัสนักเรียนในชีต');
    showUnknownPopup('ไม่พบรหัสนักเรียน', error.message || 'ตรวจรหัสใน QR แล้วลองใหม่');
  } finally {
    studentLookupBusy = false;
  }
}

function escHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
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
  if (!scannerActive || !model || !$('#camera').videoWidth || requestBusy) return;
  if (!serialWriter) {
    setMessage('เชื่อมต่อ micro:bit ก่อนเริ่มสแกนขยะ');
    return;
  }
  const predictions = await model.predict($('#camera'), true);
  const result = predictions.reduce((best, current) => current.probability > best.probability ? current : best, predictions[0]);
  const bottle = predictions.find((item) => item.className === 'ขวดน้ำ')?.probability || 0;
  const can = predictions.find((item) => item.className === 'กระป๋อง')?.probability || 0;
  $('#bottle-meter').style.width = `${Math.round(bottle * 100)}%`;
  $('#can-meter').style.width = `${Math.round(can * 100)}%`;
  $('#bottle-score').textContent = `${Math.round(bottle * 100)}%`;
  $('#can-score').textContent = `${Math.round(can * 100)}%`;
  if (waitingForNewWaste) {
    const difference = sceneDifference(referenceSignature, captureSceneSignature());
    if (difference > 16) sceneChangeFrames++; else sceneChangeFrames = 0;
    if (sceneChangeFrames < 3) {
      setMessage('พร้อมสแกนขยะชิ้นถัดไป วางขยะกลางกรอบกล้อง');
      return;
    }
    waitingForNewWaste = false;
    sceneChangeFrames = 0;
    stableLabel = '';
    stableFrames = 0;
    unknownShown = false;
  }
  if (result.className === stableLabel) stableFrames++; else { stableLabel = result.className; stableFrames = 1; }
  const recognized = Math.max(bottle, can);
  if (CONFIDENCE_THRESHOLD === null) {
    setMessage(`AI กำลังดูภาพ — ผลล่าสุด ${result.className} ${Math.round(result.probability * 100)}% (รอตั้งเกณฑ์ความมั่นใจก่อนสั่งเปิดฝา)`);
    return;
  }
  if (recognized < CONFIDENCE_THRESHOLD && stableFrames >= 5) {
    setMessage(`ไม่รู้จัก/อื่น ๆ (${Math.round(recognized * 100)}%) — ใช้เฉพาะขวดน้ำหรือกระป๋อง และวางให้อยู่กลางกรอบ`);
    if (!unknownShown) {
      unknownShown = true;
      showUnknownPopup('ไม่รู้จัก / อื่น ๆ', 'AI ยังไม่มั่นใจว่าเป็นขวดน้ำหรือกระป๋อง กรุณาจัดวัตถุให้อยู่กลางกรอบแล้วลองใหม่ ระบบยังไม่เปิดฝาและไม่เพิ่มแต้ม');
    }
    return;
  }
  if (recognized >= CONFIDENCE_THRESHOLD) unknownShown = false;
  if (recognized >= CONFIDENCE_THRESHOLD && stableFrames >= 5 && !pendingWaste) {
    const wasteType = bottle >= can ? 'ขวดน้ำ' : 'กระป๋อง';
    await handleWasteClassification(wasteType, recognized);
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
      waitForNewWaste();
      setMessage('AI พร้อมแล้ว นำบัตรออกจากภาพแล้ววางขยะกลางกรอบ');
      predictionLoop();
    }
  } catch (error) { setMessage(error.message); }
}

async function qrLoop() {
  if (!scannerActive || studentId || studentLookupBusy || !$('#camera').videoWidth) {
    if (scannerActive && !studentId && !studentLookupBusy) cameraFrameId = requestAnimationFrame(qrLoop);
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
    if (id) {
      invalidQrShown = false;
      qrNoReadShown = false;
      await setStudent(id);
      if (studentId) return;
      if (scannerActive) cameraFrameId = requestAnimationFrame(qrLoop);
      return;
    }
    if (rawValues.length && !invalidQrShown) {
      invalidQrShown = true;
      setMessage('ไม่รู้จัก QR นี้ — QR นักเรียนต้องมีรหัส 8 หลัก');
      showUnknownPopup('ไม่รู้จัก QR', 'กรุณาใช้ QR ที่มีรหัสนักเรียน 8 หลัก หรือลองกรอกรหัสในช่องด้านล่าง');
    } else if (!rawValues.length) {
      invalidQrShown = false;
      if (!qrNoReadShown && qrStartedAt && Date.now() - qrStartedAt > 10000) {
        qrNoReadShown = true;
        setMessage('ยังอ่าน QR ไม่ได้ — ขยับ QR ให้อยู่ในกรอบและเพิ่มแสง หรือกรอกรหัสนักเรียนด้านล่าง');
        showUnknownPopup('ยังอ่าน QR ไม่ได้', 'ขยับ QR ให้อยู่ในกรอบกล้องและเพิ่มแสง หากยังไม่ได้ให้กรอกรหัสนักเรียน 8 หลักด้านล่าง');
      }
    }
  } catch (error) { setMessage(`อ่าน QR ไม่สำเร็จ: ${error.message}`); }
  if (scannerActive && !studentId) cameraFrameId = requestAnimationFrame(qrLoop);
}

async function startCamera() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    $('#camera').srcObject = stream;
    await $('#camera').play();
    scannerActive = true;
    qrStartedAt = Date.now();
    qrNoReadShown = false;
    $('#camera-frame').classList.add('live');
    $('#start').disabled = true;
    $('#stop').disabled = false;
    setMessage('กล้องเปิดแล้ว กำลังค้นหา QR นักเรียน');
    if (studentId) runPredictions(); else cameraFrameId = requestAnimationFrame(qrLoop);
  } catch (error) {
    setMessage(error.name === 'NotAllowedError' ? 'อนุญาตให้เว็บใช้กล้องในเบราว์เซอร์ แล้วกดเริ่มสแกนอีกครั้ง' : `เปิดกล้องไม่ได้: ${error.message}`);
  }
}

function stopCamera() {
  if (pendingWaste || requestBusy || studentLookupBusy) {
    setMessage('กำลังรอให้รอบทิ้งขยะจบก่อน ปิดกล้องได้หลังถังปิดและบันทึกผลแล้ว');
    return;
  }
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
  waitingForNewWaste = false;
  referenceSignature = null;
  sceneChangeFrames = 0;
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
      if (event.data?.channel !== 'SMART_WASTE_POINT_API' || event.data.requestId !== requestId) return;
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
  pendingWaste = { wasteType, confidence, requestId: crypto.randomUUID(), quantity: 0 };
  requestBusy = true;
  awaitingClose = true;
  showStatusPopup('AI จำแนกสำเร็จ', `พบ${wasteType}`, 'กำลังเปิดฝาถัง รอเซ็นเซอร์นับจำนวนขยะ', true);
  if (!serialWriter) {
    setMessage('ผล AI พร้อมแล้ว แต่ยังไม่ได้เชื่อมต่อ micro:bit');
    requestBusy = false;
    awaitingClose = false;
    pendingWaste = null;
    $('#result-modal').hidden = true;
    return;
  }
  try {
    await serialWriter.write(new TextEncoder().encode(`OPEN:${wasteType === 'ขวดน้ำ' ? 'BOTTLE' : 'CAN'}\n`));
    setMessage(`ส่งคำสั่งเปิดฝาสำหรับ ${wasteType} แล้ว รอเซ็นเซอร์นับขยะ`);
  } catch (error) {
    pendingWaste = null; requestBusy = false; awaitingClose = false;
    setMessage(`ส่งคำสั่งไปยังบอร์ดไม่สำเร็จ: ${error.message}`);
  }
}

async function connectBoard() {
  if (!('serial' in navigator)) { setMessage('เบราว์เซอร์นี้ไม่รองรับการเชื่อมต่อ micro:bit ผ่าน USB Serial'); return; }
  if (serialWriter) { setMessage('micro:bit เชื่อมต่ออยู่แล้ว'); return; }
  try {
    serialPort = await navigator.serial.requestPort();
    await serialPort.open({ baudRate: 115200 });
    serialWriter = serialPort.writable.getWriter();
    serialPort.addEventListener('disconnect', handleBoardDisconnect_);
    setBoardStatus(true);
    setMessage('micro:bit เชื่อมต่อแล้ว');
    readBoardMessages();
    if (pendingWaste) await sendOpenCommand_();
  } catch (error) {
    try { if (serialPort?.readable || serialPort?.writable) await serialPort.close(); } catch (_) {}
    serialPort = null; serialWriter = null; setBoardStatus(false);
    setMessage(`เชื่อมต่อ micro:bit ไม่สำเร็จ: ${error.message}`);
  }
}

function handleBoardDisconnect_() {
  serialPort = null; serialWriter = null; serialReader = null; setBoardStatus(false);
  if (pendingWaste) {
    pendingWaste = null; requestBusy = false; awaitingClose = false;
    showUnknownPopup('micro:bit หลุดการเชื่อมต่อ', 'รอบนี้ยังยืนยันจำนวนขยะไม่ได้ จึงไม่เพิ่มแต้ม กรุณาเชื่อมต่อบอร์ดใหม่ก่อนเริ่มรอบถัดไป');
  }
  setMessage('micro:bit หลุดการเชื่อมต่อ ตรวจสาย USB แล้วเชื่อมต่อใหม่');
}

async function sendOpenCommand_() {
  if (!serialWriter || !pendingWaste) return;
  await serialWriter.write(new TextEncoder().encode(`OPEN:${pendingWaste.wasteType === 'ขวดน้ำ' ? 'BOTTLE' : 'CAN'}\n`));
  setMessage(`ส่งคำสั่งเปิดฝาสำหรับ ${pendingWaste.wasteType} แล้ว รอเซ็นเซอร์นับขยะ`);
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
        const message = line.trim();
        if (message === 'READY') {
          setMessage('micro:bit พร้อมทำงาน');
        } else if (message.startsWith('OPENED:') && pendingWaste) {
          setMessage(`เปิดฝาถัง ${pendingWaste.wasteType} แล้ว รอขยะผ่านเซ็นเซอร์`);
        } else if (message.startsWith('COUNT:') && pendingWaste) {
          const count = Number(message.slice(6));
          if (Number.isInteger(count) && count >= 0) {
            pendingWaste.quantity = count;
            $('#session-count').hidden = false;
            $('#session-count').textContent = `ตรวจพบ ${count} ชิ้น`;
            setMessage(`เซ็นเซอร์นับได้ ${count} ชิ้น กำลังรอขยะชิ้นถัดไป`);
          }
        } else if (message.startsWith('CLOSED')) {
          const countText = message.split(':')[1];
          const count = countText === undefined ? (pendingWaste?.quantity || 0) : Number(countText);
          awaitingClose = false;
          await confirmWasteDetected(count);
        } else if (message === 'BUSY') {
          awaitingClose = true;
          pendingWaste = null;
          requestBusy = false;
          awaitingClear = true;
          clearFrames = 0;
          waitForNewWaste();
          showUnknownPopup('ถังยังทำงานอยู่', 'บอร์ดแจ้งว่าถังยังไม่พร้อม รายการนี้ไม่ได้บันทึกแต้ม รอให้ถังปิดแล้วลองใหม่');
          setMessage('ถังยังทำงานรอบก่อนอยู่ รอให้ฝาปิดก่อน');
        } else if (message === 'TIMEOUT') {
          awaitingClose = false;
          pendingWaste = null;
          requestBusy = false;
          awaitingClear = true;
          clearFrames = 0;
          waitForNewWaste();
          showUnknownPopup('หมดเวลารอตรวจจับ', 'ยังไม่มีขยะผ่านเซ็นเซอร์ จึงไม่ได้เพิ่มแต้ม นำขยะออกจากกรอบกล้องแล้วลองใหม่');
          setMessage('หมดเวลารอตรวจจับ ยังไม่ได้เพิ่มแต้ม');
        }
      }
    }
  } catch (error) { if (serialPort) setMessage(`อ่านข้อมูลจากบอร์ดไม่ได้: ${error.message}`); }
  finally { try { serialReader?.releaseLock(); } catch (_) {} serialReader = null; }
}

async function confirmWasteDetected(quantity) {
  if (!pendingWaste || !studentId) return;
  const record = pendingWaste;
  try {
    if (quantity < 1) {
      showStatusPopup('จบรอบการทำงาน', 'ไม่พบขยะผ่านเซ็นเซอร์', 'ไม่มีการบันทึกแต้ม รอบถัดไปเริ่มได้ทันที', false);
      setMessage('รอบนี้ไม่มีขยะผ่านเซ็นเซอร์ จึงไม่ได้เพิ่มแต้ม');
    } else {
      const saved = await sendAppsScript('recordWaste', { studentId, wasteType: record.wasteType, quantity, requestId: record.requestId });
      showStatusPopup('บันทึกสำเร็จ', `พบ${record.wasteType} ${quantity} ชิ้น`, `เพิ่ม ${saved.pointsEarned} แต้ม`, false);
      setMessage(`บันทึกสำเร็จ ${quantity} ชิ้น เพิ่ม ${saved.pointsEarned} แต้ม`);
    }
  } catch (error) {
    showStatusPopup('บันทึกไม่สำเร็จ', 'เกิดข้อผิดพลาด', error.message, false);
    setMessage(error.message);
  } finally {
    awaitingClear = true;
    clearFrames = 0;
    pendingWaste = null; requestBusy = false; stableLabel = ''; stableFrames = 0;
    waitForNewWaste();
    window.setTimeout(() => {
      showReadyPopup('พร้อมสแกนขยะใหม่', 'วางขยะชิ้นถัดไปหน้ากล้องได้เลย');
    }, 3000);
  }
}

$('#start').addEventListener('click', startCamera);
$('#stop').addEventListener('click', stopCamera);
$('#connect-board').addEventListener('click', connectBoard);
$('#next-student').addEventListener('click', () => {
  if (pendingWaste || requestBusy) return;
  studentId = '';
  unknownShown = false;
  invalidQrShown = false;
  qrNoReadShown = false;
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

