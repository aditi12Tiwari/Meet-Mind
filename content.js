// Google Meet Content Script - DOM Polling Architecture
console.log("Google Meet Summarizer Content Script Loaded (Polling Mode)");

let isCapturing = false;
let transcript = [];
let pollInterval = null;
let currentSpeaker = "Unknown Speaker";

chrome.storage.local.get(['isRecording', 'transcript'], (res) => {
  if (res.isRecording) {
    isCapturing = true;
    transcript = res.transcript || [];
    startPolling();
  }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "startCapture") {
    isCapturing = true;
    transcript = [];
    startPolling();
    sendResponse({ status: "started" });
  } else if (request.action === "stopCapture") {
    isCapturing = false;
    stopPolling();
    chrome.storage.local.set({ transcript });
    sendResponse({ status: "stopped", transcript });
  }
  return true;
});

function startPolling() {
  if (pollInterval) return; // already polling

  pollInterval = setInterval(() => {
    if (!isCapturing) return;
    
    // The specific class the user found, plus fallbacks
    const captionSelectors = '.adE6rb, .CNusmb, .iTTPOb, [jsname="tgaKEf"], .bhpcyd, .a4cQT, .Mmu3tf, .aavtqc, .TBMuR, [aria-live="polite"] span';
    const speakerSelectors = '.zs7s8d, .YTbUzc, .KjSrlc, .kxbkvc, [jsname="jXT2e"], .KcIKyf, img + div';

    const captionElements = document.querySelectorAll(captionSelectors);
    const speakerElements = document.querySelectorAll(speakerSelectors);

    // Update current speaker based on the most recent speaker element on screen
    if (speakerElements.length > 0) {
        const latestSpeakerNode = speakerElements[speakerElements.length - 1];
        if (latestSpeakerNode.innerText) {
             currentSpeaker = latestSpeakerNode.innerText.trim() || "Unknown Speaker";
        }
    }

    // Process all currently visible caption texts
    captionElements.forEach(node => {
        let text = (node.innerText || node.textContent || "").trim();
        
        // Clean up Google Meet UI junk text (settings buttons inside the caption box)
        const junkRegex = /language[\s\S]*?English[\s\S]*?format_size[\s\S]*?Font size[\s\S]*?circle[\s\S]*?Font colour[\s\S]*?settings[\s\S]*?Open caption settings/gi;
        text = text.replace(junkRegex, '').trim();
        
        // Strip the speaker name if it got prepended inside the text box itself
        if (text.startsWith(currentSpeaker)) {
            text = text.substring(currentSpeaker.length).trim();
        }
        
        // Flatten newlines to spaces to make deduplication perfectly reliable
        text = text.replace(/\s+/g, ' ').trim();

        if (!text) return;
        
        if (transcript.length === 0) {
            transcript.push({speaker: currentSpeaker, text: text});
            chrome.storage.local.set({ transcript });
            return;
        }

        let lastLine = transcript[transcript.length-1];
        
        // Deduplication Logic
        function getWords(str) {
            return str.replace(/[.,!?]/g, '').split(/\s+/).filter(w => w.length > 0);
        }

        const oldWords = getWords(lastLine.text);
        const newWords = getWords(text);

        if (oldWords.length === 0 || newWords.length === 0) return;

        // 1. Revision check: do they share the beginning? (Google Meet updating a sentence)
        let isRevision = false;
        const prefixLen = Math.min(oldWords.length, newWords.length, 4);
        if (prefixLen > 0) {
            let matchCount = 0;
            for(let i=0; i<prefixLen; i++) {
                if (oldWords[i].toLowerCase() === newWords[i].toLowerCase()) matchCount++;
            }
            if (matchCount === prefixLen) {
                isRevision = true;
            }
        }

        if (isRevision) {
            lastLine.text = text;
        } else {
            // 2. Scroll check: find overlap between end of old and start of new
            let overlapIndex = -1;
            const maxOverlap = Math.min(oldWords.length, newWords.length);
            for (let i = maxOverlap; i >= 2; i--) {
                let match = true;
                for (let j = 0; j < i; j++) {
                    if (oldWords[oldWords.length - i + j].toLowerCase() !== newWords[j].toLowerCase()) {
                        match = false;
                        break;
                    }
                }
                if (match) {
                    overlapIndex = i;
                    break;
                }
            }

            if (overlapIndex > 0) {
                // Strip the overlapping words from the start of the new text using Regex
                let wordsPattern = "";
                for(let k=0; k<overlapIndex; k++) {
                    wordsPattern += "\\S+\\s*";
                }
                const regex = new RegExp("^\\s*" + wordsPattern);
                const remainingText = text.replace(regex, '');
                
                if (remainingText.trim()) {
                    lastLine.text += " " + remainingText;
                }
            } else {
                // 3. Completely new
                const fullHistoryString = transcript.map(t => t.text).join(' ');
                if (fullHistoryString.includes(text)) return; // Huge repeat block

                if (lastLine.speaker === currentSpeaker) {
                    lastLine.text += " " + text;
                } else {
                    transcript.push({speaker: currentSpeaker, text: text});
                }
            }
        }
        
        chrome.storage.local.set({ transcript });
    });
    
  }, 500); // Check screen every 500ms
}

function stopPolling() {
  if (pollInterval) {
    clearInterval(pollInterval);
    pollInterval = null;
  }
}
