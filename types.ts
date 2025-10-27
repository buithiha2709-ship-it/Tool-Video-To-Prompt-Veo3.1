
export interface VideoMetadata {
  name: string;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export type StepStatus = 'pending' | 'loading' | 'completed' | 'error';

export interface StepState {
  status: StepStatus;
  result: string;
}

export const ART_STYLES = [
  "Cinematic",
  "Photorealistic",
  "Documentary",
  "Stylized",
  "Anime",
  "Rural-Life Naturalism",
  "Action-Trailer",
];
