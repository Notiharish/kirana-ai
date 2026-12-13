import {useEffect,useRef,useState} from 'react';
import type {Mode,Unit} from './model';

declare global {
  interface Window {
    kiranaBillReadBack: (language:string,items:{name:string;unit:Unit;quantityBase:number;shortageBase?:number}[],totalPaise:number,
      mode:Mode,customer?:string)=>{text:string;chooseCustomer:string;review:string;confirm:string;confirmButton:string;clarify:string};
    kiranaSpeak: (text:string,language:string,onFinish?:(error?:string)=>void)=>void;
    kiranaStopSpeaking: ()=>void;
    kiranaSpeechError: (error?:string)=>string;
  }
}

type RecognitionEvent = {results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>};
type Recognition = {lang:string;interimResults:boolean;continuous:boolean;provider?:'openai';onprocessing?:()=>void;onresult:(event:RecognitionEvent)=>void;
  onerror:(event:{error:string})=>void;onend:()=>void;start:()=>void;stop:()=>void;abort:()=>void};
type RecognitionConstructor = new()=>Recognition;
type VoiceWindow = Window & {
  kiranaRecognition?:()=>RecognitionConstructor|undefined;
  SpeechRecognition?:RecognitionConstructor;
  webkitSpeechRecognition?:RecognitionConstructor;
};

export function useVoice(language:string,onText:(text:string)=>void,onDone:(text:string)=>void) {
  const active = useRef<Recognition>();
  const [listening,setListening] = useState(false);
  const [feedback,setFeedback] = useState('');
  useEffect(()=>()=>active.current?.abort(),[]);
  function start() {
    if (active.current) return;
    const browser = window as VoiceWindow;
    const Recognition = browser.kiranaRecognition?.() ?? browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition) return setFeedback('Speech recognition is unavailable here. Type an order below.');
    window.kiranaStopSpeaking();
    const microphone = new Recognition();
    let transcript = '';
    let failed = false;
    microphone.lang = language;
    microphone.interimResults = true;
    microphone.continuous = false;
    microphone.onprocessing = ()=>setFeedback('OpenAI is transcribing the recording…');
    microphone.onresult = event => {
      transcript = Array.from(event.results).map(result=>result[0].transcript).join(' ').trim();
      onText(transcript);
    };
    microphone.onerror = event => {
      failed = true;
      setFeedback(event.error==='openai-unavailable' ? 'OpenAI transcription was unavailable. Tap the mic again for browser dictation, or type below.'
        : event.error==='order-too-long' ? 'Try a shorter recording or type below.'
        : event.error==='no-speech' ? 'No speech detected. Try again or type below.' : 'Microphone: '+event.error+'. You can type below.');
    };
    microphone.onend = () => {
      active.current = undefined;
      setListening(false);
      if (!failed && transcript) {setFeedback('');onDone(transcript);}
      else if (!failed) setFeedback('No speech detected. Try again or type below.');
    };
    try {
      microphone.start();
      active.current = microphone;
      setListening(true);
      setFeedback(microphone.provider==='openai' ? 'Listening… this recording will be sent to OpenAI for transcription.' : '');
    } catch {
      setFeedback('Microphone could not start. You can type below.');
    }
  }
  function stop() {
    active.current?.stop();
  }
  return {listening,feedback,start,stop};
}

export function speak(text:string,language='en-IN',onFinish?:(error?:string)=>void) {
  window.kiranaSpeak(text,language,onFinish);
}
