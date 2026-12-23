
<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Smart Waste Point | AI Waste Sorting</title>

  <link href="https://fonts.googleapis.com/css2?family=Anuphan:wght@400;500;600;700&display=swap" rel="stylesheet">

  <!-- QR Scanner -->
  <script src="https://unpkg.com/html5-qrcode"></script>

  <!-- Teachable Machine -->
  <script src="https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@latest/dist/tf.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/@teachablemachine/image@latest/dist/teachablemachine-image.min.js"></script>

  <style>
    * { box-sizing: border-box; }

    body {
      margin: 0;
      min-height: 100vh;
      background: #101813;
      color: white;
      font-family: 'Anuphan', sans-serif;
    }

    header {
      padding: 22px 7%;
      border-bottom: 1px solid #29372e;
    }

    .logo {
      color: #8ce5ae;
      font-size: 19px;
      font-weight: 700;
    }

    main {
      max-width: 700px;
      margin: 35px auto;
      padding: 20px;
    }

    h1 { font-size: 28px; }

    .subtitle {
      color: #9cafa2;
      margin-bottom: 25px;
    }

    .panel {
      background: #19251e;
      border: 1px solid #304236;
      border-radius: 18px;
      padding: 24px;
    }

    #reader, #aiCamera {
      width: 100%;
      max-width: 480px;
      margin: 20px auto;
      overflow: hidden;
      border-radius: 12px;
    }

    #aiCamera canvas {
      width: 100%;
      height: auto;
      border-radius: 12px;
    }

    .message {
      text-align: center;
      color: #9cafa2;
      padding: 15px 5px;
      line-height: 1.8;
    }

    .success { color: #8ce5ae; }
    .error { color: #ff9999; }

    .student {
      background: #22372a;
      border-radius: 10px;
      padding: 15px;
      margin: 15px 0;
      line-height: 1.8;
    }

    .result {
      background: #22372a;
      border: 1px solid #41634b;
      border-radius: 12px;
      padding: 18px;
      text-align: center;
      margin-top: 15px;
    }

    .result h2 {
      color: #8ce5ae;
      margin: 8px 0;
    }

    button {
      display: block;
      width: 100%;
      background: #267c4b;
      color: white;
      border: 0;
      border-radius: 9px;
      padding: 14px;
      font-family: inherit;
      font-size: 16px;
      cursor: pointer;
      margin-top: 12px;
    }

    button:disabled {
      opacity: .5;
      cursor: not-allowed;
    }

    .secondary { background: #46564b; }

    .hidden { display: none; }

    .note {
      color: #84978a;
      font-size: 13px;
      text-align: center;
      margin-top: 18px;
      line-height: 1.7;
    }
  </style>
</head>

<body>

<header>
  <div class="logo">♻ SMART WASTE POINT</div>
</header>

<main>
  <h1>ระบบคัดแยกขยะอัจฉริยะ</h1>
  <div class="subtitle">
    กรุณาสแกนบัตรนักเรียนก่อนนำขยะมาคัดแยก
  </div>

  <section class="panel">

    <!-- QR SECTION -->
    <section id="qrSection">
      <h3>ขั้นตอนที่ 1 : สแกนบัตรนักเรียน</h3>

      <div id="reader"></div>

      <div class="message" id="qrMessage">
        กดปุ่มเพื่อเปิดกล้องสแกน QR Code
      </div>

      <button id="startButton" onclick="startScanner()">
        เปิดกล้องสแกน QR
      </button>

      <button id="stopButton"
              class="secondary"
              onclick="stopScanner()"
              disabled>
        ปิดกล้อง
      </button>
    </section>

    <!-- AI SECTION -->
    <section id="aiSection" class="hidden">

      <h3>ขั้นตอนที่ 2 : ตรวจจับประเภทขยะด้วย AI</h3>

      <div class="student">
        <div>รหัสนักเรียน: <strong id="studentId">-</strong></div>
        <div id="studentStatus">สแกน QR สำเร็จ</div>
      </div>

      <div id="aiCamera"></div>

      <div class="message" id="aiMessage">
        กำลังเตรียมระบบ AI
      </div>

      <div class="result hidden" id="resultBox">
        <div>ผลการจำแนกขยะ</div>
        <h2 id="wasteResult">-</h2>
        <div id="confidence">-</div>
        <div id="allPredictions" style="margin-top:12px;text-align:left;font-size:14px;line-height:1.8"></div>
      </div>

      <button class="secondary" onclick="backToQR()">
        กลับไปสแกน QR ใหม่
      </button>

    </section>

    <div class="note">
      Smart Waste Point | AI Waste Classification
    </div>

  </section>
</main>

<script>
  // ====================================
  // 1. ตั้งค่า URL โมเดล Teachable Machine
  // ====================================

  // เปลี่ยน URL นี้เป็น URL โมเดลของเรา
  const MODEL_URL =
    "https://teachablemachine.withgoogle.com/models/pkRs7qabu/";

  const CONFIDENCE_THRESHOLD = 0.85;

  // URL ของ Google Apps Script Web App
  const GAS_API_URL =
    "https://script.google.com/macros/s/AKfycbwPWs59mHOEjNx77552lXjSJdxFK2sInz0_bnGVNlTcsWhlFsEv7iBRTC0sbfKZIuJR/exec";

  // ====================================
  // 2. ตัวแปรระบบ
  // ====================================

  let scanner = null;
  let scanning = false;
  let completed = false;

  let studentId = null;
  let currentStudent = null;

  let model = null;
  let webcam = null;
  let aiRunning = false;
  let animationId = null;

  const qrSection = document.getElementById("qrSection");
  const aiSection = document.getElementById("aiSection");

  const qrMessage = document.getElementById("qrMessage");
  const aiMessage = document.getElementById("aiMessage");

  const startButton = document.getElementById("startButton");
  const stopButton = document.getElementById("stopButton");

  // ====================================
  // 3. แสดงข้อความ
  // ====================================

  function showQRMessage(text, type = "") {
    qrMessage.textContent = text;
    qrMessage.className = "message " + type;
  }

  function showAIMessage(text, type = "") {
    aiMessage.textContent = text;
    aiMessage.className = "message " + type;
  }

  // ====================================
  // 4. ติดต่อ Google Sheets ผ่าน Apps Script (JSONP)
  // ====================================

  function getStudentFromSheet(qrCode) {
    return new Promise((resolve, reject) => {
      const callbackName =
        "__swpCallback_" + Date.now() + "_" +
        Math.random().toString(36).slice(2);

      const script = document.createElement("script");
      let finished = false;

      const cleanup = () => {
        if (script.parentNode) script.parentNode.removeChild(script);
        try { delete window[callbackName]; } catch (_) {
          window[callbackName] = undefined;
        }
      };

      const timer = setTimeout(() => {
        if (finished) return;
        finished = true;
        cleanup();
        reject(new Error("เชื่อมต่อ Google Sheets ไม่สำเร็จ กรุณาตรวจสอบ URL และการ Deploy"));
      }, 15000);

      window[callbackName] = (data) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        cleanup();

        if (!data || typeof data !== "object") {
          reject(new Error("รูปแบบข้อมูลจาก Google Sheets ไม่ถูกต้อง"));
          return;
        }
        resolve(data);
      };

      script.onerror = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        cleanup();
        reject(new Error("โหลดข้อมูลจาก Google Apps Script ไม่สำเร็จ"));
      };

      const params = new URLSearchParams({
        action: "getStudentByQr",
        qr: qrCode,
        callback: callbackName
      });

      script.src = GAS_API_URL + "?" + params.toString();
      document.head.appendChild(script);
    });
  }

  // ====================================
  // 5. เปิด QR Scanner
  // ====================================

  async function startScanner() {

    if (scanning) return;

    if (typeof Html5Qrcode === "undefined") {
      showQRMessage("โหลดระบบ QR Scanner ไม่สำเร็จ", "error");
      return;
    }

    completed = false;
    startButton.disabled = true;

    showQRMessage("กำลังเปิดกล้อง...");

    try {

      if (!scanner) {
        scanner = new Html5Qrcode("reader");
      }

      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: { width: 250, height: 250 }
        },
        onScanSuccess,
        () => {}
      );

      scanning = true;
      stopButton.disabled = false;

      showQRMessage(
        "กล้องพร้อมใช้งาน กรุณาแสดง QR Code",
        "success"
      );

    } catch (error) {

      console.error(error);

      showQRMessage(
        "เปิดกล้องไม่สำเร็จ: " + error,
        "error"
      );

      startButton.disabled = false;
    }
  }

  // ====================================
  // 5. เมื่อสแกน QR สำเร็จ
  // ====================================

  async function onScanSuccess(decodedText) {

    if (completed) return;

    const id = decodedText.trim();

    if (!/^\d{8}$/.test(id)) {
      showQRMessage(
        "QR Code ไม่ใช่รหัสนักเรียน 8 หลัก",
        "error"
      );
      return;
    }

    completed = true;
    studentId = id;

    showQRMessage("กำลังค้นหาข้อมูลนักเรียนใน Google Sheets...");

    try {
      const response = await getStudentFromSheet(studentId);

      if (!response.success || !response.student) {
        completed = false;
        showQRMessage(
          response.message || "ไม่พบข้อมูลนักเรียนในระบบ",
          "error"
        );
        return;
      }

      currentStudent = response.student;

      // หยุดกล้อง QR ก่อนเปิดกล้อง AI
      await stopScanner();

      document.getElementById("studentId").textContent =
        currentStudent.id || studentId;

      document.getElementById("studentStatus").textContent =
        "ชื่อ: " + (currentStudent.name || "-") +
        " | ชั้น: " + (currentStudent.className || "-") +
        " | คะแนนสะสม: " + (Number(currentStudent.points) || 0);

      // สลับหน้าในเว็บไซต์เดียวกัน
      qrSection.classList.add("hidden");
      aiSection.classList.remove("hidden");

      // เริ่มระบบ AI หลังยืนยันตัวตนนักเรียนแล้ว
      await startAI();

    } catch (error) {
      console.error("Student lookup error:", error);
      completed = false;
      showQRMessage(
        "ค้นหาข้อมูลนักเรียนไม่สำเร็จ: " + error.message,
        "error"
      );
    }
  }

  // ====================================
  // 6. ปิด QR Scanner
  // ====================================

  async function stopScanner() {

    if (scanner && scanning) {

      try {
        await scanner.stop();
        await scanner.clear();
      } catch (error) {
        console.error(error);
      }

      scanning = false;
    }

    startButton.disabled = false;
    stopButton.disabled = true;
  }

  // ====================================
  // 7. เปิดระบบ AI
  // ====================================

  async function startAI() {

    try {

      showAIMessage("กำลังโหลดโมเดล AI...");

      // ตรวจสอบ URL โมเดล Teachable Machine
      const cleanModelURL = MODEL_URL.trim();
      if (!/^https:\/\/teachablemachine\.withgoogle\.com\/models\/[^/]+\/?$/.test(cleanModelURL)) {
        throw new Error("URL โมเดลไม่ถูกต้อง กรุณาตรวจสอบ Model URL จาก Teachable Machine");
      }

      const modelBaseURL = cleanModelURL.endsWith("/")
        ? cleanModelURL
        : cleanModelURL + "/";

      const modelURL = modelBaseURL + "model.json";
      const metadataURL = modelBaseURL + "metadata.json";

      if (!model) {
        model = await tmImage.load(
          modelURL,
          metadataURL
        );
      }

      showAIMessage("กำลังเปิดกล้อง AI...");

      webcam = new tmImage.Webcam(320, 320, true);

      await webcam.setup();
      await webcam.play();

      const cameraArea = document.getElementById("aiCamera");
      cameraArea.innerHTML = "";
      cameraArea.appendChild(webcam.canvas);

      aiRunning = true;

      showAIMessage(
        "AI พร้อมใช้งาน กรุณานำขยะมาแสดงหน้ากล้อง",
        "success"
      );

      predictLoop();

    } catch (error) {

      console.error(error);

      showAIMessage(
        "เริ่มระบบ AI ไม่สำเร็จ: " + error.message,
        "error"
      );
    }
  }

  // ====================================
  // 8. วิเคราะห์ภาพด้วย AI
  // ====================================

  // แปลงชื่อคลาสจาก Teachable Machine ให้เป็นประเภทขยะของระบบ
  function mapWasteClass(rawName) {
    const name = String(rawName || "")
      .toLowerCase()
      .replace(/^\s*\d+\s*/, "")
      .trim();

    if (name.includes("bottle") || name.includes("ขวด")) {
      return "PLASTIC BOTTLE";
    }

    if (name.includes("can") || name.includes("กระป๋อง")) {
      return "CAN";
    }

    if (
      name.includes("other") ||
      name.includes("unknown") ||
      name.includes("อื่น") ||
      name.includes("ไม่ใช่")
    ) {
      return "OTHER";
    }

    return "UNRECOGNIZED";
  }

  // ====================================
  // 8. วิเคราะห์ภาพด้วย AI
  // ====================================

  async function predictLoop() {
    if (!aiRunning || !webcam || !model) return;

    try {
      webcam.update();

      const predictions = await model.predict(webcam.canvas);
      if (!aiRunning) return;

      if (!predictions || predictions.length === 0) {
        throw new Error("โมเดลไม่ส่งผลการจำแนกกลับมา");
      }

      predictions.sort((a, b) => b.probability - a.probability);

      const best = predictions[0];
      const confidence = Number(best.probability) || 0;
      const className = String(best.className || "").trim();
      const mappedResult = mapWasteClass(className);

      const resultBox = document.getElementById("resultBox");
      const wasteResult = document.getElementById("wasteResult");
      const confidenceText = document.getElementById("confidence");
      const allPredictions = document.getElementById("allPredictions");

      resultBox.classList.remove("hidden");

      // แสดงคะแนนของทุกคลาส เพื่อช่วยวิเคราะห์ความผิดพลาด
      allPredictions.innerHTML = predictions.map(p => {
        const percent = (Number(p.probability) * 100).toFixed(1);
        return `<div>${escapeHTML(p.className)}: <strong>${percent}%</strong></div>`;
      }).join("");

      confidenceText.textContent =
        "คลาสที่ AI เลือก: " + className +
        " | ความมั่นใจ " + (confidence * 100).toFixed(1) + "%";

      if (confidence < CONFIDENCE_THRESHOLD) {
        wasteResult.textContent = "ยังไม่มั่นใจ";
        window.currentWasteType = null;

        showAIMessage(
          "ความมั่นใจต่ำกว่า " +
          (CONFIDENCE_THRESHOLD * 100).toFixed(0) +
          "% กรุณาจัดวางขยะให้เห็นชัดและลองอีกครั้ง",
          "error"
        );
      } else if (mappedResult === "UNRECOGNIZED") {
        wasteResult.textContent = "ไม่รู้จักชื่อคลาส: " + className;
        window.currentWasteType = null;

        showAIMessage(
          "ชื่อคลาสในโมเดลไม่ตรงกับเงื่อนไข กรุณาตรวจสอบชื่อคลาส Bottle, Can หรือ Other",
          "error"
        );
      } else {
        wasteResult.textContent = mappedResult;
        window.currentWasteType = mappedResult;
        showAIMessage("จำแนกประเภทขยะสำเร็จ", "success");
      }

    } catch (error) {
      console.error("AI prediction error:", error);
      showAIMessage(
        "เกิดข้อผิดพลาดระหว่างวิเคราะห์ภาพ: " + error.message,
        "error"
      );
    }

    if (aiRunning) {
      animationId = requestAnimationFrame(predictLoop);
    }
  }

  // ป้องกันชื่อคลาสจาก metadata ถูกแทรกเป็น HTML
  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  // ====================================
  // 9. ปิด AI และกลับไปสแกน QR
  // ====================================

  async function stopAI() {

    aiRunning = false;

    if (animationId) {
      cancelAnimationFrame(animationId);
      animationId = null;
    }

    if (webcam) {
      try {
        webcam.stop();
      } catch (error) {
        console.error(error);
      }

      webcam = null;
    }

    document.getElementById("aiCamera").innerHTML = "";
  }

  async function backToQR() {

    await stopAI();

    model = null;
    studentId = null;
    currentStudent = null;
    completed = false;

    document.getElementById("resultBox")
      .classList.add("hidden");
    document.getElementById("allPredictions").innerHTML = "";
    window.currentWasteType = null;

    qrSection.classList.remove("hidden");
    aiSection.classList.add("hidden");

    showQRMessage(
      "กดปุ่มเพื่อเปิดกล้องสแกน QR Code"
    );

    startButton.disabled = false;
  }

</script>

</body>
</html>
