(() => {
  const formats = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'];
  let enabled = false;
  fetch('/api/voice/status').then(response=>response.ok ? response.json() : null)
    .then(status=>{enabled=status?.provider==='openai';}).catch(()=>{});

  class OpenAIRecognition {
    lang = 'te-IN';
    provider = 'openai';
    aborter = new AbortController();
    recorder;
    stream;
    timer;
    finished = false;
    stopping = false;

    async start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({audio:true});
        if (this.finished) {
          stream.getTracks().forEach(track=>track.stop());
          return;
        }
        this.stream = stream;
        const mimeType = formats.find(format=>MediaRecorder.isTypeSupported(format));
        const recorder = new MediaRecorder(stream,{mimeType});
        const chunks = [];
        this.recorder = recorder;
        recorder.ondataavailable = event=>{if(event.data.size) chunks.push(event.data);};
        recorder.onerror = ()=>this.finish('audio-capture');
        recorder.onstop = ()=>void this.transcribe(new Blob(chunks,{type:recorder.mimeType || mimeType}));
        recorder.start();
        this.timer = setTimeout(()=>this.stop(),25000);
      } catch (error) {
        this.finish(error.name==='NotAllowedError' ? 'not-allowed' : 'audio-capture');
      }
    }

    stop() {
      if (this.finished || this.stopping) return;
      this.stopping = true;
      if (this.recorder?.state==='recording') this.recorder.stop();
      else this.finish('no-speech');
    }

    abort() {
      if (this.finished) return;
      this.finished = true;
      this.aborter.abort();
      if (this.recorder?.state==='recording') this.recorder.stop();
      this.releaseMicrophone();
    }

    releaseMicrophone() {
      clearTimeout(this.timer);
      this.stream?.getTracks().forEach(track=>track.stop());
      this.stream = undefined;
    }

    async transcribe(clip) {
      if (this.finished) return;
      this.releaseMicrophone();
      if (!clip.size) return this.finish('no-speech');
      this.onprocessing?.();
      try {
        const response=await fetch('/api/voice/transcribe?language='+encodeURIComponent(this.lang),{
          method:'POST',body:clip,signal:this.aborter.signal,
        });
        if (this.finished) return;
        if (!response.ok) {
          if (response.status===422) return this.finish('order-too-long');
          throw Error('Transcription failed');
        }
        const {text} = await response.json();
        if (this.finished) return;
        if (!text) return this.finish('no-speech');
        this.onresult?.({results:[{isFinal:true,0:{transcript:text}}]});
        this.finish();
      } catch {
        if (!this.finished) {
          enabled = false;
          this.finish('openai-unavailable');
        }
      }
    }

    finish(error) {
      if (this.finished) return;
      this.abort();
      if (error) this.onerror?.({error});
      this.onend?.();
    }
  }

  window.kiranaRecognition = () =>
    enabled && navigator.mediaDevices?.getUserMedia && window.MediaRecorder &&
    formats.some(format=>MediaRecorder.isTypeSupported(format))
      ? OpenAIRecognition : (window.SpeechRecognition ?? window.webkitSpeechRecognition);
})();
