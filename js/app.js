(function (root) {
  'use strict';
  var App = (root.IvritApp = root.IvritApp || {});

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shuffle(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  var ui = {
    view: 'course', // 'course' | 'vocab' | 'labs' | 'cheatsheet'
    activeLessonId: null,
    lessonStep: 0, // 0..3
    practiceAnswers: {}, // { [lessonId]: { [qIdx]: { selected, showHint } } }
    quizAnswers: {},     // { [lessonId]: { [qIdx]: selected } }
    quizSubmitted: {},   // { [lessonId]: { score, total, passed } }

    // Vocab state
    vocabTab: 'cards', // 'cards' | 'test' | 'dict'
    vocabFilter: 'due', // 'due' | 'unlocked' | 'all'
    vocabLesson: 'all',
    showNiqqud: true,
    cardRevealed: false,
    currentWordId: null,
    dictSearch: '',
    vocabTest: { q: null, selected: null, score: 0, total: 0 },

    // Labs state
    labTab: 'prefixes', // 'prefixes' | 'parser' | 'syntax' | 'reader'
    prefixWordId: 'pw_melech',
    prefixModeId: 'art',
    prefixQuiz: { wordId: 'pw_adam', modeId: 'be_art', options: [], selected: null },
    parserIdx: 0,
    parserInput: null,
    parserChecked: false,
    syntaxIdx: 0,
    syntaxSelected: null,
    readerIdx: 0,
    readerWordIdx: 0,

    // Cheatsheet
    cheatIdx: 0
  };

  function getLessonById(id) {
    var list = App.LESSONS || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function getNextRecommendedLesson() {
    var list = App.LESSONS || [];
    for (var i = 0; i < list.length; i++) {
      var ls = App.Storage.getLessonState(list[i].id);
      if (!ls.completed) return list[i];
    }
    return list[0] || null;
  }

  function renderHebrew(text) {
    return ui.showNiqqud ? text : App.stripNiqqud(text);
  }

  // ===========================================================================
  // COURSE & LESSON VIEWS
  // ===========================================================================
  function renderCourseHome() {
    var stats = App.SRS.getStats();
    var pct = stats.totalLessons ? Math.round((stats.completedLessons / stats.totalLessons) * 100) : 0;
    var nextLesson = getNextRecommendedLesson();
    var freeMode = App.Storage.getState().freeMode;

    var html = '';
    html += '<section class="hero-banner">';
    html += '<div>';
    html += '<h1>Путь к экзамену по древнееврейскому</h1>';
    html += '<p>С нуля до уверенного морфологического и синтаксического разбора по учебникам Бэррика–Бузеница–Прокопенко (2020) и Прокопенко (2024).</p>';
    html += '<div class="progress-track" style="margin-bottom:0.75rem"><div class="progress-fill" style="width:' + pct + '%"></div></div>';
    html += '<div style="display:flex;flex-wrap:wrap;gap:0.55rem;align-items:center">';
    if (nextLesson) {
      html += '<button class="btn btn-primary" data-action="open-lesson" data-lesson="' + esc(nextLesson.id) + '">Продолжить: ' + esc(nextLesson.title.split('.')[0] + '.' + (nextLesson.title.split('.')[1] || '')) + '</button>';
    }
    html += '<button class="btn" data-action="goto-view" data-view="vocab">Повторить слова (' + stats.dueWords + ' к повтору)</button>';
    html += '<button class="btn" data-action="goto-view" data-view="labs">Тренажёры</button>';
    html += '</div>';
    if (freeMode) {
      html += '<div style="margin-top:0.55rem;font-size:0.82rem;color:var(--success);font-weight:600">Режим «Все темы открыты» активен — можно проходить любой урок выборочно.</div>';
    }
    html += '</div>';

    html += '<div class="stats-grid">';
    html += '<div class="stat-box"><div class="stat-value">' + stats.completedLessons + ' / ' + stats.totalLessons + '</div><div class="stat-label">Уроков освоено (' + pct + '%)</div></div>';
    html += '<div class="stat-box"><div class="stat-value">' + stats.learnedWords + ' / ' + stats.totalWords + '</div><div class="stat-label">Слов в активной памяти</div></div>';
    html += '<div class="stat-box"><div class="stat-value">' + stats.dueWords + '</div><div class="stat-label">Карточек SRS на сегодня</div></div>';
    html += '<div class="stat-box"><div class="stat-value">' + stats.streakDays + ' дн.</div><div class="stat-label">Серия занятий</div></div>';
    html += '</div>';
    html += '</section>';

    var blocks = App.BLOCKS || [];
    var lessons = App.LESSONS || [];
    for (var b = 0; b < blocks.length; b++) {
      var blk = blocks[b];
      var blkLessons = lessons.filter(function (l) { return l.blockId === blk.id; });
      if (!blkLessons.length) continue;

      html += '<section class="course-block">';
      html += '<div class="block-header">';
      html += '<div><span class="block-tag">' + esc(blk.tag) + '</span><h2>' + esc(blk.title) + '</h2><p style="margin:0.2rem 0 0;color:var(--ink-muted);font-size:0.9rem">' + esc(blk.desc) + '</p></div>';
      html += '</div>';

      html += '<div class="lesson-grid">';
      for (var i = 0; i < blkLessons.length; i++) {
        var l = blkLessons[i];
        var unlocked = App.Storage.isLessonUnlocked(l.id);
        var ls = App.Storage.getLessonState(l.id);
        var cardClass = 'lesson-card' + (ls.completed ? ' completed' : '') + (!unlocked ? ' locked' : '');
        html += '<article class="' + cardClass + '">';
        html += '<div>';
        html += '<div class="lesson-meta">';
        html += '<span>' + esc(l.textbookRef) + ' · ~' + l.estMinutes + ' мин</span>';
        if (ls.completed) {
          html += '<span class="badge badge-done">Освоено (' + ls.quizScore + '/' + ls.quizTotal + ')</span>';
        } else if (unlocked) {
          html += '<span class="badge badge-open">Доступно</span>';
        } else {
          html += '<span class="badge badge-lock">Сдайте прошлый урок</span>';
        }
        html += '</div>';
        html += '<h3 class="lesson-title">' + esc(l.title) + '</h3>';
        html += '<p class="lesson-sub">' + esc(l.subtitle) + '</p>';
        html += '</div>';

        html += '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem">';
        if (unlocked) {
          html += '<button class="btn ' + (ls.completed ? '' : 'btn-primary') + ' btn-sm" data-action="open-lesson" data-lesson="' + esc(l.id) + '">' + (ls.completed ? 'Повторить урок' : 'Начать урок') + '</button>';
        } else {
          html += '<button class="btn btn-sm" disabled>Закрыт</button>';
        }
        var wordsCount = (App.VOCAB || []).filter(function (w) { return w.lessonId === l.id; }).length;
        html += '<span style="font-size:0.78rem;color:var(--ink-muted)">Слов в теме: ' + wordsCount + '</span>';
        html += '</div>';
        html += '</article>';
      }
      html += '</div>';
      html += '</section>';
    }

    return html;
  }

  function renderLessonView(lesson) {
    var ls = App.Storage.getLessonState(lesson.id);
    var step = ui.lessonStep;
    var stepNames = ['1. Объяснение', '2. Разбор примеров', '3. Практика', '4. Мини-экзамен'];

    var html = '';
    html += '<div class="lesson-header-bar">';
    html += '<div>';
    html += '<button class="btn btn-sm" data-action="close-lesson">← Ко всем урокам</button>';
    html += '<h1 style="margin:0.55rem 0 0.2rem;font-size:1.35rem">' + esc(lesson.title) + '</h1>';
    html += '<div style="font-size:0.86rem;color:var(--ink-muted)">' + esc(lesson.textbookRef) + ' · ~' + lesson.estMinutes + ' мин</div>';
    html += '</div>';
    if (ls.completed) {
      html += '<span class="badge badge-done" style="font-size:0.85rem;padding:0.35rem 0.75rem">Урок освоен (' + ls.quizScore + '/' + ls.quizTotal + ')</span>';
    }
    html += '</div>';

    // 4-step stepper
    html += '<div class="stepper">';
    for (var s = 0; s < 4; s++) {
      var cls = 'step-btn' + (s === step ? ' active' : (s < step || ls.completed ? ' done' : ''));
      html += '<button class="' + cls + '" data-action="set-step" data-step="' + s + '">';
      html += '<span class="step-num">' + (s + 1) + '</span><span>' + stepNames[s].replace(/^\d+\.\s*/, '') + '</span></button>';
    }
    html += '</div>';

    if (step === 0) {
      html += renderLessonTheory(lesson);
    } else if (step === 1) {
      html += renderLessonExamples(lesson);
    } else if (step === 2) {
      html += renderLessonPractice(lesson);
    } else {
      html += renderLessonQuiz(lesson);
    }

    return html;
  }

  function renderLessonTheory(lesson) {
    var html = '';
    if (lesson.objectives && lesson.objectives.length) {
      html += '<div class="card" style="margin-bottom:1rem;background:var(--surface-warm)">';
      html += '<strong>Что вы освоите в этом уроке:</strong><ul style="margin:0.45rem 0 0;padding-left:1.2rem">';
      for (var i = 0; i < lesson.objectives.length; i++) {
        html += '<li>' + esc(lesson.objectives[i]) + '</li>';
      }
      html += '</ul></div>';
    }

    var cards = lesson.theoryCards || [];
    for (var c = 0; c < cards.length; c++) {
      var tc = cards[c];
      html += '<article class="theory-card">';
      html += '<h3>' + esc(tc.title) + '</h3>';
      html += '<div>' + tc.bodyHtml + '</div>';
      if (tc.callout) {
        var cCls = tc.callout.type === 'info' ? 'callout callout-info' : (tc.callout.type === 'tip' ? 'callout callout-tip' : 'callout');
        html += '<div class="' + cCls + '">' + tc.callout.text + '</div>';
      }
      html += '</article>';
    }

    html += '<div style="display:flex;justify-content:flex-end;gap:0.6rem;margin-top:1rem">';
    html += '<button class="btn btn-primary" data-action="set-step" data-step="1">Далее: разбор живых примеров →</button>';
    html += '</div>';
    return html;
  }

  function renderLessonExamples(lesson) {
    var html = '';
    html += '<div class="legend-bar">';
    html += '<span class="legend-item role-root">Корень / основа</span>';
    html += '<span class="legend-item role-article">Артикль</span>';
    html += '<span class="legend-item role-prep">Предлог</span>';
    html += '<span class="legend-item role-conj">Союз</span>';
    html += '<span class="legend-item role-prefix">Префикс / лицо</span>';
    html += '<span class="legend-item role-stem">Порода / грам. форма</span>';
    html += '<span class="legend-item role-suffix">Суффикс / окончание</span>';
    html += '<span class="legend-item role-marker">Частица / маркер</span>';
    html += '</div>';

    var exs = lesson.examples || [];
    for (var i = 0; i < exs.length; i++) {
      var ex = exs[i];
      html += '<div class="example-card">';
      html += '<div class="example-top">';
      html += '<div><div class="heb heb-lg" lang="he" dir="rtl">' + esc(ex.heb) + '</div>';
      html += '<div class="translit">' + esc(ex.translit) + '</div></div>';
      html += '<div style="text-align:right">';
      html += '<div style="font-size:0.84rem;color:var(--ink-muted)">Букв.: <em>' + esc(ex.lit) + '</em></div>';
      html += '<div style="font-weight:700;font-size:1rem">' + esc(ex.ru) + '</div>';
      html += '</div></div>';

      if (ex.parts && ex.parts.length) {
        html += '<div class="morpheme-row">';
        for (var p = 0; p < ex.parts.length; p++) {
          var part = ex.parts[p];
          html += '<div class="morpheme-chip role-' + esc(part.role || 'root') + '">';
          html += '<span class="m-heb" lang="he" dir="rtl">' + esc(part.text) + '</span>';
          html += '<span class="m-lbl">' + esc(part.label) + '</span>';
          html += '</div>';
        }
        html += '</div>';
      }
      if (ex.note) {
        html += '<div style="font-size:0.88rem;color:var(--ink-muted)">' + esc(ex.note) + '</div>';
      }
      html += '</div>';
    }

    var lessonWords = (App.VOCAB || []).filter(function (w) { return w.lessonId === lesson.id; });
    if (lessonWords.length) {
      html += '<div class="card" style="margin-top:1rem">';
      html += '<h3 style="margin-top:0">Ключевые слова этого урока (' + lessonWords.length + ')</h3>';
      html += '<div class="table-wrap"><table class="grammar-table"><thead><tr><th>Слово</th><th>Транслит.</th><th>Перевод</th><th>Примечание</th></tr></thead><tbody>';
      for (var w = 0; w < lessonWords.length; w++) {
        var wd = lessonWords[w];
        html += '<tr><td class="heb-cell">' + esc(wd.heb) + '</td><td class="translit">' + esc(wd.translit) + '</td><td><strong>' + esc(wd.ru) + '</strong> <small>(' + esc(wd.pos) + (wd.gender ? ' ' + esc(wd.gender) : '') + ')</small></td><td style="font-size:0.84rem;color:var(--ink-muted)">' + esc(wd.mnemonic || wd.note || '') + '</td></tr>';
      }
      html += '</tbody></table></div></div>';
    }

    html += '<div style="display:flex;justify-content:space-between;gap:0.6rem;margin-top:1rem">';
    html += '<button class="btn" data-action="set-step" data-step="0">← Назад к теории</button>';
    html += '<button class="btn btn-primary" data-action="set-step" data-step="2">Далее: закрепить на практике →</button>';
    html += '</div>';
    return html;
  }

  function renderLessonPractice(lesson) {
    var items = lesson.practice || [];
    var ansMap = ui.practiceAnswers[lesson.id] || {};
    var html = '<div class="card" style="margin-bottom:1rem;background:var(--surface-warm)"><strong>Тренировка с подсказками:</strong> отвечайте без страха ошибиться — после каждого клика вы увидите разбор правила.</div>';

    for (var i = 0; i < items.length; i++) {
      var q = items[i];
      var st = ansMap[i] || {};
      html += '<div class="question-card">';
      html += '<div style="font-weight:700">Задание ' + (i + 1) + ' из ' + items.length + '</div>';
      html += '<p style="margin:0.35rem 0">' + esc(q.prompt) + '</p>';
      if (q.heb) {
        html += '<div class="q-heb-box"><span class="heb heb-lg" lang="he" dir="rtl">' + esc(q.heb) + '</span></div>';
      }
      if (q.hint) {
        html += '<div><button class="btn btn-sm btn-ghost" data-action="toggle-hint" data-qidx="' + i + '">' + (st.showHint ? 'Скрыть подсказку' : 'Показать подсказку') + '</button></div>';
        if (st.showHint) {
          html += '<div class="hint-box">' + esc(q.hint) + '</div>';
        }
      }
      html += '<div class="options-grid">';
      for (var o = 0; o < q.options.length; o++) {
        var oCls = 'option-btn';
        if (st.selected !== undefined) {
          if (o === q.correctIndex) oCls += ' selected-correct';
          else if (o === st.selected) oCls += ' selected-wrong';
        }
        html += '<button class="' + oCls + '" data-action="answer-practice" data-qidx="' + i + '" data-oidx="' + o + '">' + esc(q.options[o]) + '</button>';
      }
      html += '</div>';
      if (st.selected !== undefined) {
        var isOk = st.selected === q.correctIndex;
        html += '<div class="feedback-box ' + (isOk ? 'feedback-ok' : 'feedback-err') + '">';
        html += '<strong>' + (isOk ? 'Верно! ' : 'Не совсем. ') + '</strong>' + esc(q.explain);
        html += '</div>';
      }
      html += '</div>';
    }

    html += '<div style="display:flex;justify-content:space-between;gap:0.6rem;margin-top:1rem">';
    html += '<button class="btn" data-action="set-step" data-step="1">← Назад к примерам</button>';
    html += '<button class="btn btn-primary" data-action="set-step" data-step="3">Перейти к мини-экзамену →</button>';
    html += '</div>';
    return html;
  }

  function renderLessonQuiz(lesson) {
    var items = lesson.quiz || [];
    var qAns = ui.quizAnswers[lesson.id] || {};
    var res = ui.quizSubmitted[lesson.id];

    var html = '<div class="card" style="margin-bottom:1rem;background:var(--surface-warm)"><strong>Контрольный мини-экзамен:</strong> наберите от <strong>75%</strong>, чтобы закрепить тему, разблокировать следующий урок и добавить слова темы в интервальное повторение.</div>';

    for (var i = 0; i < items.length; i++) {
      var q = items[i];
      var chosen = qAns[i];
      html += '<div class="question-card">';
      html += '<div style="font-weight:700">Вопрос ' + (i + 1) + ' из ' + items.length + '</div>';
      html += '<p style="margin:0.35rem 0">' + esc(q.prompt) + '</p>';
      if (q.heb) {
        html += '<div class="q-heb-box"><span class="heb heb-lg" lang="he" dir="rtl">' + esc(q.heb) + '</span></div>';
      }
      html += '<div class="options-grid">';
      for (var o = 0; o < q.options.length; o++) {
        var oCls = 'option-btn';
        if (res) {
          if (o === q.correctIndex) oCls += ' selected-correct';
          else if (o === chosen) oCls += ' selected-wrong';
        } else if (o === chosen) {
          oCls += ' selected-correct';
        }
        html += '<button class="' + oCls + '" ' + (res ? 'disabled ' : '') + 'data-action="select-quiz" data-qidx="' + i + '" data-oidx="' + o + '">' + esc(q.options[o]) + '</button>';
      }
      html += '</div>';
      if (res) {
        var ok = chosen === q.correctIndex;
        html += '<div class="feedback-box ' + (ok ? 'feedback-ok' : 'feedback-err') + '"><strong>' + (ok ? 'Верно! ' : 'Ошибка. ') + '</strong>' + esc(q.explain) + '</div>';
      }
      html += '</div>';
    }

    if (!res) {
      var answeredCount = Object.keys(qAns).length;
      html += '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.6rem">';
      html += '<button class="btn" data-action="set-step" data-step="2">← Назад к практике</button>';
      html += '<button class="btn btn-success" ' + (answeredCount < items.length ? 'disabled ' : '') + 'data-action="submit-quiz">Проверить тест (' + answeredCount + '/' + items.length + ')</button>';
      html += '</div>';
    } else {
      var pct = Math.round((res.score / res.total) * 100);
      html += '<div class="card" style="border-width:2px;border-color:' + (res.passed ? 'var(--success)' : 'var(--accent)') + '">';
      html += '<h3 style="margin-top:0">Результат: ' + res.score + ' из ' + res.total + ' (' + pct + '%)</h3>';
      if (res.passed) {
        html += '<p style="color:var(--success);font-weight:600">Отлично! Тема зачтена, следующий урок открыт, а лексика урока добавлена в тренажёр SRS.</p>';
      } else {
        html += '<p style="color:var(--accent);font-weight:600">Нужно минимум 75%. Просмотрите объяснения выше и попробуйте ещё раз!</p>';
      }
      html += '<div style="display:flex;flex-wrap:wrap;gap:0.6rem">';
      html += '<button class="btn" data-action="retry-quiz">Пройти заново</button>';
      var list = App.LESSONS || [];
      var next = null;
      for (var k = 0; k < list.length; k++) {
        if (list[k].id === lesson.id && k + 1 < list.length) {
          next = list[k + 1];
          break;
        }
      }
      if (next && App.Storage.isLessonUnlocked(next.id)) {
        html += '<button class="btn btn-primary" data-action="open-lesson" data-lesson="' + esc(next.id) + '">Следующий урок →</button>';
      } else {
        html += '<button class="btn btn-primary" data-action="close-lesson">Вернуться к карте курса</button>';
      }
      html += '</div></div>';
    }

    return html;
  }

  // ===========================================================================
  // VOCABULARY & SRS VIEW
  // ===========================================================================
  function ensureCurrentVocabWord() {
    var queue = App.SRS.getStudyQueue(ui.vocabFilter, ui.vocabLesson);
    if (!queue.length) {
      ui.currentWordId = null;
      return { queue: [], word: null };
    }
    var found = null;
    for (var i = 0; i < queue.length; i++) {
      if (queue[i].id === ui.currentWordId) {
        found = queue[i];
        break;
      }
    }
    if (!found) {
      found = queue[0];
      ui.currentWordId = found.id;
      ui.cardRevealed = false;
    }
    return { queue: queue, word: found };
  }

  function generateVocabTestQuestion() {
    var pool = App.SRS.getStudyQueue(ui.vocabFilter === 'due' ? 'unlocked' : ui.vocabFilter, ui.vocabLesson);
    if (pool.length < 4) pool = App.VOCAB || [];
    var target = pool[Math.floor(Math.random() * pool.length)];
    var distractors = shuffle(pool.filter(function (w) { return w.id !== target.id; })).slice(0, 3);
    var opts = shuffle([target].concat(distractors));
    ui.vocabTest.q = { target: target, options: opts };
    ui.vocabTest.selected = null;
  }

  function renderVocabView() {
    var html = '<div class="toolbar">';
    html += '<div class="subtabs">';
    html += '<button class="subtab-btn ' + (ui.vocabTab === 'cards' ? 'active' : '') + '" data-action="vocab-tab" data-tab="cards">Карточки (SRS)</button>';
    html += '<button class="subtab-btn ' + (ui.vocabTab === 'test' ? 'active' : '') + '" data-action="vocab-tab" data-tab="test">Быстрый тест (4 варианта)</button>';
    html += '<button class="subtab-btn ' + (ui.vocabTab === 'dict' ? 'active' : '') + '" data-action="vocab-tab" data-tab="dict">Словарь (' + (App.VOCAB || []).length + ')</button>';
    html += '</div>';

    html += '<div class="filter-row">';
    html += '<label class="toggle-pill"><input type="checkbox" id="toggle-niqqud" ' + (ui.showNiqqud ? 'checked' : '') + '> Огласовки (никкуд)</label>';
    html += '<select id="vocab-lesson-select">';
    html += '<option value="all">Все уроки</option>';
    var lessons = App.LESSONS || [];
    for (var i = 0; i < lessons.length; i++) {
      var l = lessons[i];
      var hasWords = (App.VOCAB || []).some(function (w) { return w.lessonId === l.id; });
      if (!hasWords) continue;
      html += '<option value="' + esc(l.id) + '" ' + (ui.vocabLesson === l.id ? 'selected' : '') + '>' + esc(l.title.split('.')[0] + '.' + (l.title.split('.')[1] || '')) + '</option>';
    }
    html += '</select>';
    html += '</div></div>';

    if (ui.vocabTab === 'cards') {
      html += '<div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-bottom:1rem;justify-content:center">';
      var filters = [
        { id: 'due', label: 'К повторению сейчас' },
        { id: 'unlocked', label: 'Открытые уроки' },
        { id: 'all', label: 'Вся база слов' }
      ];
      for (var f = 0; f < filters.length; f++) {
        html += '<button class="btn btn-sm ' + (ui.vocabFilter === filters[f].id ? 'btn-primary' : '') + '" data-action="vocab-filter" data-filter="' + filters[f].id + '">' + filters[f].label + '</button>';
      }
      html += '</div>';

      var res = ensureCurrentVocabWord();
      if (!res.word) {
        html += '<div class="card" style="text-align:center;max-width:560px;margin:0 auto">';
        html += '<h3>На сейчас все слова повторены!</h3>';
        html += '<p style="color:var(--ink-muted)">Переключитесь на «Вся база слов» или пройдите новый урок, чтобы добавить свежую лексику.</p>';
        html += '<button class="btn btn-primary" data-action="vocab-filter" data-filter="all">Показать всю базу слов</button>';
        html += '</div>';
      } else {
        var wd = res.word;
        var cardSt = App.SRS.getCardState(wd.id);
        html += '<div class="flashcard">';
        html += '<div style="display:flex;justify-content:space-between;font-size:0.8rem;color:var(--ink-muted);margin-bottom:0.75rem">';
        html += '<span>' + esc(wd.chapter) + ' · ' + esc(wd.pos) + (wd.gender ? ' (' + esc(wd.gender) + ')' : '') + '</span>';
        html += '<span>В очереди: ' + res.queue.length + (cardSt ? ' · интервал ' + cardSt.intervalDays + ' дн.' : ' · новое') + '</span>';
        html += '</div>';

        html += '<div class="heb heb-xl" lang="he" dir="rtl">' + esc(renderHebrew(wd.heb)) + '</div>';
        if (ui.showNiqqud) {
          html += '<div class="translit">' + esc(wd.translit) + '</div>';
        }

        if (!ui.cardRevealed) {
          html += '<div style="margin-top:1.4rem"><button class="btn btn-primary" data-action="reveal-card">Показать перевод и разбор</button></div>';
        } else {
          html += '<div class="flashcard-answer">';
          html += '<div style="font-size:1.25rem;font-weight:700;margin-bottom:0.35rem">' + esc(wd.ru) + '</div>';
          if (wd.plural) html += '<div style="font-size:0.9rem">Мн. ч.: <span class="heb-inline" lang="he" dir="rtl">' + esc(wd.plural) + '</span></div>';
          if (wd.root) html += '<div style="font-size:0.9rem">Корень: <span class="heb-inline" lang="he" dir="rtl">' + esc(wd.root) + '</span></div>';
          if (wd.mnemonic || wd.note) {
            html += '<div class="callout callout-info" style="text-align:left">' + esc(wd.mnemonic || wd.note) + '</div>';
          }
          html += '<div class="srs-buttons">';
          html += '<button class="srs-btn again" data-action="rate-card" data-q="0">Снова<small>через 5 мин</small></button>';
          html += '<button class="srs-btn hard"  data-action="rate-card" data-q="1">Трудно<small>1–2 дн.</small></button>';
          html += '<button class="srs-btn good"  data-action="rate-card" data-q="2">Хорошо<small>1–3+ дн.</small></button>';
          html += '<button class="srs-btn easy"  data-action="rate-card" data-q="3">Легко<small>3–6+ дн.</small></button>';
          html += '</div>';
          html += '</div>';
        }
        html += '</div>';
      }
    } else if (ui.vocabTab === 'test') {
      if (!ui.vocabTest.q) generateVocabTestQuestion();
      var vt = ui.vocabTest.q;
      html += '<div class="card" style="max-width:640px;margin:0 auto">';
      html += '<div style="display:flex;justify-content:space-between;align-items:center">';
      html += '<strong>Счёт серии: ' + ui.vocabTest.score + ' / ' + ui.vocabTest.total + '</strong>';
      html += '<span style="font-size:0.84rem;color:var(--ink-muted)">' + esc(vt.target.chapter) + ' · ' + esc(vt.target.pos) + '</span>';
      html += '</div>';
      html += '<div class="q-heb-box"><div class="heb heb-xl" lang="he" dir="rtl">' + esc(renderHebrew(vt.target.heb)) + '</div>';
      if (ui.showNiqqud) html += '<div class="translit">' + esc(vt.target.translit) + '</div>';
      html += '</div>';

      html += '<div class="options-grid">';
      for (var k = 0; k < vt.options.length; k++) {
        var opt = vt.options[k];
        var bCls = 'option-btn';
        if (ui.vocabTest.selected !== null) {
          if (opt.id === vt.target.id) bCls += ' selected-correct';
          else if (opt.id === ui.vocabTest.selected) bCls += ' selected-wrong';
        }
        html += '<button class="' + bCls + '" ' + (ui.vocabTest.selected !== null ? 'disabled ' : '') + 'data-action="answer-vocab-test" data-wid="' + esc(opt.id) + '">' + esc(opt.ru) + '</button>';
      }
      html += '</div>';
      if (ui.vocabTest.selected !== null) {
        var isRight = ui.vocabTest.selected === vt.target.id;
        html += '<div class="feedback-box ' + (isRight ? 'feedback-ok' : 'feedback-err') + '">';
        html += '<strong>' + (isRight ? 'Верно! ' : 'Правильный ответ: ' + esc(vt.target.ru) + '. ') + '</strong>';
        if (vt.target.mnemonic || vt.target.note) html += esc(vt.target.mnemonic || vt.target.note);
        html += '</div>';
        html += '<div style="margin-top:0.85rem;text-align:right"><button class="btn btn-primary" data-action="next-vocab-test">Следующее слово →</button></div>';
      }
      html += '</div>';
    } else {
      // Dictionary table
      var query = (ui.dictSearch || '').trim().toLowerCase();
      var list = (App.VOCAB || []).filter(function (w) {
        if (ui.vocabLesson !== 'all' && w.lessonId !== ui.vocabLesson) return false;
        if (!query) return true;
        return (
          w.ru.toLowerCase().indexOf(query) !== -1 ||
          w.translit.toLowerCase().indexOf(query) !== -1 ||
          w.heb.indexOf(query) !== -1 ||
          App.stripNiqqud(w.heb).indexOf(query) !== -1
        );
      });
      html += '<div style="margin-bottom:0.85rem"><input type="search" id="dict-search-input" style="width:100%;max-width:420px" placeholder="Поиск по русскому, ивриту или транслитерации..." value="' + esc(ui.dictSearch) + '"></div>';
      html += '<div class="card"><div class="table-wrap"><table class="grammar-table">';
      html += '<thead><tr><th>Иврит</th><th>Транслит.</th><th>Перевод</th><th>Часть речи / Заметка</th></tr></thead><tbody>';
      for (var d = 0; d < list.length; d++) {
        var row = list[d];
        html += '<tr><td class="heb-cell">' + esc(renderHebrew(row.heb)) + '</td><td class="translit">' + esc(row.translit) + '</td><td><strong>' + esc(row.ru) + '</strong></td><td style="font-size:0.84rem;color:var(--ink-muted)">' + esc(row.chapter + ' · ' + row.pos + (row.gender ? ' ' + row.gender : '')) + (row.mnemonic || row.note ? '<br>' + esc(row.mnemonic || row.note) : '') + '</td></tr>';
      }
      html += '</tbody></table></div></div>';
    }

    return html;
  }

  // ===========================================================================
  // INTERACTIVE LABS VIEW
  // ===========================================================================
  function generatePrefixQuiz(wordId, modeId) {
    var words = App.DRILLS.prefixWords;
    var w = words.filter(function (x) { return x.id === wordId; })[0] || words[0];
    var modes = App.DRILLS.prefixModes;
    var m = modes.filter(function (x) { return x.id === modeId; })[0] || modes[0];
    var correct = w.forms[m.id].out;

    // Collect distractors from other modes of the same word
    var allForms = [];
    for (var i = 0; i < modes.length; i++) {
      var candidate = w.forms[modes[i].id].out;
      if (candidate !== correct && allForms.indexOf(candidate) === -1) {
        allForms.push(candidate);
      }
    }
    var opts = shuffle([correct].concat(shuffle(allForms).slice(0, 3)));
    ui.prefixQuiz = { wordId: w.id, modeId: m.id, options: opts, selected: null };
  }

  function initParserInput() {
    ui.parserInput = {
      prefix: 'Нет',
      stem: 'Каль (Qal)',
      form: 'Перфект',
      person: 'III',
      gender: 'м',
      number: 'ед',
      root: ''
    };
    ui.parserChecked = false;
  }

  function renderLabsView() {
    var html = '<div class="subtabs">';
    html += '<button class="subtab-btn ' + (ui.labTab === 'prefixes' ? 'active' : '') + '" data-action="lab-tab" data-tab="prefixes">1. Конструктор приставок</button>';
    html += '<button class="subtab-btn ' + (ui.labTab === 'parser' ? 'active' : '') + '" data-action="lab-tab" data-tab="parser">2. 8-колоночный разбор (Гл. 18)</button>';
    html += '<button class="subtab-btn ' + (ui.labTab === 'syntax' ? 'active' : '') + '" data-action="lab-tab" data-tab="syntax">3. Синтаксис: Точка R и жанры</button>';
    html += '<button class="subtab-btn ' + (ui.labTab === 'reader' ? 'active' : '') + '" data-action="lab-tab" data-tab="reader">4. Пословный разбор стихов</button>';
    html += '</div>';

    if (ui.labTab === 'prefixes') {
      var words = App.DRILLS.prefixWords;
      var modes = App.DRILLS.prefixModes;
      var curW = words.filter(function (w) { return w.id === ui.prefixWordId; })[0] || words[0];
      var curF = curW.forms[ui.prefixModeId];

      html += '<div class="card">';
      html += '<h2 style="margin-top:0">Интерактивный конструктор приставок (Гл. 6–8)</h2>';
      html += '<p style="color:var(--ink-muted);margin-top:0">Выберите слово и приставку, чтобы увидеть точную огласовку и фонетическое объяснение.</p>';
      html += '<div class="parser-grid">';
      html += '<div class="parser-field"><label>Базовое слово</label><select id="prefix-word-select">';
      for (var i = 0; i < words.length; i++) {
        html += '<option value="' + esc(words[i].id) + '" ' + (words[i].id === curW.id ? 'selected' : '') + '>' + esc(words[i].base + ' — ' + words[i].ru + ' (' + words[i].type + ')') + '</option>';
      }
      html += '</select></div>';
      html += '<div class="parser-field"><label>Приставка / комбинация</label><select id="prefix-mode-select">';
      for (var j = 0; j < modes.length; j++) {
        html += '<option value="' + esc(modes[j].id) + '" ' + (modes[j].id === ui.prefixModeId ? 'selected' : '') + '>' + esc(modes[j].label) + '</option>';
      }
      html += '</select></div>';
      html += '</div>';

      html += '<div class="q-heb-box" style="display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:1.25rem">';
      html += '<div><div style="font-size:0.78rem;color:var(--ink-muted)">Основа</div><span class="heb heb-lg" lang="he" dir="rtl">' + esc(curW.base) + '</span></div>';
      html += '<div style="font-size:1.5rem">→</div>';
      html += '<div><div style="font-size:0.78rem;color:var(--ink-muted)">Результат: ' + esc(curF.ru) + '</div><span class="heb heb-xl" style="color:var(--primary)" lang="he" dir="rtl">' + esc(curF.out) + '</span></div>';
      html += '</div>';
      html += '<div class="callout callout-info"><strong>Почему именно так:</strong> ' + esc(curF.rule) + '</div>';
      html += '</div>';

      // Mini-drill on prefixes
      if (!ui.prefixQuiz.options.length) generatePrefixQuiz(ui.prefixQuiz.wordId, ui.prefixQuiz.modeId);
      var pqW = words.filter(function (w) { return w.id === ui.prefixQuiz.wordId; })[0] || words[0];
      var pqM = modes.filter(function (m) { return m.id === ui.prefixQuiz.modeId; })[0] || modes[0];
      var pqAns = pqW.forms[pqM.id];

      html += '<div class="card" style="margin-top:1rem">';
      html += '<h3 style="margin-top:0">Самопроверка: соберите форму</h3>';
      html += '<p>Сложите: <strong>' + esc(pqM.label) + '</strong> + <span class="heb-inline" lang="he" dir="rtl">' + esc(pqW.base) + '</span> («' + esc(pqW.ru) + '», тип: ' + esc(pqW.type) + ')</p>';
      html += '<div class="options-grid">';
      for (var o = 0; o < ui.prefixQuiz.options.length; o++) {
        var opt = ui.prefixQuiz.options[o];
        var cls = 'option-btn';
        if (ui.prefixQuiz.selected !== null) {
          if (opt === pqAns.out) cls += ' selected-correct';
          else if (opt === ui.prefixQuiz.selected) cls += ' selected-wrong';
        }
        html += '<button class="' + cls + '" style="text-align:center" data-action="answer-prefix-quiz" data-val="' + esc(opt) + '"><span class="heb heb-md" lang="he" dir="rtl">' + esc(opt) + '</span></button>';
      }
      html += '</div>';
      if (ui.prefixQuiz.selected !== null) {
        var ok = ui.prefixQuiz.selected === pqAns.out;
        html += '<div class="feedback-box ' + (ok ? 'feedback-ok' : 'feedback-err') + '"><strong>' + (ok ? 'Верно! ' : 'Правильно: ' + esc(pqAns.out) + '. ') + '</strong>' + esc(pqAns.rule) + '</div>';
        html += '<div style="margin-top:0.75rem;text-align:right"><button class="btn btn-primary btn-sm" data-action="next-prefix-quiz">Следующая комбинация →</button></div>';
      }
      html += '</div>';
    } else if (ui.labTab === 'parser') {
      var cases = App.DRILLS.verbParserCases;
      var item = cases[ui.parserIdx] || cases[0];
      if (!ui.parserInput) initParserInput();
      var inp = ui.parserInput;

      html += '<div class="card">';
      html += '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.5rem">';
      html += '<h2 style="margin:0">8-колоночный парсер глагола (Глава 18)</h2>';
      html += '<span class="badge badge-open">' + esc(item.level) + ' · Пример ' + (ui.parserIdx + 1) + ' из ' + cases.length + '</span>';
      html += '</div>';

      html += '<div class="q-heb-box"><div class="heb heb-xl" lang="he" dir="rtl">' + esc(item.word) + '</div></div>';

      html += '<div class="parser-grid">';
      var selects = [
        { key: 'prefix', label: '2. Префикс', opts: ['Нет', 'ו-последовательное', 'ו-соединительное', 'Предлог (לְ)', 'Вопросит. (הֲ)', 'Артикль'] },
        { key: 'stem', label: '3. Порода', opts: ['Каль (Qal)', 'Нифаль', 'Пиель', 'Пуаль', 'Хифиль', 'Хофаль', 'Хитпаель'] },
        { key: 'form', label: '4. Аналит. форма', opts: ['Перфект', 'Имперфект', 'Имперфект (wayyiqtol)', 'Императив', 'Причастие (акт.)', 'Причастие (пасс.)', 'Инфинитив сопряжённый', 'Инфинитив абсолютный'] },
        { key: 'person', label: '5. Лицо', opts: ['I', 'II', 'III', '—'] },
        { key: 'gender', label: '6. Род', opts: ['м', 'ж', 'общ', '—'] },
        { key: 'number', label: '7. Число', opts: ['ед', 'мн', '—'] }
      ];

      for (var s = 0; s < selects.length; s++) {
        var sel = selects[s];
        html += '<div class="parser-field"><label>' + sel.label + '</label><select class="parser-select" data-key="' + sel.key + '">';
        for (var oi = 0; oi < sel.opts.length; oi++) {
          html += '<option value="' + esc(sel.opts[oi]) + '" ' + (inp[sel.key] === sel.opts[oi] ? 'selected' : '') + '>' + esc(sel.opts[oi]) + '</option>';
        }
        html += '</select></div>';
      }
      html += '<div class="parser-field"><label>8. Корень (напр. שׁמר)</label><input type="text" id="parser-root-input" dir="rtl" value="' + esc(inp.root) + '" placeholder="необяз. для проверки"></div>';
      html += '</div>';

      html += '<div style="display:flex;flex-wrap:wrap;gap:0.55rem;justify-content:space-between">';
      html += '<div style="display:flex;gap:0.5rem"><button class="btn btn-sm" data-action="prev-parser">← Пред.</button><button class="btn btn-sm" data-action="next-parser">След. слово →</button></div>';
      html += '<button class="btn btn-primary" data-action="check-parser">Проверить разбор по таблице</button>';
      html += '</div>';

      if (ui.parserChecked) {
        var keysToCheck = ['prefix', 'stem', 'form', 'person', 'gender', 'number'];
        var matchCount = 0;
        for (var kc = 0; kc < keysToCheck.length; kc++) {
          var kName = keysToCheck[kc];
          if (inp[kName] === item[kName]) matchCount++;
        }
        var rootOk = !inp.root.trim() || App.stripNiqqud(inp.root.trim()).replace(/ש/g, 'ש') === App.stripNiqqud(item.root);

        html += '<div class="feedback-box ' + (matchCount === 6 && rootOk ? 'feedback-ok' : 'feedback-err') + '" style="margin-top:1rem">';
        html += '<strong>Совпало параметров: ' + matchCount + ' из 6.</strong> ' + esc(item.explain);
        html += '</div>';

        html += '<div class="table-wrap" style="margin-top:0.75rem"><table class="grammar-table"><thead><tr><th>1. Слово</th><th>2. Префикс</th><th>3. Порода</th><th>4. Форма</th><th>5. Лицо</th><th>6. Род</th><th>7. Чис.</th><th>8. Корень и Значение</th></tr></thead><tbody>';
        html += '<tr><td class="heb-cell">' + esc(item.word) + '</td><td>' + esc(item.prefix) + '</td><td><strong>' + esc(item.stem) + '</strong></td><td><strong>' + esc(item.form) + '</strong></td><td>' + esc(item.person) + '</td><td>' + esc(item.gender) + '</td><td>' + esc(item.number) + '</td><td><span class="heb-inline">' + esc(item.root) + '</span> — ' + esc(item.meaning) + '</td></tr>';
        html += '</tbody></table></div>';
      }

      html += '</div>';
    } else if (ui.labTab === 'syntax') {
      var synList = App.DRILLS.syntaxCases;
      var sc = synList[ui.syntaxIdx] || synList[0];
      html += '<div class="card">';
      html += '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.5rem">';
      html += '<h2 style="margin:0">Синтаксический анализатор: Точка R и 6 типов текста</h2>';
      html += '<span class="badge badge-open">' + esc(sc.ref) + ' (' + (ui.syntaxIdx + 1) + '/' + synList.length + ')</span>';
      html += '</div>';

      html += '<div class="q-heb-box"><div class="heb heb-lg" lang="he" dir="rtl">' + esc(sc.heb) + '</div></div>';
      html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0.6rem;margin-bottom:0.85rem">';
      html += '<div class="stat-box"><div class="stat-label">Тип текста</div><div style="font-weight:700">' + esc(sc.textType) + '</div></div>';
      html += '<div class="stat-box"><div class="stat-label">Позиция точки R</div><div style="font-weight:700">' + esc(sc.rLocation) + '</div></div>';
      html += '<div class="stat-box"><div class="stat-label">Ключевая форма</div><div style="font-weight:700">' + esc(sc.focusForm) + '</div></div>';
      html += '</div>';

      html += '<p style="font-weight:700">' + esc(sc.question) + '</p>';
      html += '<div class="options-grid">';
      for (var si = 0; si < sc.options.length; si++) {
        var sCls = 'option-btn';
        if (ui.syntaxSelected !== null) {
          if (si === sc.correctIndex) sCls += ' selected-correct';
          else if (si === ui.syntaxSelected) sCls += ' selected-wrong';
        }
        html += '<button class="' + sCls + '" data-action="answer-syntax" data-oidx="' + si + '">' + esc(sc.options[si]) + '</button>';
      }
      html += '</div>';

      if (ui.syntaxSelected !== null) {
        var sOk = ui.syntaxSelected === sc.correctIndex;
        html += '<div class="feedback-box ' + (sOk ? 'feedback-ok' : 'feedback-err') + '"><strong>' + (sOk ? 'Верно! ' : 'Разбор: ') + '</strong>' + esc(sc.explain) + '</div>';
      }

      html += '<div style="display:flex;justify-content:space-between;margin-top:1rem">';
      html += '<button class="btn btn-sm" data-action="prev-syntax">← Пред. отрывок</button>';
      html += '<button class="btn btn-sm btn-primary" data-action="next-syntax">Следующий отрывок →</button>';
      html += '</div>';
      html += '</div>';
    } else {
      // Interactive verse reader
      var verses = App.DRILLS.verseReader;
      var vr = verses[ui.readerIdx] || verses[0];
      var activeW = vr.words[ui.readerWordIdx] || vr.words[0];

      html += '<div class="card">';
      html += '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.75rem">';
      html += '<h2 style="margin:0">' + esc(vr.ref) + ' — кликните по любому слову для разбора</h2>';
      html += '<div style="display:flex;gap:0.4rem">';
      for (var vi = 0; vi < verses.length; vi++) {
        html += '<button class="btn btn-sm ' + (vi === ui.readerIdx ? 'btn-primary' : '') + '" data-action="pick-verse" data-idx="' + vi + '">' + esc(verses[vi].ref.split(' ')[0] + ' ' + verses[vi].ref.split(' ')[1]) + '</button>';
      }
      html += '</div></div>';

      html += '<div class="morpheme-row" style="background:var(--surface-warm);padding:1rem;border-radius:var(--radius-sm);border:1px solid var(--border)">';
      for (var wi = 0; wi < vr.words.length; wi++) {
        var isSel = wi === ui.readerWordIdx;
        html += '<button class="morpheme-chip ' + (isSel ? 'role-article' : 'role-root') + '" style="cursor:pointer;' + (isSel ? 'box-shadow:0 0 0 2px var(--primary)' : '') + '" data-action="pick-verse-word" data-widx="' + wi + '">';
        html += '<span class="m-heb" lang="he" dir="rtl">' + esc(vr.words[wi].w) + '</span>';
        html += '<span class="m-lbl">Слово ' + (wi + 1) + '</span>';
        html += '</button>';
      }
      html += '</div>';

      html += '<p style="font-size:0.96rem"><strong>Синодальный/буквальный перевод:</strong> ' + esc(vr.translation) + '</p>';

      html += '<div class="callout callout-info">';
      html += '<div class="heb heb-md" lang="he" dir="rtl" style="margin-bottom:0.3rem">' + esc(activeW.w) + '</div>';
      html += '<div><strong>Морфология:</strong> ' + esc(activeW.morph) + '</div>';
      html += '<div><strong>Синтаксическая роль:</strong> ' + esc(activeW.syn) + '</div>';
      html += '</div>';
      html += '</div>';
    }

    return html;
  }

  // ===========================================================================
  // CHEATSHEET VIEW
  // ===========================================================================
  function renderCheatsheetView() {
    var sheets = App.CHEATSHEETS || [];
    var html = '<div class="toolbar">';
    html += '<div class="subtabs">';
    for (var i = 0; i < sheets.length; i++) {
      html += '<button class="subtab-btn ' + (i === ui.cheatIdx ? 'active' : '') + '" data-action="pick-cheat" data-idx="' + i + '">' + esc(sheets[i].title) + '</button>';
    }
    html += '</div>';
    html += '<button class="btn btn-sm" onclick="window.print()">Печать / Сохранить PDF</button>';
    html += '</div>';

    var cur = sheets[ui.cheatIdx] || sheets[0];
    if (cur) {
      html += '<div class="cheat-grid">';
      for (var k = 0; k < cur.items.length; k++) {
        html += '<article class="theory-card" style="margin-bottom:0"><h3>' + esc(cur.items[k].heading) + '</h3>' + cur.items[k].html + '</article>';
      }
      html += '</div>';
    }
    return html;
  }

  // ===========================================================================
  // MODAL (BACKUP / SHARE / RESET)
  // ===========================================================================
  function openProgressModal() {
    var modal = document.getElementById('progress-modal');
    var body = document.getElementById('modal-body-content');
    if (!modal || !body) return;

    var stats = App.SRS.getStats();
    var json = App.Storage.exportJSON();
    var html = '';
    html += '<p style="margin-top:0">Весь ваш прогресс (пройденные уроки и карточки слов SRS) сохраняется локально в этом браузере. Чтобы перенести его на телефон/ноутбук, скопируйте код ниже:</p>';
    html += '<div class="stats-grid" style="margin-bottom:1rem">';
    html += '<div class="stat-box"><div class="stat-value">' + stats.completedLessons + ' / ' + stats.totalLessons + '</div><div class="stat-label">Уроков завершено</div></div>';
    html += '<div class="stat-box"><div class="stat-value">' + stats.learnedWords + '</div><div class="stat-label">Слов изучено</div></div>';
    html += '</div>';

    html += '<label style="display:block;font-weight:700;font-size:0.86rem;margin-bottom:0.35rem">Экспорт / Импорт JSON:</label>';
    html += '<textarea id="backup-json-area" class="json-box">' + esc(json) + '</textarea>';
    html += '<div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:0.65rem;justify-content:space-between">';
    html += '<div style="display:flex;gap:0.5rem"><button class="btn btn-sm btn-primary" data-action="copy-backup">Скопировать</button><button class="btn btn-sm" data-action="import-backup">Импортировать из поля</button></div>';
    html += '<button class="btn btn-sm" style="color:var(--danger);border-color:#fca5a5" data-action="reset-progress">Сбросить прогресс</button>';
    html += '</div>';
    html += '<div id="backup-status" style="margin-top:0.5rem;font-size:0.85rem"></div>';

    body.innerHTML = html;
    modal.classList.remove('hidden');
  }

  function closeProgressModal() {
    var modal = document.getElementById('progress-modal');
    if (modal) modal.classList.add('hidden');
  }

  // ===========================================================================
  // MAIN RENDER & EVENT DELEGATION
  // ===========================================================================
  function syncNavUI() {
    var navBtns = document.querySelectorAll('.nav-btn[data-view]');
    for (var i = 0; i < navBtns.length; i++) {
      var btn = navBtns[i];
      if (btn.getAttribute('data-view') === ui.view) btn.classList.add('active');
      else btn.classList.remove('active');
    }
    var freeToggle = document.getElementById('toggle-free-mode');
    if (freeToggle) {
      freeToggle.checked = App.Storage.getState().freeMode;
    }
  }

  function render() {
    syncNavUI();
    var rootEl = document.getElementById('app-root');
    if (!rootEl) return;

    var html = '';
    if (ui.view === 'course') {
      if (ui.activeLessonId) {
        var lesson = getLessonById(ui.activeLessonId);
        html = lesson ? renderLessonView(lesson) : renderCourseHome();
      } else {
        html = renderCourseHome();
      }
    } else if (ui.view === 'vocab') {
      html = renderVocabView();
    } else if (ui.view === 'labs') {
      html = renderLabsView();
    } else if (ui.view === 'cheatsheet') {
      html = renderCheatsheetView();
    }

    rootEl.innerHTML = html;
  }

  function bindGlobalEvents() {
    var brand = document.getElementById('nav-brand');
    if (brand) {
      brand.addEventListener('click', function () {
        ui.view = 'course';
        ui.activeLessonId = null;
        render();
      });
    }

    var navBtns = document.querySelectorAll('.nav-btn[data-view]');
    for (var i = 0; i < navBtns.length; i++) {
      navBtns[i].addEventListener('click', function (e) {
        ui.view = e.currentTarget.getAttribute('data-view');
        if (ui.view === 'course') ui.activeLessonId = null;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    var freeToggle = document.getElementById('toggle-free-mode');
    if (freeToggle) {
      freeToggle.addEventListener('change', function (e) {
        App.Storage.setFreeMode(e.target.checked);
        render();
      });
    }

    var btnBackup = document.getElementById('btn-backup');
    if (btnBackup) btnBackup.addEventListener('click', openProgressModal);

    var btnCloseModal = document.getElementById('btn-close-modal');
    if (btnCloseModal) btnCloseModal.addEventListener('click', closeProgressModal);

    var modal = document.getElementById('progress-modal');
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeProgressModal();
      });
    }

    document.addEventListener('click', function (e) {
      var target = e.target.closest('[data-action]');
      if (!target) return;
      var action = target.getAttribute('data-action');

      if (action === 'goto-view') {
        ui.view = target.getAttribute('data-view');
        render();
      } else if (action === 'open-lesson') {
        var lid = target.getAttribute('data-lesson');
        if (!App.Storage.isLessonUnlocked(lid)) return;
        ui.view = 'course';
        ui.activeLessonId = lid;
        ui.lessonStep = 0;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (action === 'close-lesson') {
        ui.activeLessonId = null;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (action === 'set-step') {
        ui.lessonStep = parseInt(target.getAttribute('data-step'), 10) || 0;
        if (ui.activeLessonId) App.Storage.setLessonStep(ui.activeLessonId, ui.lessonStep);
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (action === 'toggle-hint') {
        var qIdx = parseInt(target.getAttribute('data-qidx'), 10);
        ui.practiceAnswers[ui.activeLessonId] = ui.practiceAnswers[ui.activeLessonId] || {};
        ui.practiceAnswers[ui.activeLessonId][qIdx] = ui.practiceAnswers[ui.activeLessonId][qIdx] || {};
        ui.practiceAnswers[ui.activeLessonId][qIdx].showHint = !ui.practiceAnswers[ui.activeLessonId][qIdx].showHint;
        render();
      } else if (action === 'answer-practice') {
        var pq = parseInt(target.getAttribute('data-qidx'), 10);
        var po = parseInt(target.getAttribute('data-oidx'), 10);
        ui.practiceAnswers[ui.activeLessonId] = ui.practiceAnswers[ui.activeLessonId] || {};
        ui.practiceAnswers[ui.activeLessonId][pq] = ui.practiceAnswers[ui.activeLessonId][pq] || {};
        ui.practiceAnswers[ui.activeLessonId][pq].selected = po;
        render();
      } else if (action === 'select-quiz') {
        var qq = parseInt(target.getAttribute('data-qidx'), 10);
        var qo = parseInt(target.getAttribute('data-oidx'), 10);
        ui.quizAnswers[ui.activeLessonId] = ui.quizAnswers[ui.activeLessonId] || {};
        ui.quizAnswers[ui.activeLessonId][qq] = qo;
        render();
      } else if (action === 'submit-quiz') {
        var lesson = getLessonById(ui.activeLessonId);
        if (!lesson) return;
        var answers = ui.quizAnswers[lesson.id] || {};
        var score = 0;
        for (var qi = 0; qi < lesson.quiz.length; qi++) {
          if (answers[qi] === lesson.quiz[qi].correctIndex) score++;
        }
        var result = App.Storage.recordQuizResult(lesson.id, score, lesson.quiz.length);
        ui.quizSubmitted[lesson.id] = { score: score, total: lesson.quiz.length, passed: result.passed };
        render();
      } else if (action === 'retry-quiz') {
        delete ui.quizAnswers[ui.activeLessonId];
        delete ui.quizSubmitted[ui.activeLessonId];
        render();
      } else if (action === 'vocab-tab') {
        ui.vocabTab = target.getAttribute('data-tab');
        if (ui.vocabTab === 'test' && !ui.vocabTest.q) generateVocabTestQuestion();
        render();
      } else if (action === 'vocab-filter') {
        ui.vocabFilter = target.getAttribute('data-filter');
        ui.currentWordId = null;
        ui.cardRevealed = false;
        render();
      } else if (action === 'reveal-card') {
        ui.cardRevealed = true;
        render();
      } else if (action === 'rate-card') {
        var qual = parseInt(target.getAttribute('data-q'), 10);
        if (ui.currentWordId) App.SRS.rateCard(ui.currentWordId, qual);
        ui.currentWordId = null;
        ui.cardRevealed = false;
        render();
      } else if (action === 'answer-vocab-test') {
        var wid = target.getAttribute('data-wid');
        ui.vocabTest.selected = wid;
        ui.vocabTest.total += 1;
        if (ui.vocabTest.q && wid === ui.vocabTest.q.target.id) {
          ui.vocabTest.score += 1;
        }
        render();
      } else if (action === 'next-vocab-test') {
        generateVocabTestQuestion();
        render();
      } else if (action === 'lab-tab') {
        ui.labTab = target.getAttribute('data-tab');
        render();
      } else if (action === 'answer-prefix-quiz') {
        ui.prefixQuiz.selected = target.getAttribute('data-val');
        render();
      } else if (action === 'next-prefix-quiz') {
        var words = App.DRILLS.prefixWords;
        var modes = App.DRILLS.prefixModes;
        var rw = words[Math.floor(Math.random() * words.length)].id;
        var rm = modes[Math.floor(Math.random() * modes.length)].id;
        generatePrefixQuiz(rw, rm);
        render();
      } else if (action === 'prev-parser') {
        ui.parserIdx = (ui.parserIdx - 1 + App.DRILLS.verbParserCases.length) % App.DRILLS.verbParserCases.length;
        initParserInput();
        render();
      } else if (action === 'next-parser') {
        ui.parserIdx = (ui.parserIdx + 1) % App.DRILLS.verbParserCases.length;
        initParserInput();
        render();
      } else if (action === 'check-parser') {
        ui.parserChecked = true;
        render();
      } else if (action === 'answer-syntax') {
        ui.syntaxSelected = parseInt(target.getAttribute('data-oidx'), 10);
        render();
      } else if (action === 'prev-syntax') {
        ui.syntaxIdx = (ui.syntaxIdx - 1 + App.DRILLS.syntaxCases.length) % App.DRILLS.syntaxCases.length;
        ui.syntaxSelected = null;
        render();
      } else if (action === 'next-syntax') {
        ui.syntaxIdx = (ui.syntaxIdx + 1) % App.DRILLS.syntaxCases.length;
        ui.syntaxSelected = null;
        render();
      } else if (action === 'pick-verse') {
        ui.readerIdx = parseInt(target.getAttribute('data-idx'), 10) || 0;
        ui.readerWordIdx = 0;
        render();
      } else if (action === 'pick-verse-word') {
        ui.readerWordIdx = parseInt(target.getAttribute('data-widx'), 10) || 0;
        render();
      } else if (action === 'pick-cheat') {
        ui.cheatIdx = parseInt(target.getAttribute('data-idx'), 10) || 0;
        render();
      } else if (action === 'copy-backup') {
        var area = document.getElementById('backup-json-area');
        var stEl = document.getElementById('backup-status');
        if (area) {
          area.select();
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(area.value);
            } else {
              document.execCommand('copy');
            }
            if (stEl) stEl.innerHTML = '<span style="color:var(--success)">Скопировано в буфер обмена!</span>';
          } catch (err) {
            if (stEl) stEl.innerHTML = 'Выделите текст и нажмите Ctrl/Cmd+C.';
          }
        }
      } else if (action === 'import-backup') {
        var impArea = document.getElementById('backup-json-area');
        var stBox = document.getElementById('backup-status');
        if (impArea && impArea.value.trim()) {
          App.Storage.importJSON(impArea.value.trim());
          if (stBox) stBox.innerHTML = '<span style="color:var(--success)">Прогресс импортирован!</span>';
          render();
        }
      } else if (action === 'reset-progress') {
        if (window.confirm('Точно сбросить весь прогресс уроков и словарные карточки?')) {
          App.Storage.resetAll();
          ui.quizAnswers = {};
          ui.quizSubmitted = {};
          ui.practiceAnswers = {};
          closeProgressModal();
          render();
        }
      }
    });

    document.addEventListener('change', function (e) {
      var el = e.target;
      if (el.id === 'toggle-niqqud') {
        ui.showNiqqud = el.checked;
        render();
      } else if (el.id === 'vocab-lesson-select') {
        ui.vocabLesson = el.value;
        ui.currentWordId = null;
        ui.cardRevealed = false;
        if (ui.vocabTab === 'test') generateVocabTestQuestion();
        render();
      } else if (el.id === 'prefix-word-select') {
        ui.prefixWordId = el.value;
        render();
      } else if (el.id === 'prefix-mode-select') {
        ui.prefixModeId = el.value;
        render();
      } else if (el.classList && el.classList.contains('parser-select')) {
        if (!ui.parserInput) initParserInput();
        ui.parserInput[el.getAttribute('data-key')] = el.value;
      }
    });

    document.addEventListener('input', function (e) {
      var el = e.target;
      if (el.id === 'dict-search-input') {
        var pos = el.selectionStart;
        ui.dictSearch = el.value;
        render();
        var nextInput = document.getElementById('dict-search-input');
        if (nextInput) {
          nextInput.focus();
          try { nextInput.setSelectionRange(pos, pos); } catch (err) {}
        }
      } else if (el.id === 'parser-root-input') {
        if (!ui.parserInput) initParserInput();
        ui.parserInput.root = el.value;
      }
    });
  }

  function init() {
    App.Storage.load();
    // По умолчанию активируем слова Урока 0.1, чтобы у новичка сразу были карточки в SRS
    App.SRS.activateLessonVocab('m-0-1');
    bindGlobalEvents();
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
