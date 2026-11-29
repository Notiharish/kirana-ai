import {useEffect,useRef,useState} from 'react';

type RecognitionEvent = {results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>};
type Recognition = {lang:string;interimResults:boolean;continuous:boolean;onresult:(event:RecognitionEvent)=>void;
  onerror:(event:{error:string})=>void;onend:()=>void;start:()=>void;stop:()=>void;abort:()=>void};

export function useVoice(language:string,onText:(text:string)=>void,onDone:(text:string)=>void) {
  const Recognition = (window as unknown as {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition}).SpeechRecognition
    ?? (window as unknown as {webkitSpeechRecognition?:new()=>Recognition}).webkitSpeechRecognition;
  const active = useRef<Recognition>();
  const [listening,setListening] = useState(false);
  const [feedback,setFeedback] = useState('');
  useEffect(()=>()=>active.current?.abort(),[]);
  function start() {
    if (active.current) return;
    if (!Recognition) return setFeedback('Speech recognition is unavailable here. Type an order below.');
    window.speechSynthesis?.cancel();
    const microphone = new Recognition();
    let transcript = '';
    let failed = false;
    microphone.lang = language;
    microphone.interimResults = true;
    microphone.continuous = false;
    microphone.onresult = event => {
      transcript = Array.from(event.results).map(result=>result[0].transcript).join(' ').trim();
      onText(transcript);
    };
    microphone.onerror = event => {
      failed = true;
      setFeedback('Microphone: '+event.error+'. You can type below.');
    };
    microphone.onend = () => {
      active.current = undefined;
      setListening(false);
      if (!failed && transcript) onDone(transcript);
      else if (!failed) setFeedback('No speech detected. Try again or type below.');
    };
    try {
      microphone.start();
      active.current = microphone;
      setListening(true);
      setFeedback('');
    } catch {
      setFeedback('Microphone could not start. You can type below.');
    }
  }
  function stop() {
    active.current?.stop();
  }
  return {listening,feedback,start,stop};
}

export function speak(text:string,language='en-IN') {
  if (!window.speechSynthesis || !text) return;
  window.speechSynthesis.cancel();
  const message = new SpeechSynthesisUtterance(text);
  message.lang = language;
  window.speechSynthesis.speak(message);
}
