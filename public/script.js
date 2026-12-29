let username = '';
let currentRoom = '';
let messagesListener = null;
let replyTo = null;

const loginScreen = document.getElementById('login-screen');
const chatScreen = document.getElementById('chat-screen');
const usernameInput = document.getElementById('username');
const roomInput = document.getElementById('room');
const passwordInput = document.getElementById('password');
const enterBtn = document.getElementById('enter-btn');
const loginError = document.getElementById('login-error');
const messagesDiv = document.getElementById('messages');
const messageInput = document.getElementById('message-input');
const sendBtn = document.getElementById('send-btn');
const attachBtn = document.getElementById('attach-btn');
const fileInput = document.getElementById('file-input');
const logoutBtn = document.getElementById('logout-btn');
const roomTitle = document.getElementById('room-title');
const onlineCount = document.getElementById('online-count');
const typingIndicator = document.getElementById('typing-indicator');
const replyBox = document.getElementById('reply-box');

function waitForFirebase() {
  return new Promise(resolve => {
    const check = () => window.firebase ? resolve(window.firebase) : setTimeout(check, 50);
    check();
  });
}

async function loadRooms() {
  const fb = await waitForFirebase();
  const snap = await fb.getDocs(fb.collection(fb.db, 'rooms'));
  const rooms = {};
  snap.forEach(d => rooms[d.id] = d.data().password);
  return rooms;
}

enterBtn.onclick = async () => {
  const name = usernameInput.value.trim() || 'مجهول';
  const room = roomInput.value.trim();
  const pass = passwordInput.value;
  const fb = await waitForFirebase();

  if (room === 'admin' && pass === fb.ADMIN_PASSWORD) {
    alert('لوحة الإدارة قيد التطوير');
    return;
  }

  const rooms = await loadRooms();
  if (!rooms[room] || rooms[room] !== pass) {
    loginError.textContent = 'خطأ في الغرفة أو كلمة السر';
    return;
  }

  username = name;
  currentRoom = room;
  localStorage.setItem('chat_user', username);
  localStorage.setItem('chat_room', currentRoom);
  localStorage.setItem('chat_in', '1');

  roomTitle.textContent = 'غرفة: ' + currentRoom;
  loginScreen.classList.add('hidden');
  chatScreen.classList.remove('hidden');
  startListening();
};

window.onload = () => {
  if (localStorage.getItem('chat_in') === '1') {
    username = localStorage.getItem('chat_user') || 'مجهول';
    currentRoom = localStorage.getItem('chat_room') || '';
    if (currentRoom) {
      roomTitle.textContent = 'غرفة: ' + currentRoom;
      loginScreen.classList.add('hidden');
      chatScreen.classList.remove('hidden');
      startListening();
    }
  }
};

logoutBtn.onclick = () => {
  localStorage.clear();
  location.reload();
};

async function startListening() {
  const fb = await waitForFirebase();
  const q = fb.query(
    fb.collection(fb.db, 'messages'),
    fb.where('room', '==', currentRoom),
    fb.orderBy('createdAt', 'asc'),
    fb.limit(100)
  );
  messagesListener = fb.onSnapshot(q, snap => {
    messagesDiv.innerHTML = '';
    snap.forEach(doc => addMessage(doc.data(), doc.id));
  });
}

function addMessage(msg, id) {
  const div = document.createElement('div');
  div.className = 'message' + (msg.username === username ? ' me' : '');
  let html = `<strong>${escapeHtml(msg.username)}</strong><br>`;
  if (msg.replyTo) html += `<div class="reply-preview">رد على: ${escapeHtml(msg.replyTo)}</div>`;
  if (msg.text) html += escapeHtml(msg.text).replace(/\n/g, '<br>');
  if (msg.fileUrl) {
    const type = msg.fileType || '';
    if (type.startsWith('image')) html += `<img src="${msg.fileUrl}">`;
    else if (type.startsWith('video')) html += `<video controls src="${msg.fileUrl}"></video>`;
    else if (type.startsWith('audio')) html += `<audio controls src="${msg.fileUrl}"></audio>`;
    else html += `<a href="${msg.fileUrl}" target="_blank">📎 ملف</a>`;
  }
  const time = msg.createdAt?.toDate ? msg.createdAt.toDate().toLocaleTimeString('ar-EG', {hour:'2-digit', minute:'2-digit'}) : '';
  html += `<div class="meta">${time}</div>`;
  if (msg.username === username) {
    html += `<button class="danger" onclick="deleteMsg('${id}')">حذف</button> `;
  }
  html += `<button onclick="setReply('${(msg.text || 'ملف').replace(/'/g, "\\'")}')">رد</button>`;
  div.innerHTML = html;
  messagesDiv.appendChild(div);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

function escapeHtml(text) {
  const d = document.createElement('div');
  d.textContent = text;
  return d.innerHTML;
}

window.deleteMsg = async (id) => {
  if (!confirm('حذف الرسالة؟')) return;
  const fb = await waitForFirebase();
  await fb.deleteDoc(fb.doc(fb.db, 'messages', id));
};

window.setReply = (text) => {
  replyTo = text;
  replyBox.textContent = 'رد على: ' + text;
  replyBox.classList.remove('hidden');
  messageInput.focus();
};

async function sendMessage(text = '', fileData = null) {
  if (!text.trim() && !fileData) return;
  const fb = await waitForFirebase();
  const msg = {
    username,
    room: currentRoom,
    text: text.trim(),
    createdAt: new Date(),
    replyTo: replyTo || null,
    fileUrl: fileData?.url || null,
    fileType: fileData?.type || null,
    fileName: fileData?.name || null
  };
  await fb.addDoc(fb.collection(fb.db, 'messages'), msg);
  messageInput.value = '';
  replyTo = null;
  replyBox.classList.add('hidden');
}

sendBtn.onclick = () => sendMessage(messageInput.value);
messageInput.onkeypress = e => { if (e.key === 'Enter') sendMessage(messageInput.value); };

let typingTimer;
messageInput.oninput = () => {
  typingIndicator.textContent = username + ' يكتب...';
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => typingIndicator.textContent = '', 1500);
};

attachBtn.onclick = () => fileInput.click();
fileInput.onchange = async () => {
  const file = fileInput.files[0];
  if (!file) return;
  const fb = await waitForFirebase();
  const fileRef = fb.ref(fb.storage, `uploads/${currentRoom}/${Date.now()}_${file.name}`);
  try {
    await fb.uploadBytes(fileRef, file);
    const url = await fb.getDownloadURL(fileRef);
    await sendMessage('', { url, type: file.type, name: file.name });
  } catch (e) {
    alert('فشل رفع الملف');
  }
  fileInput.value = '';
};

const recordBtn = document.getElementById('record-btn');
let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;

recordBtn.onclick = async () => {
  if (!isRecording) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder = new MediaRecorder(stream);
      audioChunks = [];
      mediaRecorder.ondataavailable = e => audioChunks.push(e.data);
      mediaRecorder.onstop = async () => {
        const blob = new Blob(audioChunks, { type: 'audio/webm' });
        const file = new File([blob], `voice_${Date.now()}.webm`, { type: 'audio/webm' });
        const fb = await waitForFirebase();
        const fileRef = fb.ref(fb.storage, `uploads/${currentRoom}/${file.name}`);
        await fb.uploadBytes(fileRef, file);
        const url = await fb.getDownloadURL(fileRef);
        await sendMessage('', { url, type: 'audio/webm', name: file.name });
        stream.getTracks().forEach(t => t.stop());
      };
      mediaRecorder.start();
      isRecording = true;
      recordBtn.textContent = '⏹️';
      recordBtn.style.background = '#ef4444';
    } catch (e) {
      alert('لا يمكن الوصول للمايكروفون');
    }
  } else {
    mediaRecorder.stop();
    isRecording = false;
    recordBtn.textContent = '🎤';
    recordBtn.style.background = '';
  }
};