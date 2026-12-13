'use strict';

const express = require('express');
const {rateLimit} = require('express-rate-limit');

const formats = {'audio/webm':'webm','audio/mp4':'m4a','audio/ogg':'ogg','audio/wav':'wav'};
const languages = {'te-IN':'te','en-IN':'en','hi-IN':'hi','kn-IN':'kn'};

function mountVoice(app,{requireStoreSession,json}) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const enabled = process.env.KIRANA_STT==='openai' && !!apiKey;
  app.get('/api/voice/status',(_request,response)=>json(response,200,{provider:enabled?'openai':'browser'}));

  const limit = rateLimit({windowMs:60000,limit:30,standardHeaders:'draft-8',legacyHeaders:false,
    handler:(_request,response)=>json(response,429,{error:'Too many recordings. Wait a minute or type the order.'})});
  const audio = express.raw({limit:'5mb',inflate:false,type:Object.keys(formats)});
  app.post('/api/voice/transcribe',requireStoreSession,limit,audio,async(request,response)=>{
    if (!enabled) return json(response,503,{error:'OpenAI transcription is disabled.'});
    const locale = request.query.language;
    const language = typeof locale==='string' && Object.hasOwn(languages,locale) ? languages[locale] : null;
    const contentType = request.get('Content-Type')?.split(';')[0].toLowerCase();
    if (!language || !Object.hasOwn(formats,contentType) || !Buffer.isBuffer(request.body) || !request.body.length) {
      return json(response,400,{error:'Record a short audio clip in the selected language.'});
    }
    const form = new FormData();
    form.set('file',new Blob([request.body],{type:contentType}), 'order.'+formats[contentType]);
    form.set('model',process.env.KIRANA_STT_MODEL?.trim() || 'gpt-transcribe');
    form.set('language',language);
    try {
      const upstream = await fetch('https://api.openai.com/v1/audio/transcriptions',{
        method:'POST',headers:{Authorization:'Bearer '+apiKey},body:form,signal:AbortSignal.timeout(15000),
      });
      if (!upstream.ok) return json(response,502,{error:'OpenAI transcription unavailable. Try browser dictation or type the order.'});
      const result = await upstream.json();
      const text = typeof result.text==='string' ? result.text.trim() : '';
      if (text.length>500) return json(response,422,{error:'The transcript is too long. Speak a shorter order.'});
      return json(response,200,{text});
    } catch {
      return json(response,502,{error:'OpenAI transcription unavailable. Try browser dictation or type the order.'});
    }
  });
}

module.exports = {mountVoice};
