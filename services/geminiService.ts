import { GoogleGenAI, Part } from "@google/genai";
import type { VideoMetadata } from '../types';

const API_KEY = process.env.API_KEY;

if (!API_KEY) {
  // This is a fallback for development. In the target environment, the key is expected to be present.
  console.warn("API_KEY environment variable not set. Using a placeholder. API calls will fail.");
}

const ai = new GoogleGenAI({ apiKey: API_KEY || "YOUR_API_KEY_HERE" });

const generateContent = async (prompt: string, frames?: string[]): Promise<string> => {
    try {
        const model = 'gemini-2.5-pro';
        let contents;

        if (frames && frames.length > 0) {
            const imageParts: Part[] = frames.map(frameData => ({
                inlineData: {
                    mimeType: 'image/jpeg',
                    data: frameData,
                }
            }));
            contents = { parts: [{ text: prompt }, ...imageParts] };
        } else {
            contents = prompt;
        }

        const response = await ai.models.generateContent({
            model,
            contents,
        });
        return response.text;
    } catch (error) {
        console.error("Gemini API call failed:", error);
        if (error instanceof Error) {
            return `Error: ${error.message}`;
        }
        return "An unknown error occurred during the API call.";
    }
};

export const generateVideoSummary = async (
    metadata: VideoMetadata,
    effectiveDuration: number,
    narrative: string,
    styles: string[],
    frames: string[]
): Promise<string> => {
    const sceneCount = Math.round(effectiveDuration / 8);
    const prompt = `
      You are a video analysis expert. A user has provided a sequence of frames from a video, along with metadata.
      - Metadata: ${JSON.stringify(metadata)}
      - Effective Duration for Analysis: ${effectiveDuration.toFixed(2)} seconds
      - Estimated Scene Count (at 8s/scene): ${sceneCount}
      - Selected Art Styles: ${styles.join(", ")}
      - Creative Narrative Override: ${narrative || "None provided. Analyze based on the visual content of the frames and typical actions for the styles."}

      Your task is to analyze the provided video frames and generate a detailed summary for each of the ${sceneCount} scenes.
      Each scene description must be 1300-1500 characters and analyze: Characters, Setting, Actions, and Sound (infer sound from visual cues).
      The output must be in VIETNAMESE and strictly follow this format for each scene:
      Cảnh {Số cảnh}, Timecode: ▶ {HH:MM:SS bắt đầu} → {HH:MM:SS kết thúc}, Mô tả sự kiện: [Your detailed 1300-1500 character description here]

      Base your analysis on the sequence of frames provided. Start with Cảnh 1. Do not add any introduction or conclusion, only the scene descriptions.
    `;
    return generateContent(prompt, frames);
};

export const generateLocks = async (videoSummary: string): Promise<string> => {
    const prompt = `
        Based on the following detailed video scene summary, extract and define a set of consistent LOCKS for a video production.
        The output must be in VIETNAMESE. For each LOCK, provide a detailed, descriptive definition based on the themes in the summary.
        
        Video Summary:
        ---
        ${videoSummary}
        ---

        Generate the output in this exact format, with no extra text before or after:
        STYLE_LOCK: [Mô tả phong cách phim, ví dụ: Hollywood action, cinematic realism, or rural documentary tone]
        CAMERA_LOCK: [Mô tả chuyển động, vị trí, zoom, drone, tracking...]
        COLOR_LOCK: [Mô tả bảng màu, ví dụ: orange-blue contrast, earth tone for wounds]
        LIGHTING_LOCK: [Mô tả nguồn sáng, hướng, thời điểm, ví dụ: sunset warm lighting, soft overcast daylight]
        AUDIO_LOCK: [Mô tả thiết kế âm thanh, ví dụ: no background music, only environmental sounds or dialogue]
        ENVIRONMENT_LOCK: [Mô tả bối cảnh chính – thành phố, rừng, bờ biển…]
        CHARACTER_LOCK: [Mô tả chi tiết ngoại hình, quần áo, hành vi của TẤT CẢ các nhân vật chính.]
        PROP_LOCK: [Mô tả đạo cụ quan trọng như xe, súng, balo, điện thoại…]
        VFX_PRACTICAL_LOCK: [Mô tả hiệu ứng thực tế như khói, bụi, tia lửa, nước bắn, v.v.]
        EMOTIONAL & BEHAVIORAL LOCK: [Mô tả từ khóa tính cách, tâm trạng, cử chỉ, giọng điệu đặc trưng.]
    `;
    return generateContent(prompt);
};

export const generateDetailedScript = async (videoSummary: string, locks: string, scriptInput: string): Promise<string> => {
    const prompt = `
        You are a professional screenwriter. Your task is to create a detailed shooting script.
        You are given a scene-by-scene summary, a set of production LOCKS, and additional input from the director.
        The output must be in VIETNAMESE and follow the specified structure PRECISELY for each scene.

        Director's Input:
        ---
        ${scriptInput || "No additional input provided. Proceed based on the summary and locks."}
        ---

        Production LOCKS:
        ---
        ${locks}
        ---

        Scene Summary:
        ---
        ${videoSummary}
        ---

        Now, generate the full script. Start with the introduction and follow the structure for every single scene identified in the summary.
        The timeline for each scene is 8 seconds.
    `;
    return generateContent(prompt);
};

export const generateVeoPrompts = async (script: string, locks: string, summary: string): Promise<string> => {
    const prompt = `
        You are a world-class Video→Prompt Engineer, specializing in creating hyper-detailed, consistent prompts for Google's Veo 3.1 model.
        Your task is to convert a detailed shooting script and a set of production LOCKS into a series of Veo prompts.

        **CRITICAL INSTRUCTIONS - YOU MUST FOLLOW THESE EXACTLY:**

        1.  **SOURCE MATERIALS:** You will use the provided PRODUCTION LOCKS and DETAILED SCRIPT. The LOCKS and SCRIPT are your primary sources.

        2.  **MANDATORY STRUCTURE:** For **EVERY SINGLE SCENE**, you must generate a prompt that includes all the following components in order. Fill in each section based on the script and locks.

            **PROMPT STRUCTURE FOR EACH SCENE (to be combined into a single line):**
            - "Write a cinematic 4K 16:9 short film scene for AI VEO 3."
            - "LOCKED CHARACTERS: [Based on CHARACTER_LOCK, provide an extremely detailed description for each character in the scene: body shape, height, notable features, face shape, clothing, behavior, name, nationality, species, age, gender, appearance, costume, fabric texture, colors, gestures, movement, fur color, hair color, accessories, skin tone, etc. This must be verbatim from the LOCKS.]"
            - "STYLE & TECHNICAL LOCKS: [Based on STYLE_LOCK, CAMERA_LOCK, COLOR_LOCK, LIGHTING_LOCK etc., state the fixed rules for aspects like blood color, sound design, camera style, lighting, color tone.]"
            - "CAMERA_START: [Describe the opening of the scene: camera angle, movement, camera position, lighting, and overall atmosphere.]"
            - "ACTION: [Describe the main action occurring in the scene as detailed in the script. Include any dialogue with specific voice/tone instructions.]"
            - "REACTION: [Describe the reactions of characters, animals, or the environment.]"
            - "DETAILS: [Add secondary details that enhance realism: dust, smoke, light, background sounds, background motion, etc.]"
            - "CAMERA_FOCUS: [Describe focus shifts or changes in perspective, such as rack focus, pan, or zoom.]"
            - "SOUND: [List the main sounds, specifying natural sounds only (e.g., "No background music, only...").]"
            - "EXPRESSION: [Describe the facial expressions and emotions of the main characters.]"
            - "SCENE_ACTION: [Summarize the final action of the scene, creating a transition to the next scene.]"
            - "Last Frame: [Describe the final frame of the scene – always a static image point.]"

        3.  **LOCKS ARE LAW:** Every prompt MUST fully and accurately incorporate the details from the PRODUCTION LOCKS. CHARACTER_LOCK descriptions must be used verbatim and in extreme detail as specified in the template. Consistency is the highest priority.

        4.  **SCRIPT IS LAW:** Each section of the template must be filled using the information from the corresponding scene in the DETAILED SCRIPT.

        5.  **OUTPUT FORMATTING (ABSOLUTELY CRITICAL):**
            - The entire output must be in ENGLISH.
            - Generate one complete prompt for each scene by combining all the structure components from instruction #2.
            - **Each complete prompt for a single scene MUST be a single, unbroken line of text. DO NOT use any newlines or line breaks within a single prompt. The entire text for one scene must be on one line.**
            - Each single-line prompt must be prefixed with its scene number and a period (e.g., "1. Write a cinematic 4K... Last Frame: ...").
            - There must be NO empty lines between the numbered prompts.
            - The final output must ONLY contain the numbered list of prompts. No introduction, no conclusion, no explanations.

        6.  **COMPLETENESS:** You must generate a prompt for every single scene described in the script. The total number of prompts must equal the total number of scenes.

        **SOURCE MATERIALS:**

        **1. PRODUCTION LOCKS (Apply these to EVERY prompt):**
        ---
        ${locks}
        ---

        **2. DETAILED SCRIPT (Follow this for scene-by-scene action):**
        ---
        ${script}
        ---
        
        **3. VIDEO SUMMARY (For context):**
        ---
        ${summary}
        ---

        Now, generate the complete, numbered list of Veo 3.1 prompts as single, unbroken lines of text, based on these strict instructions.
    `;
    return generateContent(prompt);
};