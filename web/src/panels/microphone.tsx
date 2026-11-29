import {useEffect,useRef,useState} from 'react';

export function MicTest() {
  const release = useRef<()=>void>();
  const attempt = useRef(0);
  const [testing,setTesting] = useState(false);
  const [status,setStatus] = useState('');
  const [level,setLevel] = useState(0);
  useEffect(()=>()=>{attempt.current++;release.current?.();},[]);
  async function start() {
    const current = ++attempt.current;
    if (!navigator.mediaDevices?.getUserMedia) {setStatus('This browser requires HTTPS or localhost for the microphone.');return;}
    setTesting(true);
    setStatus('Waiting for microphone permission…');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio:true});
      if(current!==attempt.current){stream.getTracks().forEach(track=>track.stop());return;}
      let frame = 0;
      let timer = 0;
      let context:AudioContext|undefined;
      release.current=()=>{
        cancelAnimationFrame(frame);
        window.clearTimeout(timer);
        stream.getTracks().forEach(track=>track.stop());
        void context?.close().catch(()=>{});
        release.current=undefined;
      };
      context = new AudioContext();
      await context.resume();
      if (current!==attempt.current) return;
      const analyser = context.createAnalyser();
      analyser.fftSize=2048;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const read=()=>{
        analyser.getByteTimeDomainData(samples);
        const rms = Math.sqrt(samples.reduce((sum,value)=>sum+((value-128)/128)**2,0)/samples.length);
        setLevel(Math.min(1,rms*5));
        frame=requestAnimationFrame(read);
      };
      read();
      setStatus('Microphone connected. Speak and watch the level.');
      timer=window.setTimeout(stop,10000);
    } catch {
      if (current!==attempt.current) return;
      release.current?.();
      setTesting(false);setStatus('Microphone access was unavailable. Check the browser permission.');
    }
  }
  function stop() {
    attempt.current++;
    release.current?.();
    setTesting(false);setLevel(0);setStatus('Microphone test ended.');
  }
  return <><p>Check browser permission and sound level for ten seconds.</p><meter min={0} max={1} value={level} aria-label="Microphone input level"/>
    <p role="status">{status}</p><button onClick={()=>testing?stop():void start()}>{testing?'Stop microphone test':'Test microphone'}</button></>;
}
