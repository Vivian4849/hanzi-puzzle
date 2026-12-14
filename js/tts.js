/* ============================================================
 * tts.js —— 中文鼓励语音（浏览器原生 Web Speech API）
 * 不引入第三方 TTS；不支持时静默降级，只显示文字鼓励。
 * ============================================================ */
(function (global) {
  'use strict';

  var supported = (
    'speechSynthesis' in window &&
    'SpeechSynthesisUtterance' in window
  );

  // 初始化时先取一次语音列表（部分浏览器延迟加载）
  if (supported) {
    try { window.speechSynthesis.getVoices(); } catch (e) {}
    if ('onvoiceschanged' in window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = function () {
        try { window.speechSynthesis.getVoices(); } catch (e) {}
      };
    }
  }

  /**
   * 说一句中文。必须在用户点击等交互中调用才符合浏览器策略。
   * @param {string} text
   * @returns {boolean} 是否成功发起朗读
   */
  function speakChinese(text) {
    if (!supported) return false;
    try {
      window.speechSynthesis.cancel(); // 先清空队列，避免声音叠加
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 1.0;
      u.pitch = 1.0;
      u.volume = 1.0;

      // 尽量挑一个中文语音；挑不到就用默认语音
      var voices = window.speechSynthesis.getVoices() || [];
      for (var i = 0; i < voices.length; i++) {
        if (/^(zh|cmn)/i.test(voices[i].lang)) {
          u.voice = voices[i];
          break;
        }
      }
      window.speechSynthesis.speak(u);
      return true;
    } catch (e) {
      return false;
    }
  }

  global.TTS = {
    supported: supported,
    speakChinese: speakChinese
  };

  /* ============================================================
   * 提示音效：正确 / 错误（assets/correct.mp3、assets/wrong.mp3）
   * 页面加载时预加载，点击提交时播放，符合浏览器自动播放策略。
   * 未加载或浏览器不支持时静默降级，不影响答题。
   * ============================================================ */
  function makeAudio(src) {
    try {
      var a = new Audio(src);
      a.preload = 'auto';
      a.load();
      return a;
    } catch (e) {
      return null;
    }
  }

  var audioCorrect = makeAudio('assets/correct.mp3');
  var audioWrong = makeAudio('assets/wrong.mp3');

  function playAudio(a) {
    if (!a) return false;
    try {
      a.pause();
      a.currentTime = 0;
      var p = a.play();
      // Chrome 返回 Promise；被自动播放策略拦截时静默忽略
      if (p && typeof p.catch === 'function') p.catch(function () {});
      return true;
    } catch (e) {
      return false;
    }
  }

  global.Sound = {
    playCorrect: function () { return playAudio(audioCorrect); },
    playWrong: function () { return playAudio(audioWrong); }
  };
})(window);
