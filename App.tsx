
import React, { useState, useRef, useCallback } from 'react';
import type { VideoMetadata, StepState } from './types';
import { ART_STYLES } from './types';
import { generateVideoSummary, generateLocks, generateDetailedScript, generateVeoPrompts } from './services/geminiService';
import Step from './components/Step';
import { UploadIcon } from './components/icons';

const extractFrames = (
    videoElement: HTMLVideoElement,
    startTime: number,
    endTime: number,
    sceneDuration: number = 8
): Promise<string[]> => {
    return new Promise((resolve, reject) => {
        const frames: string[] = [];
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) {
            return reject(new Error("Could not create canvas context"));
        }

        const effectiveDuration = endTime - startTime;
        if (effectiveDuration <= 0) {
            return resolve([]);
        }

        const sceneCount = Math.max(1, Math.round(effectiveDuration / sceneDuration));
        let sceneIndex = 0;
        
        const processScene = () => {
            if (sceneIndex >= sceneCount) {
                videoElement.removeEventListener('seeked', onSeeked);
                videoElement.currentTime = startTime; // Reset
                resolve(frames);
                return;
            }

            const timeToSeek = startTime + (sceneIndex * sceneDuration) + (sceneDuration / 2);
            if(timeToSeek > videoElement.duration) {
                 sceneIndex++;
                 processScene();
                 return;
            }
            videoElement.currentTime = timeToSeek;
        };

        const onSeeked = () => {
            try {
                canvas.width = videoElement.videoWidth;
                canvas.height = videoElement.videoHeight;
                context.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
                const base64Data = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
                frames.push(base64Data);
                
                sceneIndex++;
                processScene(); // Process next scene
            } catch (error) {
                 videoElement.removeEventListener('seeked', onSeeked);
                 reject(error);
            }
        };

        videoElement.addEventListener('seeked', onSeeked);
        processScene(); // Start processing the first scene
    });
};


const App: React.FC = () => {
    const [videoFile, setVideoFile] = useState<File | null>(null);
    const [videoSrc, setVideoSrc] = useState<string>('');
    const [videoMetadata, setVideoMetadata] = useState<VideoMetadata | null>(null);
    const [effectiveDuration, setEffectiveDuration] = useState(0);

    const [startTime, setStartTime] = useState('');
    const [endTime, setEndTime] = useState('');
    const [timeRangeError, setTimeRangeError] = useState('');

    const [narrative, setNarrative] = useState('');
    const [selectedStyles, setSelectedStyles] = useState<string[]>([]);
    const [customStyle, setCustomStyle] = useState('');
    
    const [steps, setSteps] = useState<Record<string, StepState>>({
        '1': { status: 'pending', result: '' },
        '2': { status: 'pending', result: '' },
        '3': { status: 'pending', result: '' },
        '4': { status: 'pending', result: '' },
    });

    const [scriptInput, setScriptInput] = useState('');

    const videoRef = useRef<HTMLVideoElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const formatTime = (totalSeconds: number): string => {
        const hours = Math.floor(totalSeconds / 3600).toString().padStart(2, '0');
        const minutes = Math.floor((totalSeconds % 3600) / 60).toString().padStart(2, '0');
        const seconds = Math.floor(totalSeconds % 60).toString().padStart(2, '0');
        return `${hours}:${minutes}:${seconds}`;
    };

    const parseTimeToSeconds = (time: string): number | null => {
        const parts = time.split(':');
        if (parts.length !== 3) return null;
        const [h, m, s] = parts.map(Number);
        if (isNaN(h) || isNaN(m) || isNaN(s)) return null;
        return h * 3600 + m * 60 + s;
    };

    const handleVideoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            setVideoFile(file);
            const url = URL.createObjectURL(file);
            setVideoSrc(url);
        }
    };
    
    const onVideoMetadataLoaded = () => {
        if (videoRef.current && videoFile) {
            const { duration, videoWidth, videoHeight } = videoRef.current;
            const hasAudio = (videoRef.current.mozHasAudio ||
              Boolean(videoRef.current.webkitAudioDecodedByteCount) ||
              Boolean(videoRef.current.audioTracks && videoRef.current.audioTracks.length > 0));

            const metadata: VideoMetadata = {
                name: videoFile.name,
                duration,
                width: videoWidth,
                height: videoHeight,
                hasAudio,
            };
            setVideoMetadata(metadata);
            setEffectiveDuration(duration);
            setEndTime(formatTime(duration));
            setStartTime('00:00:00');
        }
    };

    const applyTimeRange = () => {
        if (!videoMetadata) return;
        setTimeRangeError('');
        
        const start = parseTimeToSeconds(startTime);
        const end = parseTimeToSeconds(endTime);

        if (start === null || end === null) {
            setTimeRangeError('Định dạng thời gian không hợp lệ. Vui lòng dùng HH:MM:SS.');
            return;
        }
        if (start >= end) {
            setTimeRangeError('Thời gian bắt đầu phải nhỏ hơn thời gian kết thúc.');
            return;
        }
        if (end > videoMetadata.duration) {
            setTimeRangeError(`Thời gian kết thúc không được lớn hơn thời lượng video (${formatTime(videoMetadata.duration)}).`);
            return;
        }
        
        setEffectiveDuration(end - start);
    };

    const handleStyleToggle = (style: string) => {
        setSelectedStyles(prev => 
            prev.includes(style) ? prev.filter(s => s !== style) : [...prev, style]
        );
    };

    const getFinalStyles = useCallback(() => {
        const final = [...selectedStyles];
        if (customStyle.trim()) {
            final.push(...customStyle.split(',').map(s => s.trim()));
        }
        if (final.length === 0) {
            return ["cinematic", "professional color grading"];
        }
        return final;
    }, [selectedStyles, customStyle]);
    
    const handleStartAnalysis = async (stepNumber: string) => {
        if (!videoMetadata && stepNumber === '1') return;

        setSteps(prev => ({ ...prev, [stepNumber]: { ...prev[stepNumber], status: 'loading' } }));
        
        let result = '';
        try {
            switch(stepNumber) {
                case '1':
                    if (!videoRef.current) throw new Error("Video element is not available.");
                    const startSec = parseTimeToSeconds(startTime) || 0;
                    const endSec = parseTimeToSeconds(endTime) || videoMetadata!.duration;
                    
                    const frames = await extractFrames(videoRef.current, startSec, endSec);
                    if (frames.length === 0) {
                        throw new Error("Could not extract frames from video. Check time range.");
                    }
                    result = await generateVideoSummary(videoMetadata!, effectiveDuration, narrative, getFinalStyles(), frames);
                    break;
                case '2':
                    if (steps['1'].status !== 'completed') throw new Error("Vui lòng hoàn thành Bước 1 trước.");
                    result = await generateLocks(steps['1'].result);
                    break;
                case '3':
                    if (steps['2'].status !== 'completed') throw new Error("Vui lòng hoàn thành Bước 2 trước.");
                    result = await generateDetailedScript(steps['1'].result, steps['2'].result, scriptInput);
                    break;
                case '4':
                    if (steps['3'].status !== 'completed') {
                        throw new Error("Vui lòng hoàn thành Bước 3 trước.");
                    }
                    const summaryForPrompt = steps['1'].result;
                    const locksForPrompt = steps['2'].result;
                    const scriptForPrompt = steps['3'].result;
                    
                    result = await generateVeoPrompts(scriptForPrompt, locksForPrompt, summaryForPrompt);
                    break;
            }
            if (result.startsWith("Error:")) {
                throw new Error(result.substring(7));
            }
            setSteps(prev => ({ ...prev, [stepNumber]: { status: 'completed', result } }));
        } catch(error) {
            const errorMessage = error instanceof Error ? error.message : "Đã xảy ra lỗi không xác định";
            setSteps(prev => ({ ...prev, [stepNumber]: { status: 'error', result: errorMessage } }));
        }
    };
    
    const downloadResult = (stepNumber: string) => {
        const result = steps[stepNumber]?.result;
        if (!result) return;
        const blob = new Blob([result], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `step_${stepNumber}_output.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleFileUploadForStep = (e: React.ChangeEvent<HTMLInputElement>, fileKey: string) => {
        const file = e.target.files?.[0];
        if (file && fileKey === 'scriptInput') {
            const reader = new FileReader();
            reader.onload = (event) => {
                const content = event.target?.result as string;
                setScriptInput(content);
            };
            reader.readAsText(file);
            e.target.value = ''; // Allow re-uploading the same file
        }
    };

    const FileUploader = ({ label, fileKey, onChange }: { label: string, fileKey: string, onChange: (e: React.ChangeEvent<HTMLInputElement>, key: string) => void }) => (
        <div className="mt-2">
            <label className="block text-sm font-medium text-gray-300 mb-1">{label}</label>
            <input type="file" accept=".txt" onChange={(e) => onChange(e, fileKey)}
                   className="block w-full text-sm text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-indigo-500 file:text-white hover:file:bg-indigo-600 transition" />
        </div>
    );

    const isStepDisabled = (stepNumber: string): boolean => {
      if (stepNumber === '1') return !videoMetadata;
      if (stepNumber === '2') return steps['1'].status !== 'completed';
      if (stepNumber === '3') return steps['2'].status !== 'completed';
      if (stepNumber === '4') return steps['3'].status !== 'completed';
      return true;
    };

    return (
        <div className="min-h-screen bg-gray-900 text-gray-200 p-4 sm:p-6 lg:p-8">
            <div className="max-w-7xl mx-auto">
                <header className="text-center mb-10">
                    <h1 className="text-4xl sm:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-purple-500">
                        Video → Veo Prompt Engineer
                    </h1>
                    <p className="mt-2 text-lg text-gray-400">
                        Phân tích video và tạo prompt chuyên nghiệp cho Google Veo 3.1
                    </p>
                </header>

                <main className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Left Column: Input & Options */}
                    <div className="space-y-6 bg-gray-800/50 p-6 rounded-2xl border border-gray-700">
                        <h2 className="text-2xl font-bold border-b-2 border-indigo-500 pb-2">Đầu vào & Tuỳ chọn</h2>
                        
                        {/* Video Upload */}
                        <div>
                            <input type="file" ref={fileInputRef} onChange={handleVideoUpload} accept="video/mp4,video/quicktime,video/x-matroska" className="hidden" />
                            <button onClick={() => fileInputRef.current?.click()} className="w-full flex items-center justify-center gap-3 bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-3 px-4 rounded-lg transition-colors">
                                <UploadIcon className="w-6 h-6"/> Tải video lên
                            </button>
                        </div>

                        {videoSrc && (
                            <div className="space-y-4">
                                <video ref={videoRef} src={videoSrc} onLoadedMetadata={onVideoMetadataLoaded} controls className="w-full rounded-lg bg-black" crossOrigin="anonymous"></video>
                                {videoMetadata && (
                                    <div className="text-sm bg-gray-700 p-3 rounded-lg grid grid-cols-2 gap-2">
                                        <p><strong>Tên file:</strong> {videoMetadata.name}</p>
                                        <p><strong>Thời lượng:</strong> {formatTime(videoMetadata.duration)}</p>
                                        <p><strong>Kích thước:</strong> {videoMetadata.width}x{videoMetadata.height}</p>
                                        <p><strong>Âm thanh:</strong> {videoMetadata.hasAudio ? 'Có' : 'Không'}</p>
                                    </div>
                                )}
                            </div>
                        )}

                        {videoMetadata && (
                            <>
                                {/* Time Range */}
                                <div className="space-y-2">
                                    <h3 className="font-semibold">Đặt khoảng thời gian cắt (HH:MM:SS)</h3>
                                    <div className="flex gap-2">
                                        <input type="text" value={startTime} onChange={e => setStartTime(e.target.value)} placeholder="Start" className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 focus:ring-indigo-500 focus:border-indigo-500"/>
                                        <input type="text" value={endTime} onChange={e => setEndTime(e.target.value)} placeholder="End" className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 focus:ring-indigo-500 focus:border-indigo-500"/>
                                    </div>
                                    <button onClick={applyTimeRange} className="w-full bg-gray-600 hover:bg-gray-500 text-white py-2 rounded-lg">Áp dụng phạm vi</button>
                                    {timeRangeError && <p className="text-red-400 text-sm mt-1">{timeRangeError}</p>}
                                    <p className="text-xs text-gray-400 text-center">Thời lượng phân tích hiệu dụng: {formatTime(effectiveDuration)}</p>
                                </div>

                                {/* Narrative Override */}
                                <div className="space-y-2">
                                    <h3 className="font-semibold">Cốt truyện sáng tạo (ghi đè)</h3>
                                    <textarea value={narrative} onChange={e => setNarrative(e.target.value)} placeholder="Nhập cốt truyện của bạn ở đây để định hướng phân tích của AI..." className="w-full h-24 bg-gray-700 border border-gray-600 rounded-md px-3 py-2 focus:ring-indigo-500 focus:border-indigo-500"></textarea>
                                </div>
                                
                                {/* Art Style Picker */}
                                <div className="space-y-2">
                                    <h3 className="font-semibold">Chọn phong cách nghệ thuật</h3>
                                    <div className="flex flex-wrap gap-2">
                                        {ART_STYLES.map(style => (
                                            <button key={style} onClick={() => handleStyleToggle(style)} className={`px-3 py-1 text-sm rounded-full transition-colors ${selectedStyles.includes(style) ? 'bg-indigo-500 text-white' : 'bg-gray-600 hover:bg-gray-500'}`}>
                                                {style}
                                            </button>
                                        ))}
                                    </div>
                                    <input type="text" value={customStyle} onChange={e => setCustomStyle(e.target.value)} placeholder="Thêm từ khóa phong cách tùy chỉnh, cách nhau bởi dấu phẩy..." className="mt-2 w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 focus:ring-indigo-500 focus:border-indigo-500" />
                                </div>
                            </>
                        )}
                    </div>

                    {/* Right Column: Steps */}
                    <div className="space-y-6">
                        <Step
                          stepNumber={1}
                          title="Phân tích và Tóm tắt Video"
                          description="Tự động nhận diện và mô tả chi tiết từng cảnh."
                          state={steps['1']}
                          onStart={() => handleStartAnalysis('1')}
                          onDownload={() => downloadResult('1')}
                          isDisabled={isStepDisabled('1')}
                        />
                        <Step
                          stepNumber={2}
                          title="Tạo Khóa Yếu tố Cố định (LOCKS)"
                          description="Phân tích và khóa các yếu tố cốt lõi: phong cách, nhân vật, môi trường..."
                          state={steps['2']}
                          onStart={() => handleStartAnalysis('2')}
                          onDownload={() => downloadResult('2')}
                          isDisabled={isStepDisabled('2')}
                        />
                         <Step
                          stepNumber={3}
                          title="Viết kịch bản chi tiết"
                          description="Tạo kịch bản quay phim chi tiết cho từng cảnh."
                          state={steps['3']}
                          onStart={() => handleStartAnalysis('3')}
                          onDownload={() => downloadResult('3')}
                          isDisabled={isStepDisabled('3')}
                        >
                            <FileUploader label="Tải lên thông tin đầu vào (.txt) (tùy chọn)" fileKey="scriptInput" onChange={handleFileUploadForStep} />
                        </Step>
                        <Step
                          stepNumber={4}
                          title="Viết prompt Veo 3.1 chi tiết"
                          description="Tạo prompt cuối cùng cho Veo 3.1, kết hợp tất cả dữ liệu."
                          state={steps['4']}
                          onStart={() => handleStartAnalysis('4')}
                          onDownload={() => downloadResult('4')}
                          isDisabled={isStepDisabled('4')}
                        />
                    </div>
                </main>
            </div>
        </div>
    );
};

export default App;
