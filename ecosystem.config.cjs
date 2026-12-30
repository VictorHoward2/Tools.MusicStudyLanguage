module.exports = {
  apps: [{
    name: 'music-study-language',
    cwd: __dirname,
    script: './server.js',
    env: {
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: '4176',
      GOOGLE_REDIRECT_URI: 'https://hanca.thichtuhoc.com/api/youtube/callback',
      MSL_PUBLIC_ORIGIN: 'https://hanca.thichtuhoc.com',
      MSL_LEGACY_ORIGIN: 'https://msl.svg-2m.com',
      MSL_DATABASE_PATH: 'C:/ProgramData/MusicStudyLanguage/accounts.sqlite',
      MSL_SPEECH_PYTHON: 'C:/ProgramData/MusicStudyLanguage/speech-runtime/Scripts/python.exe',
      MSL_SPEECH_MODEL: 'C:/ProgramData/MusicStudyLanguage/whisper-tiny',
      MSL_TRANSLATION_PYTHON: 'C:/ProgramData/MusicStudyLanguage/translation-runtime/Scripts/python.exe',
      MSL_TRANSLATION_MODEL: 'C:/ProgramData/MusicStudyLanguage/opus-zh-vi-int8',
    },
    time: true,
  }],
}
