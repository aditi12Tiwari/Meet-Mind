// Background Service Worker

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "summarize") {
    handleSummarize(request.text, request.apiKey)
      .then(summary => sendResponse({ summary }))
      .catch(error => sendResponse({ error: error.message }));
    return true; // Keep the message channel open for async response
  }
});

async function handleSummarize(text, apiKey) {
  // Dynamically fetch available models to prevent "Not Found" errors
  let modelName = 'gemini-1.5-flash';
  try {
      const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
      const listData = await listRes.json();
      if (listData.models) {
          const validModels = listData.models.filter(m => m.supportedGenerationMethods && m.supportedGenerationMethods.includes('generateContent'));
          
          // Prefer 1.5-flash, then any flash, then pro
          const bestModel = validModels.find(m => m.name.includes('1.5-flash')) || 
                            validModels.find(m => m.name.includes('flash')) || 
                            validModels.find(m => m.name.includes('pro')) || 
                            validModels[0];
                            
          if (bestModel) {
              // The name comes back as "models/gemini-xxx"
              modelName = bestModel.name.replace('models/', '');
          }
      }
  } catch(e) {
      console.log("Auto-discovery failed, using default model.");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
  
  const prompt = `You are an AI meeting assistant. Below is a transcript of a meeting. Please provide a clear, formatted summary of the meeting, including: 
1. Key Discussion Points
2. Decisions Made
3. Action Items

Transcript:
${text}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      contents: [{
        parts: [{ text: prompt }]
      }]
    })
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error?.message || 'Failed to fetch summary from Gemini API');
  }

  const data = await response.json();
  if (data.candidates && data.candidates.length > 0) {
    return data.candidates[0].content.parts[0].text;
  } else {
    throw new Error('Unexpected response format from API');
  }
}
