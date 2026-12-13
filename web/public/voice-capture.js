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

(() => {
  let activeSpeech;

  window.kiranaStopSpeaking = () => {
    const session = activeSpeech;
    activeSpeech = undefined;
    window.speechSynthesis?.cancel();
    session?.onFinish?.('canceled');
  };

  window.kiranaSpeechError = error => {
    if (!error || error==='canceled' || error==='interrupted') return '';
    if (error==='language-unavailable' || error==='voice-unavailable') {
      return 'This device has no voice for the selected language. Enable that voice in device settings or select another language.';
    }
    if (error==='not-allowed') return 'Tap Read bill aloud to start audio playback.';
    if (error==='synthesis-unavailable') return 'Voice playback is unavailable in this browser.';
    return 'Could not play the full bill. Tap Read bill aloud to try again.';
  };

  window.kiranaSpeak = (text,language,onFinish) => {
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) return onFinish?.('synthesis-unavailable');
    if (activeSpeech) window.kiranaStopSpeaking();

    // Keep long bills below browser speech engine limits and prefer sentence breaks.
    const limit = 180;
    const parts = [];
    let remaining = text.trim();
    while (remaining.length > limit) {
      const prefix = remaining.slice(0,limit+1);
      const sentenceEnd = [...prefix.matchAll(/[.!?।]\s/gu)].at(-1)?.index;
      const end = sentenceEnd===undefined ? prefix.lastIndexOf(' ') : sentenceEnd+1;
      const boundary = end>0 ? end : limit;
      parts.push(remaining.slice(0,boundary).trimEnd());
      remaining = remaining.slice(boundary).trimStart();
    }
    if (remaining) parts.push(remaining);

    const locale = tag => tag.toLowerCase().replaceAll('_','-');
    const requested = locale(language);
    const voices = synth.getVoices?.() ?? [];
    let voice = voices.find(candidate=>locale(candidate.lang)===requested)
      ?? voices.find(candidate=>locale(candidate.lang).split('-')[0]===requested.split('-')[0]);
    const session = {onFinish};
    activeSpeech = session;
    let index = 0;
    const finish = error => {
      if (activeSpeech !== session) return;
      activeSpeech = undefined;
      onFinish?.(error);
    };
    const play = () => {
      if (activeSpeech !== session) return;
      if (index===parts.length) return finish();
      const utterance = new window.SpeechSynthesisUtterance(parts[index]);
      utterance.lang = language;
      if (voice) utterance.voice = voice;
      utterance.onend = () => {index++;play();};
      utterance.onerror = event => {
        if (activeSpeech !== session) return;
        if (voice && event.error==='voice-unavailable') {
          voice = undefined;
          play();
        } else finish(event.error);
      };
      try {synth.speak(utterance);}
      catch {finish('synthesis-failed');}
    };
    play();
  };

  const speech = {
    'te-IN': {
      units: {kg:'కిలోలు',g:'గ్రాములు',L:'లీటర్లు',ml:'మిల్లీలీటర్లు',pcs:'ముక్కలు'},
      modes: {cash:'నగదు',upi:'యూపీఐ',udhaar:'ఉధారం'},
      total: amount => 'మొత్తం '+amount+' రూపాయలు.',
      payment: 'చెల్లింపు పద్ధతి',
      choosePayment: 'చెల్లింపు పద్ధతిని ఎంచుకోండి.',
      draftOnly: 'ప్రస్తుత బిల్లు వివరాలు. మార్పులను ఖరారు చేసే ముందు ఆర్డర్‌ను సరిచూడండి.',
      shortage: (name,amount) => name+' స్టాక్‌లో '+amount+' తక్కువగా ఉంది.',
      customer: 'కస్టమర్',
      chooseCustomer: 'బిల్లు ఖరారు చేసే ముందు కస్టమర్‌ను ఎంచుకోండి.',
      review: 'ఖరారు చేసే ముందు బిల్లును పరిశీలించండి.',
      confirm: 'బిల్లు ఖరారు చేయడానికి “అవును” అని చెప్పండి.',
      confirmButton: '“అవును” అని చెప్పండి లేదా Confirm sale నొక్కండి.',
      clarify: 'ఏ సరుకు కావాలో ఎంచుకోండి.',
    },
    'en-IN': {
      units: {kg:'kilograms',g:'grams',L:'litres',ml:'millilitres',pcs:'pieces'},
      singularUnits: {kg:'kilogram',g:'gram',L:'litre',ml:'millilitre',pcs:'piece'},
      modes: {cash:'Cash',upi:'UPI',udhaar:'Udhaar'},
      total: amount => 'Total '+amount+' rupees.',
      payment: 'Payment method',
      choosePayment: 'Choose a payment method.',
      draftOnly: 'Here is the current draft. Review the order changes before confirming.',
      shortage: (name,amount) => name+' is short by '+amount+'.',
      customer: 'Customer',
      chooseCustomer: 'Choose the customer during checkout.',
      review: 'Review the bill before confirming.',
      confirm: 'Say “Yes” to confirm the bill.',
      confirmButton: 'Say “Yes” or press Confirm sale.',
      clarify: 'Choose the product you meant before confirming.',
    },
    'hi-IN': {
      units: {kg:'किलो',g:'ग्राम',L:'लीटर',ml:'मिलीलीटर',pcs:'पीस'},
      modes: {cash:'नकद',upi:'यूपीआई',udhaar:'उधार'},
      total: amount => 'कुल '+amount+' रुपये।',
      payment: 'भुगतान का तरीका',
      choosePayment: 'भुगतान का तरीका चुनें।',
      draftOnly: 'यह मौजूदा बिल है। पुष्टि करने से पहले ऑर्डर में बदलाव जाँचें।',
      shortage: (name,amount) => name+' के स्टॉक में '+amount+' की कमी है।',
      customer: 'ग्राहक',
      chooseCustomer: 'बिल की पुष्टि करने से पहले ग्राहक चुनें।',
      review: 'पुष्टि करने से पहले बिल जाँचें।',
      confirm: 'बिल की पुष्टि करने के लिए “हाँ” कहें।',
      confirmButton: '“हाँ” कहें या Confirm sale दबाएँ।',
      clarify: 'सही सामान चुनें।',
    },
    'kn-IN': {
      units: {kg:'ಕಿಲೋ',g:'ಗ್ರಾಂ',L:'ಲೀಟರ್',ml:'ಮಿಲಿಲೀಟರ್',pcs:'ತುಂಡುಗಳು'},
      modes: {cash:'ನಗದು',upi:'ಯುಪಿಐ',udhaar:'ಉಧಾರ'},
      total: amount => 'ಒಟ್ಟು '+amount+' ರೂಪಾಯಿ.',
      payment: 'ಪಾವತಿ ವಿಧಾನ',
      choosePayment: 'ಪಾವತಿ ವಿಧಾನವನ್ನು ಆಯ್ಕೆ ಮಾಡಿ.',
      draftOnly: 'ಇದು ಈಗಿನ ಕರಡು ಬಿಲ್. ದೃಢಪಡಿಸುವ ಮೊದಲು ಆರ್ಡರ್ ಬದಲಾವಣೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.',
      shortage: (name,amount) => name+' ದಾಸ್ತಾನಿನಲ್ಲಿ '+amount+' ಕಡಿಮೆ ಇದೆ.',
      customer: 'ಗ್ರಾಹಕ',
      chooseCustomer: 'ಬಿಲ್ ದೃಢಪಡಿಸುವ ಮೊದಲು ಗ್ರಾಹಕರನ್ನು ಆಯ್ಕೆ ಮಾಡಿ.',
      review: 'ದೃಢಪಡಿಸುವ ಮೊದಲು ಬಿಲ್ ಪರಿಶೀಲಿಸಿ.',
      confirm: 'ಬಿಲ್ ದೃಢಪಡಿಸಲು “ಹೌದು” ಎಂದು ಹೇಳಿ.',
      confirmButton: '“ಹೌದು” ಎಂದು ಹೇಳಿ ಅಥವಾ Confirm sale ಒತ್ತಿ.',
      clarify: 'ಸರಿಯಾದ ವಸ್ತುವನ್ನು ಆಯ್ಕೆ ಮಾಡಿ.',
    },
  };

  window.kiranaBillReadBack = (language, items, totalPaise, mode, customer) => {
    const copy = speech[language] ?? speech['en-IN'];
    const readQuantity = (unit,quantityBase) => {
      const useSmallUnit = unit !== 'pcs' && quantityBase > 0 && quantityBase < 1000;
      const spokenUnit = useSmallUnit ? (unit === 'kg' ? 'g' : 'ml') : unit;
      const quantity = unit === 'pcs' || useSmallUnit ? quantityBase : quantityBase/1000;
      const unitName = quantity===1 && copy.singularUnits ? copy.singularUnits[spokenUnit] : copy.units[spokenUnit];
      return quantity+' '+unitName;
    };
    const lines = items.flatMap(({name,unit,quantityBase,shortageBase}) => {
      const item = name+' '+readQuantity(unit,quantityBase)+'.';
      return shortageBase>0 ? [item,copy.shortage(name,readQuantity(unit,shortageBase))] : [item];
    });
    const payment = mode ? copy.payment+' '+copy.modes[mode]+'.' : copy.choosePayment;
    const text = [...lines,copy.total(totalPaise/100),payment];
    if (customer) text.push(copy.customer+' '+customer+'.');
    return {text:text.join(' '),language,draftOnly:copy.draftOnly,chooseCustomer:copy.chooseCustomer,review:copy.review,
      confirm:copy.confirm,confirmButton:copy.confirmButton,clarify:copy.clarify};
  };
})();
