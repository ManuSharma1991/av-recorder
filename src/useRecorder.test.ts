import { act, renderHook } from '@testing-library/react';
import { useRecorder } from './useRecorder';

// --- STABLE MOCK SETUP ---

// 1. Create the mock track objects ONCE.
const mockVideoTrack = { stop: jest.fn(), kind: 'video' };
const mockAudioTrack = { stop: jest.fn(), kind: 'audio' };

// 2. Create the mock getTracks function ONCE.
// It will always return the same array with the same track objects.
const mockGetTracks = jest.fn(() => [mockVideoTrack, mockAudioTrack]);

// 3. Create the mock stream object ONCE.
const mockStream = {
    getTracks: mockGetTracks,
};

// --- The rest of the mock setup is the same ---
const mockMediaRecorderInstance = {
    start: jest.fn(),
    stop: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    state: 'inactive',
};
const mockConstructor = jest.fn().mockImplementation(() => mockMediaRecorderInstance);
const mockMediaRecorderClass = Object.assign(mockConstructor, {
    isTypeSupported: jest.fn().mockReturnValue(true),
});

beforeAll(() => {
    global.MediaRecorder = mockMediaRecorderClass;
    Object.defineProperty(global.navigator, 'mediaDevices', {
        value: {
            // Configure it to always return our stable mockStream object
            getUserMedia: jest.fn().mockResolvedValue(mockStream),
            getDisplayMedia: jest.fn().mockResolvedValue(mockStream),
        },
        writable: true,
    });
});

beforeEach(() => {
    // Clear all the mock functions before each test
    mockVideoTrack.stop.mockClear();
    mockAudioTrack.stop.mockClear();
    mockGetTracks.mockClear();
    mockMediaRecorderClass.mockClear();
    mockMediaRecorderInstance.start.mockClear();
    mockMediaRecorderInstance.stop.mockClear();
    mockMediaRecorderInstance.addEventListener.mockClear();
    mockMediaRecorderInstance.removeEventListener.mockClear();
    (mockMediaRecorderClass.isTypeSupported as jest.Mock).mockClear();
    (navigator.mediaDevices.getUserMedia as jest.Mock).mockClear();
});

describe('useRecorder', () => {
    it('should return the initial state correctly', () => {
        const { result } = renderHook(() => useRecorder());
        expect(result.current.state).toBe('idle');
        // Change this line to use the public name 'stream'
        expect(result.current.stream).toBe(null);
        expect(result.current.mediaBlob).toBe(null);
        expect(result.current.error).toBe(null);
    });

    it('should transition to "recording" when startRecording is called', async () => {
        const { result } = renderHook(() => useRecorder());

        // The 'act' utility is crucial. It ensures that all state updates
        // from the hook are processed before we make assertions.
        await act(async () => {
            await result.current.startRecording({ mode: 'CR' });
        });

        // Assert that the state has changed
        expect(result.current.state).toBe('recording');
        // Assert that we asked for the correct media
        expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
            video: true,
            audio: true,
        });
        // Assert that a MediaRecorder instance was created
        expect(global.MediaRecorder).toHaveBeenCalled();
    });

    it('should check for mimeType support and create a recorder instance', async () => {
        const { result } = renderHook(() => useRecorder());

        await act(async () => {
            // Let's assume you've updated your hook to check mime types
            await result.current.startRecording({ mode: 'CR' });
        });

        // Assert that we checked for the correct mimetype
        expect(mockMediaRecorderClass.isTypeSupported).toHaveBeenCalledWith('video/webm;codecs=vp9');

        // Assert that a new instance was created with the correct options
        expect(mockMediaRecorderClass).toHaveBeenCalledWith(expect.any(Object), {
            mimeType: 'video/webm;codecs=vp9',
        });

        // Assert the instance methods were called
        expect(mockMediaRecorderInstance.addEventListener).toHaveBeenCalled();
        expect(mockMediaRecorderInstance.start).toHaveBeenCalled();
    });

    it('should call stop on the recorder and clean up when stopRecording is called', async () => {
        const { result } = renderHook(() => useRecorder());

        await act(async () => {
            await result.current.startRecording({ mode: 'CR' });
        });

        await act(async () => {
            result.current.stopRecording();
        });

        expect(mockMediaRecorderInstance.stop).toHaveBeenCalledTimes(1);

        // This assertion will now work because `mockVideoTrack` is the SAME object
        // that the hook received and called .stop() on.
        expect(mockVideoTrack.stop).toHaveBeenCalledTimes(1);
        expect(mockAudioTrack.stop).toHaveBeenCalledTimes(1);
    });

    it('should create a media blob when recording is stopped', async () => {
        const { result } = renderHook(() => useRecorder());

        // ARRANGE: Mock the event listeners
        // We need to capture the functions that the hook passes to addEventListener
        let onDataAvailable: (event: { data: Blob }) => void;
        let onStop: () => void;

        mockMediaRecorderInstance.addEventListener.mockImplementation((event, callback) => {
            if (event === 'dataavailable') {
                onDataAvailable = callback;
            }
            if (event === 'stop') {
                onStop = callback;
            }
        });

        // Start the recording to register the listeners
        await act(async () => {
            await result.current.startRecording({ mode: 'CR' });
        });

        // ACT: Simulate the browser's behavior
        await act(async () => {
            // 1. Simulate some data being recorded
            //    We need to create a mock BlobEvent
            const mockBlob = new Blob(['some-media-data'], { type: 'video/webm' });
            const mockBlobEvent = { data: mockBlob } as any;
            onDataAvailable(mockBlobEvent);

            // 2. Call stopRecording, which will trigger recorder.stop()
            result.current.stopRecording();

            // 3. Manually trigger the 'stop' event handler, just like the real MediaRecorder would
            onStop();
        });

        // ASSERT
        expect(result.current.state).toBe('stopped');
        expect(result.current.mediaBlob).not.toBe(null);
        expect(result.current.mediaBlob?.size).toBeGreaterThan(0);
        expect(result.current.mediaBlob?.type).toContain('video/webm');
    });
});