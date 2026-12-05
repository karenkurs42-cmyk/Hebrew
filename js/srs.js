(function (root) {
  'use strict';
  var App = (root.IvritApp = root.IvritApp || {});

  var STORAGE_KEY = 'ivrit_exam_app_v1';
  var DAY_MS = 24 * 60 * 60 * 1000;

  function createDefaultState() {
    return {
      version: 1,
      freeMode: false,
      studyMode: 'chunked', // 'chunked' (порционно) | 'full' (вся тема сразу)
      theme: 'light', // 'light' | 'dark'
      lessons: {}, // { [lessonId]: { step: 0..3, completed: bool, quizScore: number, quizTotal: number, lastAt: number } }
      srs: {},     // { [wordId]: { reps, intervalDays, ease, dueAt, lapses, lastRatedAt } }
      streak: { days: 0, lastDay: null }
    };
  }

  function safeParse(raw) {
    try {
      var obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') {
        var def = createDefaultState();
        return {
          version: 1,
          freeMode: Boolean(obj.freeMode),
          studyMode: obj.studyMode === 'full' ? 'full' : 'chunked',
          theme: obj.theme === 'dark' ? 'dark' : 'light',
          lessons: obj.lessons && typeof obj.lessons === 'object' ? obj.lessons : def.lessons,
          srs: obj.srs && typeof obj.srs === 'object' ? obj.srs : def.srs,
          streak: obj.streak && typeof obj.streak === 'object' ? obj.streak : def.streak
        };
      }
    } catch (e) {
      // fallback
    }
    return createDefaultState();
  }

  var state = null;

  var Storage = {
    load: function () {
      if (state) return state;
      try {
        var raw = root.localStorage ? root.localStorage.getItem(STORAGE_KEY) : null;
        state = raw ? safeParse(raw) : createDefaultState();
      } catch (e) {
        state = createDefaultState();
      }
      return state;
    },

    save: function () {
      if (!state) state = createDefaultState();
      try {
        if (root.localStorage) {
          root.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        }
      } catch (e) {
        // ignore quota/private mode errors
      }
      return state;
    },

    getState: function () {
      return this.load();
    },

    setFreeMode: function (flag) {
      var st = this.load();
      st.freeMode = Boolean(flag);
      this.save();
    },

    getStudyMode: function () {
      var st = this.load();
      return st.studyMode === 'full' ? 'full' : 'chunked';
    },

    setStudyMode: function (mode) {
      var st = this.load();
      st.studyMode = mode === 'full' ? 'full' : 'chunked';
      this.save();
    },

    getTheme: function () {
      var st = this.load();
      return st.theme === 'dark' ? 'dark' : 'light';
    },

    setTheme: function (theme) {
      var st = this.load();
      st.theme = theme === 'dark' ? 'dark' : 'light';
      this.save();
    },

    isLessonUnlocked: function (lessonId) {
      var st = this.load();
      if (st.freeMode) return true;
      var lessons = App.LESSONS || [];
      var idx = -1;
      for (var i = 0; i < lessons.length; i++) {
        if (lessons[i].id === lessonId) {
          idx = i;
          break;
        }
      }
      if (idx <= 0) return true; // первый урок всегда открыт
      var prevId = lessons[idx - 1].id;
      return Boolean(st.lessons[prevId] && st.lessons[prevId].completed);
    },

    getLessonState: function (lessonId) {
      var st = this.load();
      if (!st.lessons[lessonId]) {
        st.lessons[lessonId] = { step: 0, completed: false, quizScore: 0, quizTotal: 0 };
      }
      return st.lessons[lessonId];
    },

    setLessonStep: function (lessonId, step) {
      var ls = this.getLessonState(lessonId);
      ls.step = Math.max(0, Math.min(3, step));
      ls.lastAt = Date.now();
      this.save();
    },

    recordQuizResult: function (lessonId, score, total) {
      var ls = this.getLessonState(lessonId);
      ls.quizScore = Math.max(ls.quizScore || 0, score);
      ls.quizTotal = total;
      var ratio = total > 0 ? score / total : 1;
      if (ratio >= 0.75) {
        ls.completed = true;
        SRS.activateLessonVocab(lessonId);
      }
      ls.lastAt = Date.now();
      this.touchActivity();
      this.save();
      return { passed: ratio >= 0.75, ratio: ratio };
    },

    touchActivity: function () {
      var st = this.load();
      var today = new Date().toISOString().slice(0, 10);
      if (st.streak.lastDay === today) return;
      if (!st.streak.lastDay) {
        st.streak.days = 1;
      } else {
        var prev = new Date(st.streak.lastDay + 'T00:00:00Z').getTime();
        var curr = new Date(today + 'T00:00:00Z').getTime();
        var diffDays = Math.round((curr - prev) / DAY_MS);
        st.streak.days = diffDays === 1 ? st.streak.days + 1 : 1;
      }
      st.streak.lastDay = today;
    },

    exportJSON: function () {
      return JSON.stringify(this.load(), null, 2);
    },

    importJSON: function (jsonStr) {
      var parsed = safeParse(jsonStr);
      state = parsed;
      this.save();
      return state;
    },

    resetAll: function () {
      state = createDefaultState();
      this.save();
      return state;
    }
  };

  var SRS = {
    /**
     * Активирует слова пройденного урока для повторения по SRS (due сразу).
     */
    activateLessonVocab: function (lessonId) {
      var st = Storage.load();
      var words = App.VOCAB || [];
      var now = Date.now();
      for (var i = 0; i < words.length; i++) {
        var w = words[i];
        if (w.lessonId === lessonId && !st.srs[w.id]) {
          st.srs[w.id] = {
            reps: 0,
            intervalDays: 0,
            ease: 2.5,
            dueAt: now,
            lapses: 0,
            lastRatedAt: 0
          };
        }
      }
      Storage.save();
    },

    getCardState: function (wordId) {
      var st = Storage.load();
      return st.srs[wordId] || null;
    },

    /**
     * Оценка карточки по алгоритму SM-2:
     * quality: 0 = Снова (Again), 1 = Трудно (Hard), 2 = Хорошо (Good), 3 = Легко (Easy)
     */
    rateCard: function (wordId, quality) {
      var st = Storage.load();
      var now = Date.now();
      var card = st.srs[wordId] || {
        reps: 0,
        intervalDays: 0,
        ease: 2.5,
        dueAt: now,
        lapses: 0,
        lastRatedAt: 0
      };

      if (quality === 0) {
        // Снова
        card.reps = 0;
        card.intervalDays = 0;
        card.lapses = (card.lapses || 0) + 1;
        card.ease = Math.max(1.3, card.ease - 0.2);
        card.dueAt = now + 5 * 60 * 1000; // через 5 минут
      } else if (quality === 1) {
        // Трудно
        card.reps = Math.max(1, card.reps);
        card.intervalDays = card.intervalDays < 1 ? 1 : Math.round(card.intervalDays * 1.2);
        card.ease = Math.max(1.3, card.ease - 0.15);
        card.dueAt = now + card.intervalDays * DAY_MS;
      } else if (quality === 2) {
        // Хорошо
        if (card.reps === 0) card.intervalDays = 1;
        else if (card.reps === 1) card.intervalDays = 3;
        else card.intervalDays = Math.round(card.intervalDays * card.ease);
        card.reps += 1;
        card.dueAt = now + card.intervalDays * DAY_MS;
      } else {
        // Легко
        if (card.reps === 0) card.intervalDays = 3;
        else if (card.reps === 1) card.intervalDays = 6;
        else card.intervalDays = Math.round(card.intervalDays * card.ease * 1.3);
        card.reps += 1;
        card.ease = Math.min(2.8, card.ease + 0.1);
        card.dueAt = now + card.intervalDays * DAY_MS;
      }

      card.lastRatedAt = now;
      st.srs[wordId] = card;
      Storage.touchActivity();
      Storage.save();
      return card;
    },

    getStats: function () {
      var st = Storage.load();
      var words = App.VOCAB || [];
      var lessons = App.LESSONS || [];
      var now = Date.now();

      var completedLessons = 0;
      for (var i = 0; i < lessons.length; i++) {
        if (st.lessons[lessons[i].id] && st.lessons[lessons[i].id].completed) {
          completedLessons++;
        }
      }

      var dueCount = 0;
      var learnedCount = 0;
      var activeCount = 0;
      for (var j = 0; j < words.length; j++) {
        var c = st.srs[words[j].id];
        if (c) {
          activeCount++;
          if (c.reps >= 1) learnedCount++;
          if (c.dueAt <= now) dueCount++;
        }
      }

      return {
        totalLessons: lessons.length,
        completedLessons: completedLessons,
        totalWords: words.length,
        activeWords: activeCount,
        learnedWords: learnedCount,
        dueWords: dueCount,
        streakDays: st.streak ? st.streak.days : 0
      };
    },

    getStudyQueue: function (filterMode, lessonFilter) {
      var st = Storage.load();
      var words = App.VOCAB || [];
      var now = Date.now();
      var unlockedMap = {};
      var lessons = App.LESSONS || [];
      for (var i = 0; i < lessons.length; i++) {
        unlockedMap[lessons[i].id] = Storage.isLessonUnlocked(lessons[i].id);
      }

      var result = words.filter(function (w) {
        if (lessonFilter && lessonFilter !== 'all' && w.lessonId !== lessonFilter) return false;
        var card = st.srs[w.id];
        if (filterMode === 'due') {
          if (card) return card.dueAt <= now;
          return Boolean(unlockedMap[w.lessonId]);
        }
        if (filterMode === 'unlocked') {
          return Boolean(card || unlockedMap[w.lessonId]);
        }
        return true; // 'all'
      });

      result.sort(function (a, b) {
        var ca = st.srs[a.id];
        var cb = st.srs[b.id];
        var da = ca ? ca.dueAt : 0;
        var db = cb ? cb.dueAt : 0;
        return da - db;
      });

      return result;
    }
  };

  App.Storage = Storage;
  App.SRS = SRS;
})(window);
