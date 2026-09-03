import dotenv from 'dotenv';
dotenv.config();
import { GoogleGenAI } from '@google/genai';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const app = express();
const PORT = 3000;

// Set up multer for memory storage
const upload = multer({ storage: multer.memoryStorage() });

// Lazy initialization of Gemini client
let ai: GoogleGenAI | null = null;
function getAi() {
  if (!ai) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY environment variable is required');
    }
    ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return ai;
}

import { CLASS_LIST } from './src/config';

app.post('/api/classify', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No image uploaded.' });
      return;
    }

    const aiClient = getAi();

    const imagePart = {
      inlineData: {
        mimeType: req.file.mimetype,
        data: req.file.buffer.toString('base64'),
      },
    };

    const textPart = {
      text: `You are an image classifier.
Classify the uploaded image into exactly one of the following classes:
${CLASS_LIST.join(', ')}

Rules:

Identify the primary object in the image.

Choose the single best-matching class from the list.

If no class matches confidently, set predicted_class to Unknown.

Output format (JSON only, no extra text):
{
"predicted_class": "<class_name_or_Unknown>",
"confidence": "low | medium | high",
"reasoning": "<one short sentence explaining why>"
}`,
    };

    const response = await aiClient.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: { parts: [imagePart, textPart] },
      config: {
         temperature: 0.2, // low temperature for classification
         responseMimeType: 'application/json',
      }
    });

    const resultText = response.text?.trim() || 'Unknown';
    
    let classification = 'Unknown';
    let confidence = '';
    let reasoning = '';
    
    try {
      let cleanText = resultText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      const parsed = JSON.parse(cleanText);
      
      if (parsed.predicted_class) classification = parsed.predicted_class;
      if (parsed.confidence) confidence = parsed.confidence;
      if (parsed.reasoning) reasoning = parsed.reasoning;
    } catch (e) {
      // Fallback if JSON parsing fails
      const normalizedResult = resultText.toLowerCase();
      let match = CLASS_LIST.find(c => normalizedResult.includes(c.toLowerCase()));
      if (match) classification = match;
    }
    
    // Final strict validation of the predicted class
    const finalMatch = CLASS_LIST.find(
      (c) => c.toLowerCase() === classification.toLowerCase()
    );
    
    classification = finalMatch ? finalMatch : 'Unknown';

    res.json({ result: classification, confidence, reasoning });
  } catch (error: any) {
    console.error('Classification error:', error);
    res.status(500).json({ error: error.message || 'Failed to classify image.' });
  }
});

async function startServer() {
  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
