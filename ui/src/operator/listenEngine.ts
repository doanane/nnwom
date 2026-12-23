// The microphone. Several things happen at once:
//  - singing is turned into words, either by Whisper on this laptop (sent in
//    short pieces) or by the browser's speech recognition;
//  - a level meter shows whether any sound is arriving;
//  - with an AudD token, a short clip is sent to recognise a recording.

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: { isFinal: boolean; [i: number]: { transcript: string } }[] & { length: number } }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
const SPEECH = ((window as unknown as { SpeechRecognition?: new () => Recognition }).SpeechRecognition ??
  (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition) as (new () => Recognition) | undefined;
const LISTEN_FOR = 60_000;
const SEGMENT = 5000; // sound sent to Whisper at a time
const CLIP_FOR = 12_000;
const PRINT_FOR = 5_000; // a piece of sound the church's recordings are compared with
const QUIET = 0.002; // below this the microphone is picking up nothing
const FAINT = 0.012; // below this, words are hard to make out
const QUIET_AFTER = 4000; // silence this long is worth a warning
// These filters are made for phone calls and spoil music.
const UNFILTERED = { echoCancellation: false, noiseSuppression: false };
const LANGUAGES = ["en-GH", "en-US"]; // the second if the first is unknown

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it in Windows Settings > Privacy > Microphone, or click the lock icon at the top of the window.",
  "service-not-allowed": "This browser does not allow speech recognition. Use Chrome.",
  "audio-capture": "No microphone was found.",
  busy: "This microphone could not be opened. Choose another one.",
  network: "Chrome's speech engine needs the internet. Check the connection.",
};

/** The microphones plugged into this laptop. */
export async function microphones(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter(
    (device) =>
      device.kind === "audioinput" &&
      device.label &&
      !["default", "communications"].includes(device.deviceId),
  );
}

function release(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

/** Open the microphone called `wanted`, or Windows' usual one if it is not there. */
async function openStream(wanted: string | undefined): Promise<MediaStream> {
  const open = (extra?: MediaTrackConstraints) =>
    navigator.mediaDevices.getUserMedia({ audio: { ...UNFILTERED, ...extra } });
  const find = async () => (await microphones()).find((d) => d.label === wanted);
  const exactly = (device: MediaDeviceInfo) => open({ deviceId: { exact: device.deviceId } });

  let device = wanted ? await find() : undefined;
  if (device) return exactly(device);
  const usual = await open();
  // Names stay hidden until a microphone has been allowed once.
  device = wanted ? await find() : undefined;
  if (!device) return usual;
  release(usual);
  return exactly(device);
}

/**
 * Start listening with `engine` "whisper" or "browser".
 *  transcribe(wav) -> words (used by Whisper)
 *  onWords(allWordsSoFar, isFinal), onClip(wav) when `clip` is true,
 *  fallback (true: if browser speech fails, carry on with Whisper),
 *  onEngine(name) when the engine changes,
 *  mic (the microphone to use by name, "" for the one Windows uses),
 *  onMic(name), onLevel(0..1), onQuiet(isSilent), onProblem(message),
 *  onUnclear(isFaint) when a piece of sound held no words,
 *  duration (how long to listen; one minute if not given),
 *  onStopping(stillWorking) when recording ends, then onStop({ sound }) when
 *  everything has been dealt with (sound is false if the microphone was silent).
 * Returns a function that stops listening.
 */
export type ListenOptions = {
  engine: "whisper" | "browser";
  /** Words the recogniser should prefer, such as the names of the books of the Bible. */
  hints?: string[];
  clip?: boolean;
  fallback?: boolean;
  mic?: string;
  duration?: number;
  transcribe: (wav: Blob) => Promise<string>;
  onWords: (words: string, final: boolean) => void;
  onClip?: (wav: Blob) => Promise<void> | void;
  onPrint?: (wav: Blob) => Promise<boolean> | boolean;
  onEngine?: (name: string) => void;
  onMic: (name: string) => void;
  onLevel: (level: number) => void;
  onQuiet: (silent: boolean) => void;
  onProblem: (message: string) => void;
  onUnclear: (faint: boolean) => void;
  onStopping: (stillWorking: boolean) => void;
  onStop: (result: { sound: boolean | null }) => void;
};

export function listen(options: ListenOptions): () => void {
  const { clip, transcribe, onWords, onClip, onMic, onLevel } = options;
  const engine = options.engine;
  // With `fallback`, Whisper listens too, in case browser speech says nothing.
  const alsoWhisper = engine === "browser" && options.fallback;
  const browserHeard: string[] = [];
  const whisperHeard: string[] = [];
  /** Words so far: browser speech is the better of the two when it has any. */
  function emit(unfinished = "", final = true) {
    const browser = `${browserHeard.join(" ")} ${unfinished}`.trim();
    onWords(browser || whisperHeard.join(" "), final);
  }
  const { mic, onQuiet, onUnclear, onProblem, onStopping, onStop } = options;
  let stopped = false;
  let finished = false;
  let pending = 0; // recordings not yet dealt with
  let recognition: Recognition | null = null;
  let closeMic = () => {};
  let loudest: number | null = null;
  let peak = 0; // loudest moment of the current piece
  let language = 0;
  let whisperFailed = false;
  let chain = Promise.resolve(); // keeps the words in order
  const recorders = new Set<MediaRecorder>();
  const timer = setTimeout(() => stop(), options.duration ?? LISTEN_FOR);

  function finish() {
    if (!stopped || pending || finished) return;
    finished = true;
    onStop({ sound: loudest === null ? null : loudest > QUIET });
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    recognition?.stop();
    for (const recorder of recorders) {
      if (recorder.state === "recording") recorder.stop();
    }
    closeMic();
    onStopping(pending > 0);
    finish();
  }

  /** Record for `time`, then hand the sound to `use`. */
  function record(stream: MediaStream, time: number, use: (sound: Blob, loudest: number, time: number) => Promise<void> | void, whenStopped: () => void = () => {}) {
    const pieces: Blob[] = [];
    const recorder = new MediaRecorder(stream);
    const started = Date.now();
    pending += 1;
    recorders.add(recorder);
    recorder.ondataavailable = (event) => pieces.push(event.data);
    recorder.onstop = async () => {
      recorders.delete(recorder);
      const loudestHere = peak;
      whenStopped();
      try {
        await use(
          new Blob(pieces, { type: recorder.mimeType }),
          loudestHere,
          Date.now() - started,
        );
      } catch (error) {
        onProblem((error as Error).message || "The sound could not be prepared.");
      }
      pending -= 1;
      finish();
    };
    recorder.start();
    setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, time);
  }

  /** Song recognition: piece after piece of sound, until one names a song. */
  let named = false;
  function printPiece(stream: MediaStream) {
    if (stopped || named) return;
    record(
      stream,
      PRINT_FOR,
      async (sound) => {
        if ((loudest ?? 0) <= QUIET) return;
        if (await options.onPrint!(await toWav(sound, 11_025))) named = true;
      },
      () => printPiece(stream),
    );
  }

  /** Whisper: record piece after piece and turn each into words. */
  function nextPiece(stream: MediaStream) {
    if (stopped || whisperFailed) return;
    peak = 0;
    record(
      stream,
      SEGMENT,
      (sound, loudestHere, time) => {
        if (loudestHere <= QUIET || time < 1000) return chain;
        const work = chain.then(async () => {
          if (whisperFailed) return;
          try {
            const text = await transcribe(await toWav(sound, 16_000));
            if (text) {
              whisperHeard.push(text);
              emit();
            } else if (!whisperHeard.length && !browserHeard.length && !stopped) {
              onUnclear(loudestHere < FAINT);
            }
          } catch (error) {
            whisperFailed = true;
            onProblem((error as Error).message);
            stop();
          }
        });
        chain = work;
        return work;
      },
      () => nextPiece(stream),
    );
  }

  function startWords() {
    if (!SPEECH) {
      onProblem(
        "This browser cannot turn singing into words. Use Chrome, or install Whisper.",
      );
      if (!clip) stop();
      return;
    }
    recognition = new SPEECH();
    recognition.lang = LANGUAGES[language];
    const Grammar = (window as unknown as { SpeechGrammarList?: new () => { addFromString: (text: string, weight: number) => void } }).SpeechGrammarList ??
      (window as unknown as { webkitSpeechGrammarList?: new () => { addFromString: (text: string, weight: number) => void } }).webkitSpeechGrammarList;
    if (options.hints?.length && Grammar) {
      try {
        const list = new Grammar();
        list.addFromString(`#JSGF V1.0; grammar books; public <book> = ${options.hints.join(" | ")} ;`, 1);
        (recognition as unknown as { grammars: unknown }).grammars = list;
      } catch {
        // some browsers refuse grammars: the words are still heard
      }
    }
    recognition.continuous = true;
    recognition.interimResults = true;
    let failed = false;
    recognition.onresult = (event) => {
      let unfinished = "";
      let final = false;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const text = event.results[i][0].transcript.trim();
        if (event.results[i].isFinal) {
          browserHeard.push(text);
          final = true;
        } else unfinished += ` ${text}`;
      }
      emit(unfinished, final);
    };
    recognition.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") return;
      if (event.error === "language-not-supported" && language === 0) {
        language = 1; // onend starts again with it
        return;
      }
      failed = true;
      if (alsoWhisper) {
        options.onEngine?.("whisper"); // no internet, perhaps: Whisper carries on
        return;
      }
      onProblem(PROBLEMS[event.error] ?? `Listening failed (${event.error}).`);
    };
    // The browser stops after a pause, so start again until time is up.
    recognition.onend = () => {
      if (stopped) return;
      if (!failed) startWords();
      else if (!clip && !alsoWhisper) stop();
    };
    recognition.start();
  }

  /** Show how loud the microphone is, and start any recording needed. */
  async function openMic() {
    let stream: MediaStream;
    try {
      stream = await openStream(mic);
    } catch (error) {
      const kind = ({
        NotFoundError: "audio-capture",
        NotReadableError: "busy",
        OverconstrainedError: "busy",
      } as Record<string, string>)[(error as Error).name];
      onProblem(PROBLEMS[kind ?? "not-allowed"]);
      if (engine === "whisper") stop();
      return;
    }
    if (stopped) {
      release(stream);
      return;
    }
    onMic(stream.getAudioTracks()[0]?.label || "Microphone");

    const context = new AudioContext();
    context.resume();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const opened = Date.now();
    let silent = false;
    const meter = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const power = samples.reduce((sum, v) => sum + v * v, 0) / samples.length;
      const level = Math.sqrt(power);
      loudest = Math.max(loudest ?? 0, level);
      peak = Math.max(peak, level);
      onLevel(Math.min(1, level * 5));
      const nothing = loudest <= QUIET && Date.now() - opened >= QUIET_AFTER;
      if (nothing !== silent) {
        silent = nothing;
        onQuiet(silent);
      }
    }, 100);
    closeMic = () => {
      clearInterval(meter);
      context.close();
      release(stream);
    };

    if (engine === "whisper" || alsoWhisper) nextPiece(stream);
    if (options.onPrint) printPiece(stream);
    if (clip) {
      record(stream, CLIP_FOR, async (sound) => {
        // Silence cannot be recognised, so it is not sent anywhere.
        if ((loudest ?? 0) > QUIET) await onClip!(await toWav(sound, 22_050));
      });
    }
  }

  openMic();
  if (engine === "browser") startWords();
  return stop;
}

/** Convert a recording to a mono 16-bit WAV file. */
export async function toWav(recording: Blob, rate: number): Promise<Blob> {
  const context = new AudioContext();
  const decoded = await context.decodeAudioData(await recording.arrayBuffer());
  await context.close();
  const offline = new OfflineAudioContext(
    1,
    Math.max(1, Math.ceil(decoded.duration * rate)),
    rate,
  );
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0);

  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const write = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // plain samples
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => {
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 32767, true);
  });
  return new Blob([view], { type: "audio/wav" });
}
