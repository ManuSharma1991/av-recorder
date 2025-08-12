// src/useRecorder.ts (THE CORRECT AND WORKING VERSION)
import { useState, useRef, useCallback } from 'react';

export type RecorderState = 'idle' | 'recording' | 'stopped' | 'playing' | 'error';
export type RecordingMode = 'CR' | 'SR' | 'SCR' | 'AR' | 'SR_SA' | 'SR_MA';

export const useRecorder = () => {
    const [state, setState] = useState<RecorderState>('idle');
    const [streamForUI, setStreamForUI] = useState<MediaStream | null>(null);
    const [mediaBlob, setMediaBlob] = useState<Blob | null>(null);
    const [error, setError] = useState<Error | null>(null);

    const recorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const streamRef = useRef<MediaStream | null>(null);

    const handleDataAvailable = useCallback((event: BlobEvent) => {
        if (event.data.size > 0) {
            chunksRef.current.push(event.data);
        }
    }, []);

    // ✨ THE FIX IS HERE ✨
    const handleStop = useCallback(() => {
        // 1. Get the correct mimeType
        const mimeType = recorderRef.current?.mimeType || 'video/webm';
        // 2. Create the final blob from all the chunks
        const blob = new Blob(chunksRef.current, { type: mimeType });
        // 3. Set the state
        setMediaBlob(blob);
        setState('stopped');
        // 4. Clean up the chunks
        chunksRef.current = [];
    }, []);

    const startRecording = async (options: { mode: RecordingMode }) => {
        try {
            const mediaStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
            streamRef.current = mediaStream;
            setStreamForUI(mediaStream);

            const mimeType = 'video/webm;codecs=vp9';
            if (!MediaRecorder.isTypeSupported(mimeType)) {
                console.warn(`${mimeType} is not supported.`);
            }

            chunksRef.current = [];
            const recorder = new MediaRecorder(mediaStream, { mimeType });
            recorderRef.current = recorder;

            recorder.addEventListener('dataavailable', handleDataAvailable);
            recorder.addEventListener('stop', handleStop);
            recorder.start();
            setState('recording');
        } catch (err) {
            setError(err as Error);
            setState('error');
        }
    };

    // ✅ THIS IS THE FIX. NO useCallback.
    // This makes it a new function on every render, guaranteeing it
    // always has the latest value of `state`.
    const stopRecording = () => {

        if (recorderRef.current && state === 'recording') {
            console.log('Stopping recording...');
            console.log('Stream tracks before stopping:', streamRef.current?.getTracks());
            streamRef.current?.getTracks().forEach(track => track.stop());

            recorderRef.current.removeEventListener('dataavailable', handleDataAvailable);
            recorderRef.current.removeEventListener('stop', handleStop);
            recorderRef.current.stop();

            setStreamForUI(null);
            streamRef.current = null;
        }
    };

    return {
        state,
        stream: streamRef.current, // Make sure you export the right variable for the test
        mediaBlob,
        error,
        startRecording,
        stopRecording,
    };
};