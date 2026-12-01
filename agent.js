// =========================================================
// ?? §­§°§¬§¡§­§¾§¯§½§« §¡§¤§¦§¯§´ "§¥§¦§¥§¡ §±§ª§¸§¸§¡" ¡ª §±§²§Á§®§°§« §²§¦§¨§ª§® (§¢§¦§© §°§¹§¦§²§¦§¥§¦§«)
// =========================================================
import { io as ioClient } from 'socket.io-client';
import { Server as SocketIOServer } from 'socket.io';
import express from 'express';
import { createServer } from 'http';
import { exec } from 'child_process';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import os from 'os';
import util from 'util';
import { fileURLToPath } from 'url';

// =========================================================
// ?? §©§¡§»§ª§´§¡ §°§´ §±§¡§¥§¦§¯§ª§« (ANTI-CRASH GUARD)
// =========================================================
process.on('uncaughtException', (err) => {
  console.error('?? [§±§¦§²§¦§·§£§¡§¹§¦§¯§¡ §°§º§ª§¢§¬§¡]:', err.message);
});
process.on('unhandledRejection', (reason) => {
  console.error('?? [§¯§¦§°§¢§²§¡§¢§°§´§¡§¯§¯§½§« §±§²§°§®§ª§³]:', reason?.message || reason);
});

// §°§ä§Ü§Ý§ð§é§Ö§ß§Ú§Ö §ã§á§ñ§ë§Ö§Ô§à §â§Ö§Ø§Ú§Þ§Ñ Windows §Ú USB (§Ò§Ö§Ù §ã§Õ§Ó§Ú§Ô§Ñ §Ó§â§Ö§Þ§Ö§ß§Ú)
try {
  exec('powercfg /change standby-timeout-ac 0', () => {});
  exec('powercfg /change hibernate-timeout-ac 0', () => {});
  exec('powercfg /change monitor-timeout-ac 0', () => {});
  exec('powercfg /SETACVALUEINDEX SCHEME_CURRENT 2a737441-1930-4402-8d77-b2bebba4d5a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 0', () => {});
  exec('powercfg /SETACTIVE SCHEME_CURRENT', () => {});
  console.log('? [§±§ª§´§¡§¯§ª§¦] §³§á§ñ§ë§Ú§Û §â§Ö§Ø§Ú§Þ Windows §Ú §ï§ß§Ö§â§Ô§à§ã§Ò§Ö§â§Ö§Ø§Ö§ß§Ú§Ö USB §Ù§Ñ§Ò§Ý§à§Ü§Ú§â§à§Ó§Ñ§ß§í!');
} catch (e) {}

// =========================================================
// ?? §¯§¡§³§´§²§°§«§¬§ª §°§¢§­§¡§¬§¡ §ª §­§°§¬§¡§­§¾§¯§°§¤§° GUI
// =========================================================
const CLOUD_SERVER_URL = process.env.CLOUD_SERVER_URL || 'https://quok.art';
const SOCKET_PATH = '/pizza/socket.io'; 
const LOCAL_GUI_PORT = 3030; 

const ATOL_COM_PORT = process.env.ATOL_PORT || 'COM3';       

const app = express();
const httpServer = createServer(app);
const localIo = new SocketIOServer(httpServer, { cors: { origin: "*" } });

const originalLog = console.log;
const originalError = console.error;

let cloudSocket;

function broadcastLog(level, ...args) {
  const msg = util.format(...args);
  const time = new Date().toLocaleTimeString('ru-RU');
  if (localIo) localIo.emit('agent_log', { level, text: msg, time });
  if (cloudSocket && cloudSocket.connected) cloudSocket.emit('agent_remote_log', { level, text: msg, time });
}

console.log = function(...args) {
  originalLog.apply(console, args);
  broadcastLog('info', ...args);
};

console.error = function(...args) {
  originalError.apply(console, args);
  broadcastLog('error', ...args);
};

console.log(`\n======================================================`);
console.log(`?? §­§°§¬§¡§­§¾§¯§½§« §¡§¤§¦§¯§´ "§¥§¦§¥§¡ §±§ª§¸§¸§¡" (§±§²§Á§®§¡§Á §³§£§Á§©§¾ §¢§¦§© §°§¹§¦§²§¦§¥§¦§«)`);
console.log(`?? §±§à§Õ§Ü§Ý§ð§é§Ö§ß§Ú§Ö §Ü §à§Ò§Ý§Ñ§Ü§å: ${CLOUD_SERVER_URL}${SOCKET_PATH}`);
console.log(`?? §±§à§Õ§Ü§Ý§ð§é§Ö§ß§Ú§Ö §¡§´§°§­: §±§â§ñ§Þ§à§Û COM-§á§à§â§ä: ${ATOL_COM_PORT}`);
console.log(`?? §´§Ö§â§Þ§Ú§ß§Ñ§Ý§í §³§Ò§Ö§â§Ò§Ñ§ß§Ü§Ñ: §®§Ô§ß§à§Ó§Ö§ß§ß§Ñ§ñ §á§Ö§é§Ñ§ä§î §á§â§Ú §å§ã§á§Ö§ç§Ö`);
console.log(`======================================================\n`);

// ?? §³§´§¡§¢§ª§­§¾§¯§°§¦ §±§°§¥§¬§­§À§¹§¦§¯§ª§¦ §¬ §°§¢§­§¡§¬§µ
cloudSocket = ioClient(CLOUD_SERVER_URL, {
  path: SOCKET_PATH,
  transports: ['websocket'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 4000,
  timeout: 45000,
});

cloudSocket.on('connect', () => {
  console.log('? [§°§¢§­§¡§¬§°] §³§à§Ö§Õ§Ú§ß§Ö§ß§Ú§Ö §å§ã§ä§Ñ§ß§à§Ó§Ý§Ö§ß§à!');
  cloudSocket.emit('register_agent'); 
  localIo.emit('cloud_status', true);
});

cloudSocket.on('disconnect', (reason) => {
  console.warn(`?? [§°§¢§­§¡§¬§°] §³§Ó§ñ§Ù§î §á§à§ä§Ö§â§ñ§ß§Ñ (${reason}). §­§à§Ü§Ñ§Ý§î§ß§í§Û §å§Ù§Ö§Ý §â§Ñ§Ò§à§ä§Ñ§Ö§ä §Ñ§Ó§ä§à§ß§à§Þ§ß§à!`);
  localIo.emit('cloud_status', false);
});

// =========================================================
// ?? §¥§¦§¬§°§¥§¦§²§½ §³§¢§¦§²§¢§¡§¯§¬§¡
// =========================================================
function decodeWin1251(buffer) {
  const table = [0x0402,0x0403,0x201A,0x0453,0x201E,0x2026,0x2020,0x2021,0x20AC,0x2030,0x0409,0x2039,0x040A,0x040C,0x040B,0x040F,0x0452,0x2018,0x2019,0x201C,0x201D,0x2022,0x2013,0x2014,0x0000,0x2122,0x0459,0x203A,0x045A,0x045C,0x045B,0x045F,0x00A0,0x040E,0x045E,0x0408,0x00A4,0x0490,0x00A6,0x00A7,0x0401,0x00A9,0x0404,0x00AB,0x00AC,0x00AD,0x00AE,0x0407,0x00B0,0x00B1,0x0406,0x0456,0x0491,0x00B5,0x00B6,0x00B7,0x0451,0x2116,0x0454,0x00BB,0x0458,0x0405,0x0455,0x0457];
  let res = '';
  for (let i = 0; i < buffer.length; i++) {
    const c = buffer[i];
    if (c < 128) res += String.fromCharCode(c);
    else if (c >= 128 && c <= 191) res += String.fromCharCode(table[c - 128]);
    else if (c >= 192 && c <= 255) res += String.fromCharCode(c + 0x0390);
  }
  return res;
}

function decodeCP866(buffer) {
  let res = '';
  for (let i = 0; i < buffer.length; i++) {
    const c = buffer[i];
    if (c < 128) res += String.fromCharCode(c);
    else if (c >= 128 && c <= 175) res += String.fromCharCode(c - 128 + 1040); 
    else if (c >= 224 && c <= 239) res += String.fromCharCode(c - 224 + 1088); 
    else if (c === 240) res += '§§'; else if (c === 241) res += '§×'; else res += ' '; 
  }
  return res;
}

function getSberPath(kioskId = '1') {
  const kId = String(kioskId);
  const pathsToTry = [`C:\\sc552_${kId}`, `C:\\sc552`, `C:\\sc552_1`];
  for (const p of pathsToTry) if (fs.existsSync(p)) return p;
  return `C:\\sc552_${kId}`;
}

// =========================================================
// ?? §±§²§Á§®§¡§Á §±§¦§¹§¡§´§¾ §£ §¡§´§°§­ (§¢§¦§© §°§¹§¦§²§¦§¥§ª)
// =========================================================
let currentShiftStatus = { text: '§±§â§à§Ó§Ö§â§Ü§Ñ...', dotColor: 'dot-yellow pulse' };
let isAtolBusy = false; // §±§â§à§ã§ä§à§Û §á§â§à§Ô§â§Ñ§Þ§Þ§ß§í§Û §Þ§î§ð§ä§Ö§Ü§ã §á§à§â§ä§Ñ

function executeDirectPrint(body, callback = null) {
  if (isAtolBusy) {
    // §¦§ã§Ý§Ú §Ü§Ñ§ã§ã§Ñ §á§â§ñ§Þ§à §ã§Ö§Û§é§Ñ§ã §à§ä§â§Ö§Ù§Ñ§Ö§ä §Õ§â§å§Ô§à§Û §é§Ö§Ü ¡ª §á§à§Õ§à§Ø§Õ§Ö§Þ 300§Þ§ã §Ú §ß§Ñ§á§Ö§é§Ñ§ä§Ñ§Ö§Þ
    setTimeout(() => executeDirectPrint(body, callback), 300);
    return;
  }

  isAtolBusy = true;
  const taskJson = body.request ? body.request[0] : body;
  const uniqueId = Date.now() + '_' + Math.random().toString(36).substring(2, 6);
  const jsonPath = path.join(os.tmpdir(), `atol_${uniqueId}.json`);
  const psPath = path.join(os.tmpdir(), `atol_${uniqueId}.ps1`);

  fs.writeFileSync(jsonPath, JSON.stringify(taskJson), 'utf8');

  // §ª§ã§á§â§Ñ§Ó§Ý§Ö§ß§ß§í§Û §ã§Ü§â§Ú§á§ä §Ò§Ö§Ù §Ü§à§ß§æ§Ý§Ú§Ü§ä§à§Ó §Ú §ã §á§â§Ñ§Ó§Ú§Ý§î§ß§í§Þ §á§Ö§â§Ö§ç§Ó§Ñ§ä§à§Þ §à§ê§Ú§Ò§à§Ü
  const psScript = `
$ErrorActionPreference = "Stop"
try {
    $fptr = New-Object -ComObject AddIn.Fptr10
    $fptr.setSingleSetting("Port", "0")
    $fptr.setSingleSetting("ComFile", "${ATOL_COM_PORT}")
    $fptr.setSingleSetting("BaudRate", "115200")
    $fptr.applySingleSettings()
    $fptr.open()
    
    if (!$fptr.isOpened()) { 
        $openErr = $fptr.errorDescription()
        Write-Output "B64_RESULT:$([Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes('{"error":{"description":"§¯§Ö §å§Õ§Ñ§Ý§à§ã§î §à§ä§Ü§â§í§ä§î ${ATOL_COM_PORT}: ' + $openErr + '"}}')))"
        exit
    }
    
    $json = [System.IO.File]::ReadAllText('${jsonPath}', [System.Text.Encoding]::UTF8)
    $fptr.setParam(65645, $json)
    $fptr.processJson()
    
    $errCode = $fptr.errorCode()
    if ($errCode -ne 0) {
        $errDesc = $fptr.errorDescription().Replace('"', '\\"') -replace "\\r\\n|\\n|\\r", " "
        Write-Output "B64_RESULT:$([Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes('{"error":{"description":"' + $errDesc + '"}}')))"
    } else {
        $result = $fptr.getParamString(65645)
        if ([string]::IsNullOrWhiteSpace($result)) { $result = '{"success":true}' }
        Write-Output "B64_RESULT:$([Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($result)))"
    }
    $fptr.close()
} catch {
    $errMsg = $_.Exception.Message.Replace('"', '\\"') -replace "\\r\\n|\\n|\\r", " "
    Write-Output "B64_RESULT:$([Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes('{"error":{"description":"' + $errMsg + '"}}')))"
}
`;
  fs.writeFileSync(psPath, psScript, 'utf8');

  exec(`powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${psPath}"`, { timeout: 35000, encoding: 'buffer' }, (error, stdoutBuffer) => {
    isAtolBusy = false;
    try { fs.unlinkSync(jsonPath); fs.unlinkSync(psPath); } catch (e) {}

    const stdout = stdoutBuffer ? stdoutBuffer.toString('utf8') : '';
    if (error && error.killed) {
      console.error(`?? [§¡§´§°§­] §´§Ñ§Û§Þ§Ñ§å§ä §à§ä§Ó§Ö§ä§Ñ §Ü§Ñ§ã§ã§í (35 §ã§Ö§Ü).`);
      if (callback) callback({ success: false, error: '§´§Ñ§Û§Þ§Ñ§å§ä §Ü§Ñ§ã§ã§í' });
      return;
    }

    const match = stdout.match(/B64_RESULT:(.*)/);
    if (match) {
      try {
        const result = JSON.parse(Buffer.from(match[1].trim(), 'base64').toString('utf8'));
        if (result.error) {
          console.error(`?? [§¡§´§°§­] §°§ê§Ú§Ò§Ü§Ñ: ${result.error.description}`);
          if (callback) callback({ success: false, error: result.error.description });
        } else {
          console.log(`?? [§¡§´§°§­] §¹§Ö§Ü §å§ã§á§Ö§ê§ß§à §â§Ñ§ã§á§Ö§é§Ñ§ä§Ñ§ß!`);
          if (callback) callback({ success: true, fiscalData: result });
        }
      } catch (e) {
        if (callback) callback({ success: false, error: '§°§ê§Ú§Ò§Ü§Ñ §á§Ñ§â§ã§Ú§ß§Ô§Ñ §à§ä§Ó§Ö§ä§Ñ' });
      }
    } else {
      if (callback) callback({ success: false, error: '§¬§Ñ§ã§ã§Ñ §ß§Ö §Ó§Ö§â§ß§å§Ý§Ñ §à§ä§Ó§Ö§ä' });
    }
  });
}

// §±§â§ñ§Þ§à§Û §Ù§Ñ§á§â§à§ã §ß§Ñ §á§Ö§é§Ñ§ä§î §Ú§Ù §à§Ò§Ý§Ñ§Ü§Ñ
cloudSocket.on('atol_print', (body, callback) => {
  console.log(`?? [§¡§´§°§­] §©§Ñ§á§â§à§ã §á§Ö§é§Ñ§ä§Ú §é§Ö§Ü§Ñ §Ú§Ù §°§Ò§Ý§Ñ§Ü§Ñ...`);
  executeDirectPrint(body, callback);
});

// §±§â§à§Ó§Ö§â§Ü§Ñ §ã§ä§Ñ§ä§å§ã§Ñ §ã§Þ§Ö§ß§í (§Ò§Ö§Ù §à§é§Ö§â§Ö§Õ§Ö§Û)
function checkShiftStatus() {
  executeDirectPrint({ request: [{ type: 'getShiftStatus' }] }, (res) => {
    if (res?.success && res.fiscalData?.shiftStatus) {
      const { state, number } = res.fiscalData.shiftStatus;
      if (state === 'opened') currentShiftStatus = { text: `§°§ä§Ü§â§í§ä§Ñ (#${number})`, dotColor: 'dot-green' };
      else if (state === 'closed') currentShiftStatus = { text: '§©§Ñ§Ü§â§í§ä§Ñ', dotColor: 'dot-red' };
      else currentShiftStatus = { text: `§ª§ã§ä§Ö§Ü§Ý§Ñ (#${number})`, dotColor: 'dot-yellow pulse' };
    } else {
      currentShiftStatus = { text: '§¯§Ö§ä §ã§Ó§ñ§Ù§Ú', dotColor: 'dot-red' };
    }
    if (localIo) localIo.emit('shift_status', currentShiftStatus);
  });
}

function printTestCheck() {
  console.log(`\n?? §°§ä§á§â§Ñ§Ó§Ý§ñ§Ö§Þ §ä§Ö§ã§ä§à§Ó§í§Û §é§Ö§Ü §Ó §Ü§Ñ§ã§ã§å §¡§´§°§­...`);
  executeDirectPrint({
    request: [{
      type: 'sell', taxationType: 'usnIncome', operator: { name: '§¡§Õ§Þ§Ú§ß§Ú§ã§ä§â§Ñ§ä§à§â' },
      items: [{ type: 'position', name: '§´§Ö§ã§ä§à§Ó§Ñ§ñ §á§Ö§é§Ñ§ä§î', price: 10, quantity: 1, amount: 10, department: 1, paymentMethod: 'fullPayment', paymentObject: 'commodity', tax: { type: 'none' }, measurementUnit: 'piece' }],
      payments: [{ type: 'electronically', sum: 10 }], total: 10
    }]
  }, (res) => {
    if (res?.success) {
      console.log('?? §´§Ö§ã§ä§à§Ó§í§Û §é§Ö§Ü §â§Ñ§ã§á§Ö§é§Ñ§ä§Ñ§ß!');
      setTimeout(checkShiftStatus, 1000);
    } else {
      console.error('?? §³§Ò§à§Û §á§Ö§é§Ñ§ä§Ú:', res?.error);
    }
  });
}

setTimeout(checkShiftStatus, 3000);
setInterval(checkShiftStatus, 60000);

// =========================================================
// ?? §±§²§Á§®§¡§Á §°§±§­§¡§´§¡ §³§¢§¦§²§¢§¡§¯§¬§¡ (§³ §¡§£§´§°-§±§¦§¹§¡§´§¾§À §¹§¦§¬§¡)
// =========================================================
let activeSberProcesses = {};

function executeDirectSberPay(kioskId, amount, items, callback) {
  const kId = String(kioskId || '1');
  const SBER_PATH = getSberPath(kId);

  console.log(`\n?? [§³§¢§¦§²§¢§¡§¯§¬ #${kId}] §©§¡§±§µ§³§¬ §°§±§­§¡§´§½: ${amount} §â§å§Ò. (§±§Ñ§á§Ü§Ñ: ${SBER_PATH})`);

  if (!fs.existsSync(SBER_PATH)) {
    console.error(`?? [§³§¢§¦§²§¢§¡§¯§¬ #${kId}] §±§Ñ§á§Ü§Ñ ${SBER_PATH} §ß§Ö §ß§Ñ§Û§Õ§Ö§ß§Ñ!`);
    return callback({ success: false, error: `§±§Ñ§á§Ü§Ñ ${SBER_PATH} §ß§Ö §ß§Ñ§Û§Õ§Ö§ß§Ñ` });
  }

  ['e.txt', 'e', 'p.txt', 'p', 'commerr.log'].forEach(f => {
    try { fs.unlinkSync(path.join(SBER_PATH, f)); } catch (e) {}
  });

  const exeFile = fs.existsSync(path.join(SBER_PATH, 'sb_pilot.exe')) ? 'sb_pilot.exe' : 'sb_kernel.exe';
  const command = `"${path.join(SBER_PATH, exeFile)}" 1 ${Math.round(Number(amount || 0) * 100)}`;
  const startTime = Date.now();

  console.log(`? [§´§Ö§â§Þ§Ú§ß§Ñ§Ý #${kId}] §°§Ø§Ú§Õ§Ñ§ß§Ú§Ö §Ü§Ñ§â§ä§í...`);

  const childProcess = exec(command, { cwd: SBER_PATH, timeout: 90000 }, (error) => {
    delete activeSberProcesses[kId];

    if (error && error.killed) {
      console.error(`?? [§³§¢§¦§²§¢§¡§¯§¬ #${kId}] §´§Ñ§Û§Þ§Ñ§å§ä §à§Ø§Ú§Õ§Ñ§ß§Ú§ñ §Ü§Ñ§â§ä§í (90 §ã§Ö§Ü).`);
      return callback({ success: false, error: '§£§â§Ö§Þ§ñ §à§Ø§Ú§Õ§Ñ§ß§Ú§ñ §à§á§Ý§Ñ§ä§í §Ú§ã§ä§Ö§Ü§Ý§à.' });
    }

    try {
      let resultPath = fs.existsSync(path.join(SBER_PATH, 'e')) 
        ? path.join(SBER_PATH, 'e') 
        : (fs.existsSync(path.join(SBER_PATH, 'e.txt')) ? path.join(SBER_PATH, 'e.txt') : null);
      let slipFile = fs.existsSync(path.join(SBER_PATH, 'p')) 
        ? path.join(SBER_PATH, 'p') 
        : (fs.existsSync(path.join(SBER_PATH, 'p.txt')) ? path.join(SBER_PATH, 'p.txt') : null);

      if (resultPath) {
        const fileStats = fs.statSync(resultPath);
        if (fileStats.mtimeMs < startTime - 1000) {
          return callback({ success: false, error: '§µ§ã§ä§Ñ§â§Ö§Ó§ê§Ú§Û §à§ä§Ó§Ö§ä §ä§Ö§â§Þ§Ú§ß§Ñ§Ý§Ñ' });
        }

        let rawResult = decodeCP866(fs.readFileSync(resultPath)); 
        if (rawResult.includes('??') || rawResult.includes('  ')) rawResult = decodeWin1251(fs.readFileSync(resultPath)); 
        
        const [codeStr, ...msgParts] = rawResult.split('\n')[0].trim().split(',');
        const resultCode = parseInt(codeStr.trim(), 10);
        const bankSlip = slipFile ? decodeWin1251(fs.readFileSync(slipFile)) : '';

        if (resultCode === 0) {
          console.log(`? [§´§Ö§â§Þ§Ú§ß§Ñ§Ý #${kId}] §°§á§Ý§Ñ§ä§Ñ ${amount} §â§å§Ò. §á§â§à§ê§Ý§Ñ §å§ã§á§Ö§ê§ß§à!`);

          // ?? §±§²§Á§®§¡§Á §®§¤§¯§°§£§¦§¯§¯§¡§Á §±§¦§¹§¡§´§¾ §¹§¦§¬§¡ §±§²§ª §°§¥§°§¢§²§¦§¯§ª§ª §¬§¡§²§´§½:
          if (items && Array.isArray(items) && items.length > 0) {
            console.log(`?? [§¡§´§°§­] §®§Ô§ß§à§Ó§Ö§ß§ß§Ñ§ñ §á§Ö§é§Ñ§ä§î §é§Ö§Ü§Ñ §ã§â§Ñ§Ù§å §á§à§ã§Ý§Ö §³§Ò§Ö§â§Ñ...`);
            const receiptItems = items.map(i => ({
              type: 'position',
              name: String(i.name || '§´§à§Ó§Ñ§â').trim().slice(0, 128),
              price: Number(i.price) || 0,
              quantity: Number(i.quantity) || 1,
              amount: Math.round((Number(i.price) || 0) * (Number(i.quantity) || 1) * 100) / 100,
              department: 1,
              paymentMethod: 'fullPayment',
              paymentObject: 'commodity',
              tax: { type: 'none' }
            }));

            executeDirectPrint({
              request: [{
                type: 'sell',
                taxationType: 'usnIncome',
                operator: { name: '§¬§Ñ§ã§ã§Ñ §ã§Ñ§Þ§à§à§Ò§ã§Ý§å§Ø§Ú§Ó§Ñ§ß§Ú§ñ' },
                items: receiptItems,
                payments: [{ type: 'electronically', sum: Number(amount) }],
                total: Number(amount)
              }]
            });
          }

          return callback({ success: true, slip: bankSlip });
        } else {
          console.error(`?? [§´§Ö§â§Þ§Ú§ß§Ñ§Ý #${kId}] §°§ä§Ü§Ñ§Ù §Ò§Ñ§ß§Ü§Ñ: ${msgParts.join(',')}`);
          return callback({ success: false, error: msgParts.join(',') });
        }
      }
    } catch (e) {
      console.error(`?? [§³§¢§¦§²§¢§¡§¯§¬ #${kId}] §°§ê§Ú§Ò§Ü§Ñ §á§Ñ§â§ã§Ú§ß§Ô§Ñ:`, e.message);
    }

    callback({ success: false, error: '§°§á§Ý§Ñ§ä§Ñ §à§ä§Þ§Ö§ß§Ö§ß§Ñ §Ü§Ý§Ú§Ö§ß§ä§à§Þ §Ú§Ý§Ú §ä§Ö§â§Þ§Ú§ß§Ñ§Ý§à§Þ' });
  });

  activeSberProcesses[kId] = childProcess;
}

function cancelSberPayment(kioskId) {
  const kId = String(kioskId || '1');
  if (activeSberProcesses[kId]) {
    try {
      exec(`taskkill /F /PID ${activeSberProcesses[kId].pid} /T`, () => {});
    } catch (e) {}
    delete activeSberProcesses[kId];
    console.log(`?? [§³§¢§¦§²§¢§¡§¯§¬ #${kId}] §°§á§Ö§â§Ñ§è§Ú§ñ §à§ä§Þ§Ö§ß§Ö§ß§Ñ.`);
  }
}

function executeDirectSettlement(kId, callback) {
  const SBER_PATH = getSberPath(kId);
  if (!fs.existsSync(SBER_PATH)) return callback({ success: false, error: '§±§Ñ§á§Ü§Ñ §ß§Ö §ß§Ñ§Û§Õ§Ö§ß§Ñ' });

  ['e.txt', 'e', 'p.txt', 'p'].forEach(f => { try { fs.unlinkSync(path.join(SBER_PATH, f)); } catch (e) {} });

  const exeFile = fs.existsSync(path.join(SBER_PATH, 'sb_pilot.exe')) ? 'sb_pilot.exe' : 'sb_kernel.exe';
  console.log(`?? [§³§¢§¦§²§¢§¡§¯§¬ #${kId}] §©§Ñ§á§å§ã§Ü §ã§Ó§Ö§â§Ü§Ú §Ú§ä§à§Ô§à§Ó...`);

  exec(`"${path.join(SBER_PATH, exeFile)}" 7`, { cwd: SBER_PATH, timeout: 120000 }, () => {
    try {
      let resultFile = fs.existsSync(path.join(SBER_PATH, 'e')) ? path.join(SBER_PATH, 'e') : (fs.existsSync(path.join(SBER_PATH, 'e.txt')) ? path.join(SBER_PATH, 'e.txt') : null);
      if (resultFile) {
        let rawResult = decodeCP866(fs.readFileSync(resultFile)); 
        if (rawResult.includes('??') || rawResult.includes('  ')) rawResult = decodeWin1251(fs.readFileSync(resultFile)); 
        const [codeStr, ...msgParts] = rawResult.split('\n')[0].split(',');
        if (parseInt(codeStr, 10) === 0) {
          console.log(`? [§´§Ö§â§Þ§Ú§ß§Ñ§Ý #${kId}] §³§Ó§Ö§â§Ü§Ñ §Ú§ä§à§Ô§à§Ó §å§ã§á§Ö§ê§ß§à §Ó§í§á§à§Ý§ß§Ö§ß§Ñ!`);
          return callback({ success: true });
        } else {
          return callback({ success: false, error: msgParts.join(',') });
        }
      }
    } catch (e) {}
    callback({ success: false, error: '§³§Ò§à§Û §ã§Ó§Ö§â§Ü§Ú' });
  });
}

// §³§Ý§å§ê§Ñ§ä§Ö§Ý§Ú §à§Ò§Ý§Ñ§Ü§Ñ
cloudSocket.on('sber_pay', (payload = {}, callback) => {
  const { amount = 0, kioskId = '1', items = [] } = payload;
  executeDirectSberPay(kioskId, amount, items, callback);
});
cloudSocket.on('cancel_sber_pay', (data = {}) => cancelSberPayment(data?.kioskId));
cloudSocket.on('sber_settlement', (payload = {}, callback) => {
  executeDirectSettlement(payload?.kioskId || '1', callback);
});

// =========================================================
// ? §¡§£§´§°§®§¡§´§ª§¹§¦§³§¬§°§¦ §²§¡§³§±§ª§³§¡§¯§ª§¦ §³§®§¦§¯
// =========================================================
let lastAutoOpenDate = '';
let lastAutoCloseDate = '';

function executeAutoOpen() {
  console.log(`\n?? [§¡§£§´§°§®§¡§´§ª§¬§¡] §°§ä§Ü§â§í§ä§Ú§Ö §ã§Þ§Ö§ß§í §Ó §¡§´§°§­...`);
  executeDirectPrint({ request: [{ type: 'openShift', operator: { name: '§¡§Ó§ä§à§Þ§Ñ§ä§Ú§Ü§Ñ' } }] }, () => checkShiftStatus());
}

function executeAutoClose() {
  console.log(`\n?? [§¡§£§´§°§®§¡§´§ª§¬§¡] §£§Ö§é§Ö§â§ß§Ú§Û §è§Ú§Ü§Ý: §ã§Ó§Ö§â§Ü§Ñ §ä§Ö§â§Þ§Ú§ß§Ñ§Ý§Ñ #1 §Ú §Ù§Ñ§Ü§â§í§ä§Ú§Ö §ã§Þ§Ö§ß§í §¡§´§°§­...`);
  executeDirectSettlement('1', () => {});

  setTimeout(() => {
    console.log(`?? [§¡§£§´§°§®§¡§´§ª§¬§¡] §±§Ö§é§Ñ§ä§î Z-§à§ä§é§Ö§ä§Ñ (§©§Ñ§Ü§â§í§ä§Ú§Ö §ã§Þ§Ö§ß§í) §ß§Ñ §Ü§Ñ§ã§ã§Ö §¡§´§°§­...`);
    executeDirectPrint({ request: [{ type: 'closeShift', operator: { name: '§¡§Ó§ä§à§Þ§Ñ§ä§Ú§Ü§Ñ' } }] }, () => checkShiftStatus());
  }, 10000);
}

cloudSocket.on('server_trigger_open_shift', () => executeAutoOpen());
cloudSocket.on('server_trigger_close_shift', () => executeAutoClose());

setInterval(() => {
  try {
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const todayStr = now.toISOString().slice(0, 10);

    if (hours === 10 && minutes === 0 && lastAutoOpenDate !== todayStr) {
      lastAutoOpenDate = todayStr;
      executeAutoOpen();
    }

    if (hours === 19 && minutes === 0 && lastAutoCloseDate !== todayStr) {
      lastAutoCloseDate = todayStr;
      executeAutoClose();
    }
  } catch (err) {}
}, 30000);

// =========================================================
// ?? §¤§²§¡§¶§ª§¹§¦§³§¬§ª§« §ª§¯§´§¦§²§¶§¦§«§³ §±§µ§­§¾§´§¡ (§¢§¦§© §¢§­§°§¬§°§£ §°§¹§¦§²§¦§¥§ª)
// =========================================================
const GUI_HTML = `
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>§¡§Ô§Ö§ß§ä §¥§Ö§Õ§Ñ §±§Ú§è§è§Ñ</title>
  <script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #064e3b; color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; height: 100vh; display: flex; flex-direction: column; gap: 16px; padding: 24px; user-select: none; overflow: hidden; }
    .glass { background: rgba(255, 255, 255, 0.08); backdrop-filter: blur(12px); border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 20px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25); }
    .header { display: flex; justify-content: space-between; align-items: center; padding: 16px 24px; flex-shrink: 0; }
    .brand { display: flex; align-items: center; gap: 14px; }
    .logo { width: 48px; height: 48px; border-radius: 50%; background: #eab308; color: #064e3b; display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 900; }
    .title { font-size: 20px; font-weight: 800; color: #facc15; }
    .status-group { display: flex; gap: 12px; align-items: center; }
    .badge { background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.15); padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; }
    .dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
    .dot-red { background: #ef4444; } .dot-green { background: #22c55e; } .dot-yellow { background: #eab308; } .dot-blue { background: #60a5fa; } .pulse { animation: pulseAnim 1.5s infinite; }
    @keyframes pulseAnim { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.4; transform: scale(0.9); } }
    .controls-grid { display: grid; grid-template-columns: 1.4fr 0.6fr; gap: 16px; flex-shrink: 0; }
    .card { padding: 20px; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .card-icon { font-size: 36px; margin-bottom: 8px; }
    .card-title { font-size: 18px; font-weight: 800; color: #facc15; margin-bottom: 4px; }
    .card-desc { font-size: 12px; color: #a7f3d0; margin-bottom: 14px; }
    .terminal-buttons { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; width: 100%; }
    .btn-gold { background: #facc15; color: #064e3b; font-weight: 800; border: none; border-radius: 10px; padding: 10px 4px; font-size: 12px; cursor: pointer; transition: 0.15s; }
    .btn-gold:hover { background: #fde047; }
    .console-panel { flex-grow: 1; display: flex; flex-direction: column; padding: 16px 20px; min-height: 0; }
    .console-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; font-size: 16px; font-weight: 800; color: #facc15; }
    .btn-small { background: rgba(255, 255, 255, 0.1); border: 1px solid rgba(255, 255, 255, 0.2); color: white; padding: 4px 12px; border-radius: 8px; font-size: 12px; cursor: pointer; }
    #console-box { flex-grow: 1; background: #000000; border-radius: 12px; padding: 14px; font-family: 'Consolas', monospace; font-size: 13px; line-height: 1.5; overflow-y: auto; }
    .log-line { margin-bottom: 2px; } .log-info { color: #4ade80; } .log-error { color: #f87171; } .log-time { color: #94a3b8; margin-right: 8px; }
  </style>
</head>
<body>
  
  <div class="glass header">
    <div class="brand">
      <div class="logo">§¥§±</div>
      <div>
        <div class="title">§±§Ñ§ß§Ö§Ý§î §µ§Ù§Ý§Ñ "§¥§Ö§Õ§Ñ §±§Ú§è§è§Ñ"</div>
        <div style="font-size:12px; color:#a7f3d0;">§±§â§ñ§Þ§à§Ö §å§á§â§Ñ§Ó§Ý§Ö§ß§Ú§Ö §à§Ò§à§â§å§Õ§à§Ó§Ñ§ß§Ú§Ö§Þ (§²§Ö§Ø§Ú§Þ §Ò§Ö§Ù §à§é§Ö§â§Ö§Õ§Ö§Û)</div>
      </div>
    </div>
    <div class="status-group">
      <div class="badge"><span id="cloud-indicator" class="dot dot-red pulse"></span><span>§°§Ò§Ý§Ñ§Ü§à</span></div>
      <div class="badge"><span id="shift-indicator" class="dot dot-yellow pulse"></span><span id="shift-text">§³§Þ§Ö§ß§Ñ: §±§â§à§Ó§Ö§â§Ü§Ñ...</span></div>
      <div class="badge"><span class="dot dot-blue"></span><span>§¡§´§°§­: ${ATOL_COM_PORT}</span></div>
    </div>
  </div>

  <div class="controls-grid">
    <div class="glass card">
      <div class="card-icon">??</div>
      <div class="card-title">§³§Ó§Ö§â§Ü§Ñ §ª§ä§à§Ô§à§Ó §³§Ò§Ö§â§Ò§Ñ§ß§Ü§Ñ</div>
      <div class="card-desc">§©§Ñ§Ü§â§í§ä§î §ã§Þ§Ö§ß§å §ß§Ñ §á§Ý§Ñ§ä§×§Ø§ß§à§Þ §ä§Ö§â§Þ§Ú§ß§Ñ§Ý§Ö:</div>
      <div class="terminal-buttons">
        <button onclick="socket.emit('trigger_sber', '1')" class="btn-gold">§´§Ö§â§Þ. 1 [F1]</button>
        <button onclick="socket.emit('trigger_sber', '2')" class="btn-gold">§´§Ö§â§Þ. 2 [F2]</button>
        <button onclick="socket.emit('trigger_sber', '3')" class="btn-gold">§´§Ö§â§Þ. 3 [F3]</button>
        <button onclick="socket.emit('trigger_sber', '4')" class="btn-gold">§´§Ö§â§Þ. 4 [F4]</button>
        <button onclick="socket.emit('trigger_sber', '5')" class="btn-gold">§´§Ö§â§Þ. 5 [F5]</button>
      </div>
    </div>

    <div class="glass card" style="cursor:pointer;" onclick="socket.emit('trigger_atol')">
      <div class="card-icon">??</div>
      <div class="card-title">§´§Ö§ã§ä§à§Ó§í§Û §¹§Ö§Ü [A]</div>
      <div class="card-desc">§±§â§à§Ó§Ö§â§Ú§ä§î §á§â§ñ§Þ§å§ð §á§Ö§é§Ñ§ä§î §¡§´§°§­</div>
      <button class="btn-gold" style="width: 100%; padding: 10px;">§¯§Ñ§á§Ö§é§Ñ§ä§Ñ§ä§î §é§Ö§Ü</button>
    </div>
  </div>

  <div class="glass console-panel">
    <div class="console-header">
      <span>?? §¬§à§ß§ã§à§Ý§î §ã§à§Ò§í§ä§Ú§Û §Ü§Ñ§ã§ã§í</span>
      <button onclick="document.getElementById('console-box').innerHTML=''" class="btn-small">§°§é§Ú§ã§ä§Ú§ä§î §Ý§à§Ô</button>
    </div>
    <div id="console-box"></div>
  </div>

  <script>
    const socket = io('http://localhost:${LOCAL_GUI_PORT}');
    const box = document.getElementById('console-box');
    const cloudIndicator = document.getElementById('cloud-indicator');
    const shiftIndicator = document.getElementById('shift-indicator');
    const shiftText = document.getElementById('shift-text');

    socket.on('agent_log', (d) => {
      const el = document.createElement('div'); el.className = 'log-line';
      el.innerHTML = \`<span class="log-time">[\${d.time}]</span><span class="\${d.level==='error'?'log-error':'log-info'}">\${d.text}</span>\`;
      box.appendChild(el); box.scrollTop = box.scrollHeight;
    });

    socket.on('cloud_status', c => document.getElementById('cloud-indicator').className = 'dot ' + (c?'dot-green':'dot-red pulse'));
    socket.on('shift_status', d => { 
      document.getElementById('shift-text').innerText = '§³§Þ§Ö§ß§Ñ: ' + d.text; 
      document.getElementById('shift-indicator').className = 'dot ' + d.dotColor; 
    });
  </script>
</body>
</html>
`;

app.get('/', (req, res) => res.send(GUI_HTML));

localIo.on('connection', (socket) => {
  socket.emit('cloud_status', cloudSocket.connected);
  socket.emit('shift_status', currentShiftStatus);
  
  socket.on('trigger_sber', (kioskId) => executeDirectSettlement(kioskId, () => {}));
  socket.on('trigger_atol', () => printTestCheck());
});

httpServer.listen(LOCAL_GUI_PORT, () => {
  console.log(`?? [GUI] §¤§â§Ñ§æ§Ú§é§Ö§ã§Ü§Ñ§ñ §á§Ñ§ß§Ö§Ý§î: http://localhost:${LOCAL_GUI_PORT}`);
  try { exec(`start http://localhost:${LOCAL_GUI_PORT}`); } catch(e) {}
});

// §¤§à§â§ñ§é§Ú§Ö §Ü§Ý§Ñ§Ó§Ú§ê§Ú (F1..F5, A)
readline.emitKeypressEvents(process.stdin);
if (process.stdin.isTTY) process.stdin.setRawMode(true);
process.stdin.on('keypress', (str, key) => {
  if (!key) return;
  if (key.ctrl && key.name === 'c') process.exit();
  
  if (key.name === 'f1') executeDirectSettlement('1', () => {});
  if (key.name === 'f2') executeDirectSettlement('2', () => {});
  if (key.name === 'f3') executeDirectSettlement('3', () => {});
  if (key.name === 'f4') executeDirectSettlement('4', () => {});
  if (key.name === 'f5') executeDirectSettlement('5', () => {});
  if (key.name === 'a') printTestCheck();
});