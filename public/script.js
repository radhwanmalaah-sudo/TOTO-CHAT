let username = '';
let currentRoom = '';
let messagesListener = null;
let isAdmin = false;

const loginScreen = document.getElementById('login-screen');
const chatScreen = document.getElementById('chat-screen');
const adminPanel = document.getElementById('admin-panel');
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
const backToChatBtn = document.getElementById('back-to-chat');

function waitForFirebase() {
  return new Promise((resolve) => {
    const check = () => {
      if (window.firebase) resolve(window.firebase);
      else setTimeout(check, 50);
    };
    check();
  });
}

async function loadRooms() {
  const fb = await waitForFirebase();
  const snapshot = await fb.getDocs(fb.collection(fb.db, 'rooms'));
  const rooms = {};
  snapshot.forEach(doc => {
    rooms[doc.id] = doc.data().password;
  });
  return rooms;
}

enterBtn.onclick = async () => {
  const name = usernameInput.value.trim() || 'مجهول';
  const room = roomInput.value.trim();
  const pass = passwordInput.value;
  const fb = await waitForFirebase();

  if (room === 'admin' && pass === fb.ADMIN_PASSWORD) {
    isAdmin = true;
    username = name;
    loginScreen.classList.add('hidden');
    adminPanel.style.display = 'block';
    loadAdminData();
    return;
  }

  const rooms = await loadRooms();
  if (!rooms[room] || rooms[room] !== pass) {
    loginError.textContent = 'اسم الغرفة أو كلمة السر خاطئة';
    return;
  }

  username = name;
  currentRoom = room;
  localStorage.setItem('chat_username', username);
  localStorage.setItem('chat_room', currentRoom);
  localStorage.setItem('chat_logged_in', 'true');

  roomTitle.textContent = 'غرفة: ' + currentRoom;
  loginScreen.classList.add('hidden');
  chatScreen.classList.remove('hidden');
  messageInput.focus();
  startListening();
};

window.addEventListener('load', async () => {
  if (localStorage.getItem('chat_logged_in') === 'true') {
    username = localStorage.getItem('chat_username') || 'مجهول';
    currentRoom = localStorage.getItem('chat_room') || '';
    if (currentRoom) {
      roomTitle.textContent = 'غرفة: ' + currentRoom;
      loginScreen.classList.add('hidden');
      chatScreen.classList.remove('hidden');
      startListening();
    }
  }
});

logoutBtn.onclick = () => {
  localStorage.clear();
  if (messagesListener) messagesListener();
  location.reload();
};

backToChatBtn.onclick = () => {
  adminPanel.style.display = 'none';
  loginScreen.classList.remove('hidden');
};

async function startListening() {
  const fb = await waitForFirebase();
  const q = fb.query(
    fb.collection(fb.db, 'messages'),
    fb.where('room', '==', currentRoom),
    fb.orderBy('createdAt', 'asc'),
    fb.limit(100)
  );

  messagesListener = fb.onSnapshot(q, (snapshot) => {
    messagesDiv.innerHTML = '';
    snapshot.forEach((doc) => {
      addMessage(doc.data(), doc.id);
    });
  });
}

function addMessage(msg, id) {
  const div = document.createElement('div');
  div.className = 'message' + (msg.username === username ? ' me' : '');
  div.dataset.id = id;

  let content = `<strong>${escapeHtml(msg.username)}</strong><br>`;
  if (msg.text) content += escapeHtml(msg.text).replace(/\n/g, '<br>');

  if (msg.fileUrl) {
    const type = msg.fileType || '';
    if (type.startsWith('image/')) {
      content += `<img src="${msg.fileUrl}" alt="صورة">`;
    } else if (type.startsWith('video/')) {
      content += `<video controls src="${msg.fileUrl}"></video>`;
    } else if (type.startsWith('audio/')) {
      content += `<audio controls src="${msg.fileUrl}"></audio>`;
    } else {
      content += `<a class="file-link" href="${msg.fileUrl}" target="_blank">📎 ${escapeHtml(msg.fileName || 'ملف')}</a>`;
    }
  }

  const time = msg.createdAt?.toDate ? msg.createdAt.toDate().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '';
  content += `<div class="meta">${time}</div>`;
  div.innerHTML = content;
  messagesDiv.appendChild(div);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

async function sendMessage(text = '', fileData = null) {
  if (!text && !fileData) return;
  const fb = await waitForFirebase();

  const msg = {
    username,
    room: currentRoom,
    text: text.trim(),
    createdAt: new Date(),
    fileUrl: fileData?.url || null,
    fileType: fileData?.type || null,
    fileName: fileData?.name || null
  };

  await fb.addDoc(fb.collection(fb.db, 'messages'), msg);
  messageInput.value = '';
}

sendBtn.onclick = () => sendMessage(messageInput.value);
messageInput.onkeypress = (e) => { if (e.key === 'Enter') sendMessage(messageInput.value); };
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
  } catch (e) { alert('فشل رفع الملف'); }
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
      mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
        const file = new File([audioBlob], `voice_${Date.now()}.webm`, { type: 'audio/webm' });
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
    } catch (e) { alert('لا يمكن الوصول للمايك'); }
  } else {
    mediaRecorder.stop();
    isRecording = false;
    recordBtn.textContent = '🎤';
    recordBtn.style.background = '';
  }
};

async function loadAdminData() {
  const fb = await waitForFirebase();

  const roomsSnap = await fb.getDocs(fb.collection(fb.db, 'rooms'));
  const roomsList = document.getElementById('rooms-list');
  roomsList.innerHTML = '';
  roomsSnap.forEach(docSnap => {
    const div = document.createElement('div');
    div.className = 'admin-item';
    div.innerHTML = `<span>${docSnap.id}</span> <button class="danger" data-room="${docSnap.id}">حذف</button>`;
    roomsList.appendChild(div);
  });

  const msgSnap = await fb.getDocs(fb.query(fb.collection(fb.db, 'messages'), fb.orderBy('createdAt', 'desc'), fb.limit(50)));
  const msgList = document.getElementById('admin-messages');
  msgList.innerHTML = '';
  msgSnap.forEach(docSnap => {
    const data = docSnap.data();
    const div = document.createElement('div');
    div.className = 'admin-item';
    div.innerHTML = `<span>${data.username}: ${data.text || '[ملف]'} (${data.room})</span> <button class="danger" data-msg="${docSnap.id}">حذف</button>`;
    msgList.appendChild(div);
  });

  try {
    const filesList = document.getElementById('admin-files');
    filesList.innerHTML = 'جاري التحميل...';
    const listRef = fb.ref(fb.storage, 'uploads');
    const res = await fb.listAll(listRef);
    filesList.innerHTML = '';
    for (const folder of res.prefixes) {
      const folderRes = await fb.listAll(folder);
      for (const item of folderRes.items) {
        const div = document.createElement('div');
        div.className = 'admin-item';
        div.innerHTML = `<span>${item.name}</span> <button class="danger" data-file="${item.fullPath}">حذف</button>`;
        filesList.appendChild(div);
      }
    }
  } catch (e) {
    document.getElementById('admin-files').innerHTML = 'لا توجد ملفات أو خطأ في الصلاحيات';
  }

  document.querySelectorAll('[data-room]').forEach(btn => {
    btn.onclick = async () => {
      await fb.deleteDoc(fb.doc(fb.db, 'rooms', btn.dataset.room));
      loadAdminData();
    };
  });
  document.querySelectorAll('[data-msg]').forEach(btn => {
    btn.onclick = async () => {
      await fb.deleteDoc(fb.doc(fb.db, 'messages', btn.dataset.msg));
      loadAdminData();
    };
  });
  document.querySelectorAll('[data-file]').forEach(btn => {
    btn.onclick = async () => {
      await fb.deleteObject(fb.ref(fb.storage, btn.dataset.file));
      loadAdminData();
    };
  });
}

document.getElementById('add-room-btn').onclick = async () => {
  const name = document.getElementById('new-room-name').value.trim();
  const pass = document.getElementById('new-room-pass').value.trim();
  if (!name || !pass) return alert('أدخل الاسم وكلمة السر');
  const fb = await waitForFirebase();
  await fb.setDoc(fb.doc(fb.db, 'rooms', name), { password: pass });
  document.getElementById('new-room-name').value = '';
  document.getElementById('new-room-pass').value = '';
  loadAdminData();
};
