const btnAllow = document.getElementById('btn-allow');
const btnClose = document.getElementById('btn-close');
const statusEl = document.getElementById('status');

function showStatus(msg, kind = '') {
  statusEl.textContent = msg;
  statusEl.className = `status show ${kind}`.trim();
}

async function checkExisting() {
  try {
    const res = await navigator.permissions.query({ name: 'microphone' });
    if (res.state === 'granted') {
      btnAllow.textContent = 'Microphone already enabled';
      btnAllow.disabled = true;
      btnClose.hidden = false;
      showStatus('Microphone access is granted! Click the VoiceKeep icon in your toolbar to start dictating.', 'ok');
    } else if (res.state === 'denied') {
      showStatus('Microphone is currently blocked for VoiceKeep. Click the site-settings icon in the address bar, allow Microphone, and try again.', 'err');
    }
  } catch {
    // Permissions API query optional
  }
}

async function requestMic() {
  btnAllow.disabled = true;
  btnAllow.textContent = 'Waiting for Chrome prompt…';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    btnAllow.textContent = 'Microphone enabled';
    btnClose.hidden = false;
    showStatus('All set! You can close this tab and click the VoiceKeep icon in your toolbar to dictate.', 'ok');
    setTimeout(() => {
      window.close();
    }, 1800);
  } catch (err) {
    btnAllow.disabled = false;
    btnAllow.textContent = 'Try Again';
    const name = err?.name || 'Error';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      showStatus('Permission was blocked. Check the address bar icon (Microphone → Allow) and macOS/Windows Microphone privacy settings for Chrome.', 'err');
    } else if (name === 'NotFoundError') {
      showStatus('No microphone detected on this computer. Connect a mic or headset and try again.', 'err');
    } else {
      showStatus(`Could not access microphone (${name}: ${err?.message || 'unknown error'}).`, 'err');
    }
  }
}

btnAllow.addEventListener('click', requestMic);
btnClose.addEventListener('click', () => window.close());
checkExisting();
