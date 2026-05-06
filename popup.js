document.addEventListener('DOMContentLoaded', () => {
  const mainView = document.getElementById('mainView');
  const settingsView = document.getElementById('settingsView');
  const historyView = document.getElementById('historyView');
  const historyContainer = document.getElementById('historyContainer');
  
  const settingsBtn = document.getElementById('settingsBtn');
  const historyBtn = document.getElementById('historyBtn');
  const backBtn = document.getElementById('backBtn');
  const historyBackBtn = document.getElementById('historyBackBtn');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');
  const apiKeyInput = document.getElementById('apiKey');

  const startBtn = document.getElementById('startBtn');
  const stopBtn = document.getElementById('stopBtn');
  const summarizeBtn = document.getElementById('summarizeBtn');
  const copyTranscriptBtn = document.getElementById('copyTranscriptBtn');
  const downloadTranscriptBtn = document.getElementById('downloadTranscriptBtn');
  const statusText = document.getElementById('statusText');
  const recordingIndicator = document.getElementById('recordingIndicator');
  
  const transcriptPreviewArea = document.getElementById('transcriptPreviewArea');
  const summaryArea = document.getElementById('summaryArea');
  const summaryContent = document.getElementById('summaryContent');

  let isRecording = false;

  // Load Settings
  chrome.storage.local.get(['geminiApiKey', 'isRecording', 'currentSummary'], (result) => {
    if (result.geminiApiKey) apiKeyInput.value = result.geminiApiKey;
    if (result.isRecording) {
      setRecordingState(true);
    }
    if (result.currentSummary) {
      summaryArea.classList.remove('hidden');
      summaryContent.textContent = result.currentSummary;
    }
    checkTranscriptStatus();
  });

  // View toggling
  settingsBtn.addEventListener('click', () => {
    mainView.classList.add('hidden');
    historyView.classList.add('hidden');
    settingsView.classList.remove('hidden');
  });

  backBtn.addEventListener('click', () => {
    settingsView.classList.add('hidden');
    mainView.classList.remove('hidden');
  });

  historyBtn.addEventListener('click', () => {
    mainView.classList.add('hidden');
    settingsView.classList.add('hidden');
    historyView.classList.remove('hidden');
    renderHistory();
  });

  historyBackBtn.addEventListener('click', () => {
    historyView.classList.add('hidden');
    mainView.classList.remove('hidden');
  });

  function renderHistory() {
    chrome.storage.local.get(['savedSummaries'], (result) => {
      const summaries = result.savedSummaries || [];
      historyContainer.innerHTML = '';
      if (summaries.length === 0) {
        historyContainer.innerHTML = '<p>No saved summaries yet.</p>';
        return;
      }
      // Show newest first
      summaries.slice().reverse().forEach(item => {
        const div = document.createElement('div');
        div.className = 'history-item';
        const dateEl = document.createElement('div');
        dateEl.className = 'history-date';
        dateEl.textContent = new Date(item.timestamp).toLocaleString();
        const textEl = document.createElement('div');
        textEl.className = 'history-summary';
        textEl.textContent = item.summary;
        div.appendChild(dateEl);
        div.appendChild(textEl);
        historyContainer.appendChild(div);
      });
    });
  }

  clearHistoryBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to clear all saved summaries?')) {
      chrome.storage.local.set({ savedSummaries: [] }, () => {
        renderHistory();
      });
    }
  });

  saveSettingsBtn.addEventListener('click', () => {
    chrome.storage.local.set({ geminiApiKey: apiKeyInput.value }, () => {
      saveSettingsBtn.textContent = 'Saved!';
      setTimeout(() => { saveSettingsBtn.textContent = 'Save'; }, 1500);
    });
  });

  function setRecordingState(recording) {
    isRecording = recording;
    if (recording) {
      startBtn.classList.add('hidden');
      stopBtn.classList.remove('hidden');
      recordingIndicator.classList.add('recording');
      statusText.textContent = 'Capturing Transcript...';
      transcriptPreviewArea.classList.add('hidden');
      summarizeBtn.classList.add('hidden');
      summaryArea.classList.add('hidden');
    } else {
      startBtn.classList.remove('hidden');
      stopBtn.classList.add('hidden');
      recordingIndicator.classList.remove('recording');
      statusText.textContent = 'Capture Stopped';
    }
  }

  function checkTranscriptStatus() {
    chrome.storage.local.get(['transcript'], (res) => {
      if (!isRecording) {
        if (res.transcript && res.transcript.length > 0) {
          transcriptPreviewArea.classList.remove('hidden');
          summarizeBtn.classList.remove('hidden');
          statusText.textContent = `Captured ${res.transcript.length} lines.`;
        } else {
          statusText.textContent = 'No transcript captured. Ensure CC is ON in Meet.';
          transcriptPreviewArea.classList.add('hidden');
          summarizeBtn.classList.add('hidden');
        }
      }
    });
  }

  // Start Capture
  startBtn.addEventListener('click', async () => {
    // Send message to active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    if (!tab || !tab.url.includes("meet.google.com")) {
      statusText.textContent = "Error: Please open Google Meet and try again.";
      return;
    }
    
    chrome.tabs.sendMessage(tab.id, { action: "startCapture" }, (response) => {
      if (chrome.runtime.lastError) {
         statusText.textContent = "Error: Please reload the Meet tab.";
         console.error(chrome.runtime.lastError);
      } else if (response && response.status === "started") {
        setRecordingState(true);
        chrome.storage.local.set({ isRecording: true, transcript: [], currentSummary: '' });
      }
    });
  });

  // Stop Capture
  stopBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url.includes("meet.google.com")) {
      chrome.tabs.sendMessage(tab.id, { action: "stopCapture" }, (response) => {
        setRecordingState(false);
        chrome.storage.local.set({ isRecording: false });
        checkTranscriptStatus();
      });
    } else {
      setRecordingState(false);
      chrome.storage.local.set({ isRecording: false });
    }
  });

  // Copy Transcript
  copyTranscriptBtn.addEventListener('click', () => {
    chrome.storage.local.get(['transcript'], (res) => {
      if (res.transcript) {
        const textToCopy = res.transcript.map(t => `${t.speaker}: ${t.text}`).join('\n');
        navigator.clipboard.writeText(textToCopy).then(() => {
          copyTranscriptBtn.textContent = 'Copied!';
          setTimeout(() => copyTranscriptBtn.textContent = 'Copy', 2000);
        });
      }
    });
  });

  // Download Transcript
  downloadTranscriptBtn.addEventListener('click', () => {
    chrome.storage.local.get(['transcript'], (res) => {
      if (res.transcript && res.transcript.length > 0) {
        const textToDownload = res.transcript.map(t => `${t.speaker}: ${t.text}`).join('\n');
        const blob = new Blob([textToDownload], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const dateStr = new Date().toISOString().slice(0, 10);
        a.download = `meeting_transcript_${dateStr}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    });
  });

  // Summarize
  summarizeBtn.addEventListener('click', () => {
    chrome.storage.local.get(['geminiApiKey', 'transcript'], (res) => {
      if (!res.geminiApiKey) {
        settingsBtn.click();
        return;
      }
      
      const transcriptText = res.transcript.map(t => `${t.speaker}: ${t.text}`).join('\n');
      if (!transcriptText) return;

      summarizeBtn.textContent = 'Summarizing...';
      summarizeBtn.disabled = true;
      summaryArea.classList.remove('hidden');
      summaryContent.textContent = "Generating summary, please wait...";

      chrome.runtime.sendMessage({
        action: 'summarize',
        text: transcriptText,
        apiKey: res.geminiApiKey
      }, (response) => {
        summarizeBtn.textContent = 'Summarize Meeting';
        summarizeBtn.disabled = false;
        
        if (chrome.runtime.lastError) {
          summaryContent.textContent = `Error: ${chrome.runtime.lastError.message || 'Could not connect to background script.'}`;
          return;
        }
        
        if (!response) {
          summaryContent.textContent = 'Error: Received empty response from background script.';
          return;
        }
        
        if (response.error) {
          summaryContent.textContent = `Error: ${response.error}`;
        } else {
          summaryContent.textContent = response.summary;
          chrome.storage.local.set({ currentSummary: response.summary });
          
          // Save to history
          chrome.storage.local.get(['savedSummaries'], (resObj) => {
            const summaries = resObj.savedSummaries || [];
            summaries.push({
              timestamp: Date.now(),
              summary: response.summary
            });
            chrome.storage.local.set({ savedSummaries: summaries });
          });
        }
      });
    });
  });
});
