import { useCallback, useEffect, useRef, useState } from 'react';

const SPEECH_ERROR_MESSAGES = {
  'not-allowed': 'Microphone permission was denied. Please allow mic access in your browser address bar.',
  'service-not-allowed': 'Speech recognition service is blocked in this browser. Try Chrome/Edge or type manually.',
  'audio-capture': 'No working microphone was detected. Check your input device.',
  network: 'Speech recognition network error — check your connection or use AI Audio Refinement.',
};

export function detectDefaultSpeechLang() {
  if (typeof navigator === 'undefined') return 'en-IN';
  const nav = (navigator.language || '').toLowerCase();
  if (nav.startsWith('en-in')) return 'en-IN';
  if (nav.startsWith('en-gb')) return 'en-GB';
  if (nav.startsWith('en-au')) return 'en-AU';
  if (nav.startsWith('en-us')) return 'en-US';
  return 'en-US';
}

function joinSegments(...parts) {
  return parts
    .map((p) => (p || '').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickBestAlternative(result) {
  if (!result || result.length === 0) return '';
  let best = result[0];
  for (let i = 1; i < result.length; i += 1) {
    if ((result[i].confidence || 0) > (best.confidence || 0)) {
      best = result[i];
    }
  }
  return (best.transcript || '').trim();
}

/**
 * Reliable browser Speech-to-Text hook fixing the common Web Speech API pitfalls:
 * - Uses interimResults=true + maxAlternatives=3 so trailing/short words aren't dropped
 * - Tracks committedSegments across browser silence auto-stops & seamlessly restarts while active
 * - Commits any trailing interim text when stopping so the last few words are preserved
 * - Completely detaches & aborts the old SpeechRecognition instance on stop/clear/reset
 *   so pressing "Clear Answer" and recording again ALWAYS restarts cleanly
 * - Surfaces actionable error messages instead of failing silently
 */
export default function useSpeechToText({ lang = 'en-IN', onTranscriptChange = null } = {}) {
  const supported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState(null);

  const recognitionRef = useRef(null);
  const restartTimerRef = useRef(null);
  const shouldListenRef = useRef(false);
  const baseTextRef = useRef('');
  const committedRef = useRef('');
  const currentFinalRef = useRef('');
  const currentInterimRef = useRef('');
  const onChangeRef = useRef(onTranscriptChange);
  const langRef = useRef(lang);

  useEffect(() => {
    onChangeRef.current = onTranscriptChange;
  }, [onTranscriptChange]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const emitTranscript = useCallback((finalCombined, interim = '') => {
    currentInterimRef.current = interim;
    setInterimText(interim);
    if (onChangeRef.current) {
      onChangeRef.current(finalCombined, interim);
    }
  }, []);

  const destroyCurrentInstance = useCallback((abort = true) => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (!rec) return;
    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      if (abort) rec.abort();
      else rec.stop();
    } catch {}
  }, []);

  const startInstance = useCallback(() => {
    if (!supported || !shouldListenRef.current) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;

    destroyCurrentInstance(true);

    const rec = new SpeechRec();
    rec.lang = langRef.current || 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;

    currentFinalRef.current = '';

    rec.onstart = () => {
      if (shouldListenRef.current) {
        setIsListening(true);
        setError(null);
      }
    };

    rec.onresult = (event) => {
      let instanceFinal = '';
      let instanceInterim = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i];
        const phrase = pickBestAlternative(res);
        if (!phrase) continue;
        if (res.isFinal) {
          instanceFinal = joinSegments(instanceFinal, phrase);
        } else {
          instanceInterim = joinSegments(instanceInterim, phrase);
        }
      }
      currentFinalRef.current = instanceFinal;
      const mergedFinal = joinSegments(baseTextRef.current, committedRef.current, instanceFinal);
      emitTranscript(mergedFinal, instanceInterim);
    };

    rec.onerror = (event) => {
      const code = event?.error;
      // Ignore benign pauses / manual aborts so we keep listening seamlessly
      if (code === 'no-speech' || code === 'aborted') {
        return;
      }
      const msg = SPEECH_ERROR_MESSAGES[code] || `Speech recognition error (${code || 'unknown'}).`;
      setError(msg);
      if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
        shouldListenRef.current = false;
        setIsListening(false);
        destroyCurrentInstance(true);
      }
    };

    rec.onend = () => {
      // Flush finalized text (and any unfinalized phrase from an abrupt browser pause)
      const tail = joinSegments(currentFinalRef.current, currentInterimRef.current);
      if (tail) {
        committedRef.current = joinSegments(committedRef.current, tail);
        currentFinalRef.current = '';
        emitTranscript(joinSegments(baseTextRef.current, committedRef.current), '');
      }
      recognitionRef.current = null;

      // Chrome silently ends continuous recognition after pauses; auto-restart seamlessly
      if (shouldListenRef.current) {
        restartTimerRef.current = setTimeout(() => {
          if (shouldListenRef.current) {
            try {
              startInstance();
            } catch {
              setIsListening(false);
              shouldListenRef.current = false;
            }
          }
        }, 120);
      } else {
        setIsListening(false);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      // Chrome occasionally needs a short pause right after abort() to release the audio session
      recognitionRef.current = null;
      restartTimerRef.current = setTimeout(() => {
        if (!shouldListenRef.current) return;
        try {
          const retryRec = new SpeechRec();
          retryRec.lang = rec.lang;
          retryRec.continuous = true;
          retryRec.interimResults = true;
          retryRec.maxAlternatives = 3;
          retryRec.onstart = rec.onstart;
          retryRec.onresult = rec.onresult;
          retryRec.onerror = rec.onerror;
          retryRec.onend = rec.onend;
          recognitionRef.current = retryRec;
          retryRec.start();
        } catch (retryErr) {
          shouldListenRef.current = false;
          setIsListening(false);
          setError(retryErr?.message || 'Could not start speech recognition. Please try again.');
        }
      }, 200);
    }
  }, [destroyCurrentInstance, emitTranscript, supported]);

  const start = useCallback(
    (existingText = '') => {
      if (!supported) {
        setError('Live Speech-to-Text is not supported in this browser. Use Chrome/Edge or type manually.');
        return false;
      }
      setError(null);
      baseTextRef.current = (existingText || '').trim();
      committedRef.current = '';
      currentFinalRef.current = '';
      currentInterimRef.current = '';
      setInterimText('');
      shouldListenRef.current = true;
      setIsListening(true);
      startInstance();
      return true;
    },
    [startInstance, supported]
  );

  const stop = useCallback(() => {
    shouldListenRef.current = false;
    // Commit any trailing final + interim words so the ending of the sentence is NEVER lost
    const finalMerged = joinSegments(
      baseTextRef.current,
      committedRef.current,
      currentFinalRef.current,
      currentInterimRef.current
    );
    destroyCurrentInstance(true);
    committedRef.current = '';
    currentFinalRef.current = '';
    currentInterimRef.current = '';
    setInterimText('');
    setIsListening(false);
    baseTextRef.current = finalMerged;
    if (onChangeRef.current) {
      onChangeRef.current(finalMerged, '');
    }
    return finalMerged;
  }, [destroyCurrentInstance]);

  const reset = useCallback(() => {
    shouldListenRef.current = false;
    destroyCurrentInstance(true);
    baseTextRef.current = '';
    committedRef.current = '';
    currentFinalRef.current = '';
    currentInterimRef.current = '';
    setInterimText('');
    setError(null);
    setIsListening(false);
  }, [destroyCurrentInstance]);

  useEffect(() => {
    return () => {
      shouldListenRef.current = false;
      destroyCurrentInstance(true);
    };
  }, [destroyCurrentInstance]);

  return {
    supported,
    isListening,
    interimText,
    error,
    setError,
    start,
    stop,
    reset,
  };
}
