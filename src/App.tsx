import React, { useState, useRef } from 'react';
import { UploadCloud, Loader2, RefreshCw, AlertCircle, CheckCircle2, Box } from 'lucide-react';

import { CLASS_LIST } from './config';

export default function App() {
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isClassifying, setIsClassifying] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [confidence, setConfidence] = useState<string | null>(null);
  const [reasoning, setReasoning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // NOTE: Your Gemini API key should be added to the Settings > Secrets panel as GEMINI_API_KEY.
  // The backend server code in /server.ts securely calls the Gemini API.

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const processFile = (file: File) => {
    setResult(null);
    setConfidence(null);
    setReasoning(null);
    setError(null);

    if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
      setError('Please upload a valid JPEG or PNG image file.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('File is too large. Please upload an image under 5 MB.');
      return;
    }

    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const handleClassify = async () => {
    if (!imageFile) return;

    setIsClassifying(true);
    setResult(null);
    setConfidence(null);
    setReasoning(null);
    setError(null);

    const formData = new FormData();
    formData.append('image', imageFile);

    try {
      const response = await fetch('/api/classify', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error('API_ERROR');
      }

      setResult(data.result);
      setConfidence(data.confidence || null);
      setReasoning(data.reasoning || null);
    } catch (err: any) {
      setError('Classification failed. Please check your connection and try again.');
    } finally {
      setIsClassifying(false);
    }
  };

  const handleReset = () => {
    setImageFile(null);
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
    }
    setImagePreview(null);
    setResult(null);
    setConfidence(null);
    setReasoning(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-[#F9F7F2] flex flex-col font-sans text-[#434343] overflow-x-hidden">
      {/* Header */}
      <nav className="flex justify-between items-center px-6 lg:px-10 py-6">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-[#829178] rounded-lg flex items-center justify-center text-white shadow-sm">
            <Box className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[#2D302E]">VisionScope AI</h1>
        </div>
      </nav>

      {/* Main Content - Centered Card */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8 w-full max-w-2xl mx-auto">
        <div className="bg-white rounded-[32px] border border-[#EAE4DD] p-6 sm:p-8 md:p-10 w-full shadow-sm flex flex-col gap-8">
          
          <div className="text-center">
            <h2 className="text-2xl font-semibold text-[#2D302E] mb-2">Object Classification</h2>
            <p className="text-[#A6A29A]">Upload an image to identify objects.</p>
          </div>

          {/* Error Message */}
          {error && (
            <div className="p-4 bg-red-50 border border-red-100 rounded-2xl flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-4">
              <AlertCircle className="w-6 h-6 text-red-500 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm text-red-700 font-medium leading-relaxed">{error}</p>
              </div>
              {imagePreview && (
                <button
                  onClick={handleClassify}
                  className="mt-2 sm:mt-0 px-5 py-2 bg-white hover:bg-red-50 text-red-700 rounded-full text-sm font-semibold transition-colors border border-red-200 shadow-sm whitespace-nowrap"
                >
                  Try again
                </button>
              )}
            </div>
          )}

          {/* Upload Area OR Preview */}
          {!imagePreview ? (
            <div
              className={`border-2 border-dashed rounded-[24px] flex flex-col items-center justify-center p-8 sm:p-12 transition-colors cursor-pointer min-h-[280px] group ${
                isDragging ? 'border-[#829178] bg-[#F1EFE9]' : 'border-[#DED8D1] bg-[#FBFAF9] hover:bg-[#F4F1ED]'
              }`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept="image/jpeg, image/png"
                onChange={handleFileChange}
              />
              <div className="w-16 h-16 bg-white border border-[#EAE4DD] rounded-full flex items-center justify-center mb-6 transition-colors shadow-sm group-hover:border-[#DED8D1]">
                <UploadCloud className="w-8 h-8 text-[#829178]" />
              </div>
              <p className="text-[#2D302E] font-medium text-center text-lg mb-1">Drag & drop an image here</p>
              <p className="text-[#A6A29A] text-center">or click to upload</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-6">
              {/* Image Preview */}
              <div className="w-full bg-[#FBFAF9] border border-[#EAE4DD] rounded-[24px] p-4 flex justify-center items-center overflow-hidden">
                <img src={imagePreview} alt="Preview" className="max-w-full max-h-[320px] object-contain rounded-xl shadow-sm" />
              </div>

              {/* Classification Results */}
              {(isClassifying || result) && (
                <div className="w-full bg-[#F1EFE9] border border-[#EAE4DD] rounded-[24px] p-6 sm:p-8 flex flex-col items-center text-center">
                  <h3 className="text-xs uppercase tracking-widest text-[#829178] font-bold mb-6">Classification Result</h3>
                  
                  {isClassifying ? (
                    <div className="flex flex-col items-center py-6">
                      <Loader2 className="w-10 h-10 text-[#829178] animate-spin mb-6" />
                      <div className="text-2xl font-serif italic text-[#2D302E] animate-pulse">Analyzing image...</div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center">
                      <div className="text-4xl sm:text-5xl font-serif font-bold text-[#2D302E] mb-4 capitalize break-words px-2 leading-tight">
                         {result === 'Unknown' ? 'Unknown Object' : result}
                      </div>
                      {confidence && (
                        <div className={`mt-3 mb-4 inline-flex items-center px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                          confidence.toLowerCase() === 'high' ? 'bg-[#E3E8DF] text-[#6B705C]' :
                          confidence.toLowerCase() === 'medium' ? 'bg-[#F4EAC8] text-[#8C7A3E]' :
                          'bg-[#F0D5D5] text-[#8C4A4A]'
                        }`}>
                          Confidence: {confidence}
                        </div>
                      )}
                      {reasoning && (
                        <p className="text-[#6B705C] text-sm px-2 sm:px-6 italic mt-2">
                          "{reasoning}"
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Supported Classes */}
          {!imagePreview && (
            <div className="mt-2">
              <h3 className="text-[10px] uppercase tracking-widest text-[#A6A29A] font-bold mb-4 text-center">Detectable Classes</h3>
              <div className="flex flex-wrap justify-center gap-2">
                {CLASS_LIST.map((cls) => (
                  <span key={cls} className="px-3 py-1 bg-[#F4F1ED] border border-[#EAE4DD] rounded-full text-xs font-medium text-[#6B705C]">
                    {cls}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-2 flex flex-col sm:flex-row gap-4 w-full">
            {imagePreview && !result && !error && !isClassifying && (
              <button
                onClick={handleClassify}
                className="flex-1 min-h-[56px] py-4 px-6 bg-[#829178] text-white rounded-2xl font-semibold shadow-lg shadow-[#829178]/20 hover:bg-[#717E68] transition-colors flex justify-center items-center text-lg"
              >
                Classify Image
              </button>
            )}
            
            {imagePreview && (
              <button
                onClick={handleReset}
                disabled={isClassifying}
                className="flex-1 min-h-[56px] py-4 px-6 bg-[#F4F1ED] hover:bg-[#EAE4DD] text-[#2D302E] border border-[#EAE4DD] rounded-2xl font-semibold transition-colors disabled:opacity-50 flex justify-center items-center text-lg"
              >
                <RefreshCw className="w-5 h-5 mr-3" />
                Upload another image
              </button>
            )}
          </div>
          
        </div>
      </main>

      <footer className="px-6 py-6 text-[10px] text-[#A6A29A] flex flex-col sm:flex-row justify-center sm:justify-between items-center uppercase tracking-tighter gap-3 sm:gap-0 mt-auto bg-[#F9F7F2]">
        <span className="text-center sm:text-left">&copy; 2026 VisionScope Neural Engine</span>
        <span className="text-center sm:text-right">Model: Gemini 1.5 Flash</span>
      </footer>
    </div>
  );
}
