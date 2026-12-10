import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const htmlPath = path.resolve(process.cwd(), 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

const match = html.match(/<!-- هسته منطق خالص و بهینه \(قابل تست مستقل\) -->\s*<script>([\s\S]*?)<\/script>/);
assert.ok(match, 'PlannerCore script block must exist in index.html');

const sandbox = {
  globalThis: {},
  Intl,
  Date,
  Math,
  Map,
  Set,
  Array,
  Object,
  Number,
  String,
  Boolean,
  JSON,
  isNaN
};
sandbox.globalThis = sandbox;
vm.runInNewContext(match[1], sandbox);
const PlannerCore = sandbox.PlannerCore;
assert.ok(PlannerCore, 'PlannerCore must be attached to globalThis');

test('getInitialDarkMode defaults to true unless explicitly light', () => {
  assert.equal(PlannerCore.getInitialDarkMode(null), true);
  assert.equal(PlannerCore.getInitialDarkMode(undefined), true);
  assert.equal(PlannerCore.getInitialDarkMode('dark'), true);
  assert.equal(PlannerCore.getInitialDarkMode('light'), false);
});

test('parseLocalDate avoids UTC midnight off-by-one shift', () => {
  const d = PlannerCore.parseLocalDate('2026-11-30');
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 10);
  assert.equal(d.getDate(), 30);
  assert.equal(PlannerCore.formatLocalDate(d), '2026-11-30');
});

test('gregorianToJalali and getPersianMonthGrid align Persian month accurately', () => {
  const j = PlannerCore.gregorianToJalali(2026, 11, 30); // ۹ آذر ۱۴۰۵
  assert.equal(j.jy, 1405);
  assert.equal(j.jm, 9);
  assert.equal(j.jd, 9);

  const grid = PlannerCore.getPersianMonthGrid('2026-11-30');
  assert.equal(grid.monthName, 'آذر');
  assert.equal(grid.cells.length % 7, 0);
  assert.equal(grid.cells.filter(c => c.inMonth).length, 30);

  const nextMonth = PlannerCore.shiftJalaliMonth('2026-11-30', 1);
  const nextInfo = PlannerCore.getJalaliInfo(nextMonth);
  assert.equal(nextInfo.jm, 10); // دی
});

test('getWeekDays returns 7 consecutive days starting from Saturday', () => {
  const days = PlannerCore.getWeekDays('2026-11-20'); // Friday
  assert.equal(days.length, 7);
  assert.equal(days[0].dateStr, '2026-11-14');
  assert.equal(days[6].dateStr, '2026-11-20');
});

test('computeTaskLayout assigns non-overlapping columns to concurrent tasks', () => {
  const layout = PlannerCore.computeTaskLayout([
    { id: 'a', startTime: '08:00', duration: 90 },
    { id: 'b', startTime: '08:30', duration: 60 },
    { id: 'c', startTime: '11:00', duration: 45 }
  ]);
  assert.equal(layout.length, 3);
  const a = layout.find(x => x.task.id === 'a');
  const b = layout.find(x => x.task.id === 'b');
  const c = layout.find(x => x.task.id === 'c');
  assert.equal(a.totalCols, 2);
  assert.equal(b.totalCols, 2);
  assert.notEqual(a.col, b.col);
  assert.equal(c.totalCols, 1);
});

test('computeExamPercent and aggregateExamAnalytics identify strongest and weakest subjects', () => {
  assert.equal(PlannerCore.computeExamPercent(40, 10, 50), 73.3);
  assert.equal(PlannerCore.computeExamPercent(0, 50, 50), -33.3);

  const subjects = [
    { id: 's1', name: 'زیست', emoji: '🧬', color: '#10b981' },
    { id: 's2', name: 'ریاضی', emoji: '📐', color: '#6366f1' }
  ];
  const exams = [
    { id: 'e1', subjectId: 's1', date: '2026-11-20', totalQuestions: 50, percent: 60 },
    { id: 'e2', subjectId: 's1', date: '2026-11-28', totalQuestions: 50, percent: 80 },
    { id: 'e3', subjectId: 's2', date: '2026-11-25', totalQuestions: 40, percent: 40 }
  ];
  const res = PlannerCore.aggregateExamAnalytics(exams, subjects);
  assert.equal(res.avgPercent, '60.0');
  assert.ok(res.strongest.includes('زیست'));
  assert.ok(res.weakest.includes('ریاضی'));
  assert.equal(res.trendList[0].id, 'e1');
  assert.equal(res.trendList[2].id, 'e2');
});

test('getChapterStats counts logged sessions for a chapter', () => {
  const sessions = [
    { subjectId: 'sub-2', chapterId: 'c2', duration: 60, isBreak: false },
    { subjectId: 'sub-2', chapterId: 'c2', duration: 45, isBreak: false },
    { subjectId: 'sub-2', chapterId: 'c2', duration: 15, isBreak: true }
  ];
  const stats = PlannerCore.getChapterStats(sessions, [], 'sub-2', 'c2');
  assert.equal(stats.loggedCount, 2);
  assert.equal(stats.loggedMinutes, 105);
});

test('formatDurationLabel formats minutes and hours cleanly', () => {
  assert.equal(PlannerCore.formatDurationLabel(15), '15 دقیقه');
  assert.equal(PlannerCore.formatDurationLabel(90), '1 ساعت و 30 دقیقه');
  assert.equal(PlannerCore.formatDurationLabel(60), '1 ساعت');
});

test('normalizePlannerData handles exams, pomodoro, and chapter estMinutes', () => {
  const defaults = {
    subjects: [{ id: 's1', name: 'A', emoji: '📚', color: '#000', chapters: [] }],
    sessions: [],
    planner: [],
    leitner: [],
    exams: [],
    todos: [],
    priorities: ['⭐ عادی'],
    reflection: { positives: '', negatives: '' },
    dailyTargets: {},
    targets: { dailyHours: 6, dailyTests: 50 },
    pomodoro: { focusMin: 25, breakMin: 5, autoSwitch: true }
  };
  const norm = PlannerCore.normalizePlannerData({
    subjects: [{ id: 's1', name: 'Phys', emoji: '⚡', color: '#0ea5e9', chapters: [{ id: 'c1', name: 'Kinematics', children: [{ id: 'c1-1', name: 'Vectors' }] }] }],
    pomodoro: { focusMin: 90, breakMin: 30, autoSwitch: false, alarmSound: 'stopwatch', alarmVolume: 0.5 },
    targets: { dailyHours: 8, dailyTests: 120, weeklyExams: 3, targetExamPercent: 75, streakGoalDays: 14 },
    journals: [{ id: 'j1', date: '2026-11-30', positives: 'خوب', negatives: 'بی‌دقتی', subjectId: 's1' }]
  }, defaults);
  assert.equal(norm.subjects[0].chapters[0].estMinutes, 60);
  assert.equal(norm.subjects[0].chapters[0].children[0].name, 'Vectors');
  assert.equal(norm.pomodoro.focusMin, 90);
  assert.equal(norm.pomodoro.breakMin, 30);
  assert.equal(norm.pomodoro.autoSwitch, false);
  assert.equal(norm.pomodoro.alarmSound, 'stopwatch');
  assert.equal(norm.pomodoro.alarmVolume, 0.5);
  assert.equal(norm.targets.weeklyExams, 3);
  assert.equal(norm.targets.targetExamPercent, 75);
  assert.equal(norm.targets.streakGoalDays, 14);
  assert.equal(norm.journals.length, 1);
  assert.equal(Array.isArray(norm.exams), true);
});

test('flattenChapters and moveChapterNode support nesting, reordering, and circular guard', () => {
  const tree = [
    { id: 'c1', name: 'فصل ۱ مثلثات', estMinutes: 60, bookmarked: true, expanded: true, children: [
      { id: 'c1-1', name: 'مبحث کتانژانت', estMinutes: 30, bookmarked: false, expanded: true, children: [] }
    ] },
    { id: 'c2', name: 'فصل ۲ تابع', estMinutes: 45, bookmarked: false, expanded: true, children: [] }
  ];

  const flat = PlannerCore.flattenChapters(tree);
  assert.equal(flat.length, 3);
  assert.equal(flat[1].depth, 1);
  assert.equal(flat[1].path, 'فصل ۱ مثلثات › مبحث کتانژانت');

  // Circular drop (moving parent inside its own child) must be rejected
  assert.equal(PlannerCore.moveChapterNode(tree, 'c1', 'c1-1', 'inside'), false);

  // Move c2 inside c1
  assert.equal(PlannerCore.moveChapterNode(tree, 'c2', 'c1', 'inside'), true);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].children.length, 2);
  assert.equal(tree[0].children[1].id, 'c2');

  // Reorder c2 before c1-1
  assert.equal(PlannerCore.moveChapterNode(tree, 'c2', 'c1-1', 'before'), true);
  assert.equal(tree[0].children[0].id, 'c2');
});

test('computePostponeSplit calculates exact completed and remaining minutes and tests', () => {
  const task = { id: 't1', duration: 180, targetTests: 50 };
  const split = PlannerCore.computePostponeSplit(task, 60, 20);
  assert.equal(split.completedMins, 60);
  assert.equal(split.completedTests, 20);
  assert.equal(split.remainingMins, 120);
  assert.equal(split.remainingTests, 30);

  // Completing more tests than planned clamps remainingTests to 0
  const over = PlannerCore.computePostponeSplit(task, 200, 65);
  assert.equal(over.completedMins, 180);
  assert.equal(over.remainingMins, 0);
  assert.equal(over.remainingTests, 0);
});

test('getRangeStartDate, addDays, and jalaliToDateStr handle calendar bounds cleanly', () => {
  assert.equal(PlannerCore.getRangeStartDate('1day', '2026-11-30'), '2026-11-30');
  assert.equal(PlannerCore.getRangeStartDate('7days', '2026-11-30'), '2026-11-24');
  assert.equal(PlannerCore.getRangeStartDate('all', '2026-11-30'), null);
  assert.equal(PlannerCore.addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(PlannerCore.jalaliToDateStr(1405, 9, 9), '2026-11-30');
});

test('filterJournals filters by period, search query, category, and multi-subject list', () => {
  const journals = [
    { id: '1', date: '2026-11-30', positives: 'تست زیاد', negatives: 'بی‌دقتی در زیست', notes: '', subjectId: 's4', tags: 'آزمون' },
    { id: '2', date: '2026-11-25', positives: 'تمرکز خوب', negatives: '', notes: 'مرور سینماتیک', subjectId: 's2', tags: '' },
    { id: '3', date: '2026-10-10', positives: '', negatives: 'کم‌خوابی', notes: '', subjectId: 's1', tags: 'خواب' }
  ];

  const byMonthly = PlannerCore.filterJournals(journals, { periodMode: 'monthly', focusDate: '2026-11-30' });
  assert.equal(byMonthly.length, 2); // 2026-11-30 & 2026-11-25 are both Azar 1405

  const byNegativesAndSubject = PlannerCore.filterJournals(journals, {
    periodMode: 'all',
    category: 'negatives',
    subjectIds: ['s4', 's1'],
    query: 'زیست'
  });
  assert.equal(byNegativesAndSubject.length, 1);
  assert.equal(byNegativesAndSubject[0].id, '1');
});

test('aggregateAnalytics builds hourlySessions and aggregateExamAnalytics supports multi-subject filters', () => {
  const subjects = [
    { id: 's1', name: 'زیست', emoji: '🧬', color: '#10b981' },
    { id: 's2', name: 'ریاضی', emoji: '📐', color: '#6366f1' },
    { id: 's3', name: 'فیزیک', emoji: '⚡', color: '#0ea5e9' }
  ];
  const sessions = [
    { id: 'ses1', date: '2026-11-30', subjectId: 's1', duration: 90, tests: 20, startTime: '08:30', isBreak: false }
  ];
  const analytics = PlannerCore.aggregateAnalytics(sessions, subjects);
  assert.equal(analytics.hourlySessions[8].length, 1);
  assert.equal(analytics.hourlySessions[9].length, 1);
  assert.equal(analytics.hourlySessions[8][0].id, 'ses1');

  const exams = [
    { id: 'e1', subjectId: 's1', date: '2026-11-20', percent: 70 },
    { id: 'e2', subjectId: 's2', date: '2026-11-21', percent: 50 },
    { id: 'e3', subjectId: 's3', date: '2026-11-22', percent: 90 }
  ];
  const multi = PlannerCore.aggregateExamAnalytics(exams, subjects, ['s1', 's2']);
  assert.equal(multi.trendList.length, 2);
  assert.equal(multi.avgPercent, '60.0');
});

