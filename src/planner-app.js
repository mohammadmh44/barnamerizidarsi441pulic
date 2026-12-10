const STORAGE_KEY = "SMART_PLANNER_V2_3_DATA";
const UI_PREFS_KEY = "SMART_PLANNER_UI_PREFS_V25";
const GH_SYNC_KEY = "SMART_PLANNER_GH_SYNC_V25";

const PART_TYPE_OPTIONS = [
    "مطالعه اولیه / درس‌نامه",
    "تست‌زنی آموزشی",
    "تست‌زنی زمان‌دار / سنجشی",
    "مرور و بازیابی",
    "آزمون جامع"
];

const TIME_RANGE_OPTIONS = [
    { key: "1day", label: "روزانه (امروز)" },
    { key: "7days", label: "هفتگی (۷ روز)" },
    { key: "14days", label: "۲ هفتگی (۱۴ روز)" },
    { key: "30days", label: "ماهانه (۱ ماه)" },
    { key: "60days", label: "۲ ماهه" },
    { key: "90days", label: "۳ ماهه" },
    { key: "180days", label: "۶ ماهه" },
    { key: "365days", label: "۱ ساله" },
    { key: "all", label: "کل تاریخچه" }
];

const defaultData = {
    subjects: [
        {
            id: "sub-1", name: "ریاضیات", emoji: "📐", color: "#6366f1",
            chapters: [
                {
                    id: "c1", name: "مثلثات", estMinutes: 90, bookmarked: true, expanded: true,
                    children: [
                        { id: "c1-1", name: "نسبت‌های مثلثاتی و کتانژانت", estMinutes: 45, bookmarked: false, expanded: true, children: [] }
                    ]
                }
            ]
        },
        { id: "sub-2", name: "فیزیک", emoji: "⚡", color: "#0ea5e9", chapters: [{ id: "c2", name: "سینماتیک", estMinutes: 60, bookmarked: false, expanded: true, children: [] }] },
        { id: "sub-3", name: "شیمی", emoji: "🧪", color: "#f59e0b", chapters: [] },
        { id: "sub-4", name: "زیست‌شناسی", emoji: "🧬", color: "#10b981", chapters: [] }
    ],
    sessions: [],
    planner: [],
    leitner: [],
    exams: [],
    todos: [],
    journals: [],
    priorities: ['⭐ عادی', '🚨 مهم و ضروری', '🎯 تارگت روزانه'],
    reflection: { positives: "", negatives: "" },
    dailyTargets: {},
    targets: { dailyHours: 6, dailyTests: 50, weeklyExams: 2, targetExamPercent: 70, streakGoalDays: 7 },
    pomodoro: { focusMin: 25, breakMin: 5, autoSwitch: true, alarmSound: 'win10', alarmVolume: 0.85 }
};

let initialData = JSON.parse(JSON.stringify(defaultData));
try {
    const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("PLANNER_DATA_APP_STUDY_MASTER_AIO_02x") || localStorage.getItem("study_tracker_app_v2");
    if (saved) {
        const normalized = PlannerCore.normalizePlannerData(JSON.parse(saved), defaultData);
        if (normalized) initialData = normalized;
    }
} catch (e) {
    console.error("Error reading localStorage", e);
}

let savedPrefs = {};
try {
    const rawPrefs = localStorage.getItem(UI_PREFS_KEY);
    if (rawPrefs) savedPrefs = JSON.parse(rawPrefs) || {};
} catch (_) { savedPrefs = {}; }

let savedGh = { token: "", gistId: "", autoSync: false, lastSyncedAt: "" };
try {
    const rawGh = localStorage.getItem(GH_SYNC_KEY);
    if (rawGh) savedGh = { ...savedGh, ...(JSON.parse(rawGh) || {}) };
} catch (_) {}

const LIcon = {
    props: {
        name: { type: String, required: true },
        cls: { type: String, default: "w-4 h-4" }
    },
    setup(props) {
        const toPascal = (str) => str.replace(/(^\w|-\w)/g, (m) => m.replace('-', '').toUpperCase());
        return () => {
            const icons = window.lucide && window.lucide.icons;
            const def = icons ? icons[toPascal(props.name)] : null;
            if (!def) return Vue.h('span', { class: props.cls + ' inline-block', 'aria-hidden': 'true' });
            const children = Array.isArray(def[0]) ? def : (Array.isArray(def[2]) ? def[2] : []);
            return Vue.h(
                'svg',
                {
                    xmlns: 'http://www.w3.org/2000/svg',
                    width: 24,
                    height: 24,
                    viewBox: '0 0 24 24',
                    fill: 'none',
                    stroke: 'currentColor',
                    'stroke-width': 2,
                    'stroke-linecap': 'round',
                    'stroke-linejoin': 'round',
                    class: props.cls,
                    'aria-hidden': 'true'
                },
                children.map(([tag, attrs]) => Vue.h(tag, attrs))
            );
        };
    }
};

// کامپوننت بازگشتی درخت مباحث و بوکمارک (PDF-XChange Style)
const ChapterTreeNode = {
    name: 'chapter-tree-node',
    components: { 'l-icon': LIcon },
    props: {
        node: { type: Object, required: true },
        subject: { type: Object, required: true },
        depth: { type: Number, default: 0 },
        onlyBookmarked: { type: Boolean, default: false },
        getLoggedCount: { type: Function, required: true },
        dragState: { type: Object, required: true }
    },
    emits: ['edit', 'add-child', 'delete', 'toggle-bookmark', 'indent', 'outdent', 'drag-start', 'drag-over', 'drop-node'],
    methods: {
        hasBookmarkedMatch(n) {
            if (n.bookmarked) return true;
            return Array.isArray(n.children) && n.children.some(c => this.hasBookmarkedMatch(c));
        }
    },
    template: `
        <li v-if="!onlyBookmarked || hasBookmarkedMatch(node)" class="select-none">
            <div draggable="true"
                 @dragstart.stop="$emit('drag-start', { subId: subject.id, nodeId: node.id })"
                 @dragover.prevent.stop="$emit('drag-over', { subId: subject.id, nodeId: node.id, event: $event })"
                 @drop.prevent.stop="$emit('drop-node', { subId: subject.id, targetId: node.id, event: $event })"
                 class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-800/90 border transition mb-1.5 group/item cursor-grab active:cursor-grabbing"
                 :class="[
                    dragState.overId === node.id && dragState.mode === 'inside' ? 'ring-2 ring-indigo-500 bg-indigo-500/10 border-indigo-400' :
                    dragState.overId === node.id && dragState.mode === 'before' ? 'border-t-4 border-t-emerald-500 border-slate-200 dark:border-slate-700' :
                    dragState.overId === node.id && dragState.mode === 'after' ? 'border-b-4 border-b-emerald-500 border-slate-200 dark:border-slate-700' :
                    'border-slate-200 dark:border-slate-700 hover:border-indigo-400/60'
                 ]"
                 :style="{ marginRight: (depth * 18) + 'px', borderRightWidth: '4px', borderRightColor: subject.color }">
                <div class="flex items-center gap-2 min-w-0 flex-1">
                    <button v-if="node.children && node.children.length" type="button" @click.stop="node.expanded = !node.expanded"
                            :aria-label="node.expanded !== false ? 'جمع کردن زیرمجموعه' : 'باز کردن زیرمجموعه'"
                            class="w-6 h-6 rounded-lg flex items-center justify-center bg-slate-100 dark:bg-slate-900 hover:bg-indigo-500/15 text-slate-500 transition shrink-0">
                        <l-icon :name="node.expanded !== false ? 'chevron-down' : 'chevron-left'" cls="w-3.5 h-3.5"></l-icon>
                    </button>
                    <span v-else class="w-6 h-6 flex items-center justify-center text-slate-400 text-xs shrink-0">•</span>

                    <button type="button" @click.stop="$emit('toggle-bookmark', node)"
                            :aria-label="(node.bookmarked ? 'حذف بوکمارک ' : 'بوکمارک کردن ') + node.name"
                            :title="node.bookmarked ? 'بوکمارک‌شده (کلیک برای لغو)' : 'افزودن به بوکمارک'"
                            class="p-1 rounded-lg transition shrink-0"
                            :class="node.bookmarked ? 'text-amber-400 bg-amber-500/15' : 'text-slate-400 hover:text-amber-400'">
                        <l-icon name="bookmark" :cls="node.bookmarked ? 'w-4 h-4 fill-current' : 'w-4 h-4'"></l-icon>
                    </button>

                    <div class="min-w-0 flex-1">
                        <div class="text-sm font-bold truncate flex items-center gap-1.5">
                            <span>{{ node.name }}</span>
                            <span v-if="node.children && node.children.length" class="text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-900 text-slate-400 font-normal">{{ node.children.length }} زیرمبحث</span>
                        </div>
                        <div class="text-xs font-normal text-slate-400 flex items-center gap-2 mt-0.5">
                            <span>⏱️ تخمین: {{ node.estMinutes || 60 }} دقیقه</span>
                            <span>•</span>
                            <span>🕒 {{ getLoggedCount(subject.id, node.id) }} پارت</span>
                        </div>
                    </div>
                </div>

                <div class="flex items-center gap-1 shrink-0">
                    <button type="button" @click.stop="$emit('add-child', { subId: subject.id, parentId: node.id })"
                            :aria-label="'افزودن زیرمبحث به ' + node.name" title="افزودن زیرمبحث پله‌ای"
                            class="text-emerald-500 hover:bg-emerald-500/10 p-1.5 rounded-lg border border-transparent hover:border-emerald-500/30 transition">
                        <l-icon name="plus" cls="w-3.5 h-3.5"></l-icon>
                    </button>
                    <button type="button" @click.stop="$emit('indent', { subId: subject.id, nodeId: node.id })"
                            :aria-label="'تبدیل به زیرمبحث ' + node.name" title="انتقال به سطح داخل (پله پایین‌تر)"
                            class="text-slate-400 hover:text-indigo-400 hover:bg-indigo-500/10 p-1.5 rounded-lg transition">
                        <l-icon name="corner-down-left" cls="w-3.5 h-3.5"></l-icon>
                    </button>
                    <button v-if="depth > 0" type="button" @click.stop="$emit('outdent', { subId: subject.id, nodeId: node.id })"
                            :aria-label="'بیرون آوردن از زیرمبحث ' + node.name" title="انتقال به سطح بالاتر"
                            class="text-slate-400 hover:text-indigo-400 hover:bg-indigo-500/10 p-1.5 rounded-lg transition">
                        <l-icon name="corner-up-right" cls="w-3.5 h-3.5"></l-icon>
                    </button>
                    <button type="button" @click.stop="$emit('edit', { subId: subject.id, node })"
                            :aria-label="'ویرایش مبحث ' + node.name" title="ویرایش"
                            class="text-indigo-400 hover:bg-indigo-500/10 p-1.5 rounded-lg transition">
                        <l-icon name="pencil" cls="w-3.5 h-3.5"></l-icon>
                    </button>
                    <button type="button" @click.stop="$emit('delete', { subId: subject.id, nodeId: node.id })"
                            :aria-label="'حذف مبحث ' + node.name" title="حذف"
                            class="text-rose-500 hover:bg-rose-500/10 p-1.5 rounded-lg transition">
                        <l-icon name="trash-2" cls="w-3.5 h-3.5"></l-icon>
                    </button>
                </div>
            </div>
            <ul v-if="node.children && node.children.length && node.expanded !== false" class="space-y-1">
                <chapter-tree-node
                    v-for="ch in node.children" :key="ch.id"
                    :node="ch" :subject="subject" :depth="depth + 1"
                    :only-bookmarked="onlyBookmarked"
                    :get-logged-count="getLoggedCount"
                    :drag-state="dragState"
                    @edit="$emit('edit', $event)"
                    @add-child="$emit('add-child', $event)"
                    @delete="$emit('delete', $event)"
                    @toggle-bookmark="$emit('toggle-bookmark', $event)"
                    @indent="$emit('indent', $event)"
                    @outdent="$emit('outdent', $event)"
                    @drag-start="$emit('drag-start', $event)"
                    @drag-over="$emit('drag-over', $event)"
                    @drop-node="$emit('drop-node', $event)"
                />
            </ul>
        </li>
    `
};

// کامپوننت نمودار درختی بصری مباحث
const ChapterDiagramNode = {
    name: 'chapter-diagram-node',
    props: {
        node: { type: Object, required: true },
        subject: { type: Object, required: true },
        getLoggedCount: { type: Function, required: true }
    },
    emits: ['edit', 'add-child'],
    template: `
        <div class="relative pr-5 border-r-2 border-slate-300 dark:border-slate-700 mr-2 py-1">
            <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs text-xs font-bold mb-1.5"
                 :style="{ borderRightWidth: '4px', borderRightColor: subject.color }">
                <span v-if="node.bookmarked" class="text-amber-400">🔖</span>
                <span>{{ node.name }}</span>
                <span class="text-slate-400 font-normal">({{ node.estMinutes || 60 }}د | {{ getLoggedCount(subject.id, node.id) }} پارت)</span>
                <button type="button" @click="$emit('add-child', { subId: subject.id, parentId: node.id })" class="text-emerald-500 hover:scale-110" title="زیرمبحث">+</button>
                <button type="button" @click="$emit('edit', { subId: subject.id, node })" class="text-indigo-400 hover:scale-110" title="ویرایش">✏️</button>
            </div>
            <div v-if="node.children && node.children.length" class="space-y-1">
                <chapter-diagram-node
                    v-for="ch in node.children" :key="ch.id"
                    :node="ch" :subject="subject" :get-logged-count="getLoggedCount"
                    @edit="$emit('edit', $event)" @add-child="$emit('add-child', $event)" />
            </div>
        </div>
    `
};

const app = Vue.createApp({
    components: {
        'l-icon': LIcon,
        'chapter-tree-node': ChapterTreeNode,
        'chapter-diagram-node': ChapterDiagramNode
    },
    setup() {
        const state = Vue.reactive(initialData);
        const todayStr = Vue.ref(PlannerCore.formatLocalDate(new Date()));

        let saveTimer = null;
        const persistNow = () => {
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
            catch (err) { console.error("Failed to save state", err); }
        };
        Vue.watch(state, () => {
            if (saveTimer) clearTimeout(saveTimer);
            saveTimer = setTimeout(persistNow, 250);
        }, { deep: true });

        const tabs = [
            { id: "planner", name: "پلنر", emoji: "📅", activeCls: "bg-indigo-600/15 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border-indigo-500/40" },
            { id: "dashboard", name: "داشبورد روز", emoji: "🏠", activeCls: "bg-sky-600/15 dark:bg-sky-500/20 text-sky-600 dark:text-sky-300 border-sky-500/40" },
            { id: "journal", name: "ژورنال و اشتباهات", emoji: "📓", activeCls: "bg-teal-600/15 dark:bg-teal-500/20 text-teal-600 dark:text-teal-300 border-teal-500/40" },
            { id: "timer", name: "کرنومتر و پومودورو", emoji: "🍅", activeCls: "bg-rose-600/15 dark:bg-rose-500/20 text-rose-600 dark:text-rose-300 border-rose-500/40" },
            { id: "subjects", name: "مدیریت دروس", emoji: "📚", activeCls: "bg-amber-600/15 dark:bg-amber-500/20 text-amber-600 dark:text-amber-300 border-amber-500/40" },
            { id: "leitner", name: "جعبه لایتنر", emoji: "🧠", activeCls: "bg-purple-600/15 dark:bg-purple-500/20 text-purple-600 dark:text-purple-300 border-purple-500/40" },
            { id: "exams", name: "آزمون و درصد", emoji: "📝", activeCls: "bg-emerald-600/15 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border-emerald-500/40" },
            { id: "analytics", name: "آنالیز و آمار", emoji: "📊", activeCls: "bg-cyan-600/15 dark:bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border-cyan-500/40" },
            { id: "settings", name: "پشتیبان‌گیری و گیتهاب", emoji: "⚙️", activeCls: "bg-slate-600/15 dark:bg-slate-600/40 text-slate-800 dark:text-white border-slate-500/40" }
        ];
        const validTabIds = new Set(tabs.map(t => t.id));
        const currentTab = Vue.ref(validTabIds.has(savedPrefs.currentTab) ? savedPrefs.currentTab : "dashboard");

        // حالت‌های قابل بازیابی بعد از ریلود
        const plannerView = Vue.ref(['daily', 'weekly', 'monthly'].includes(savedPrefs.plannerView) ? savedPrefs.plannerView : "weekly");
        const plannerFocusDate = Vue.ref(savedPrefs.plannerFocusDate || todayStr.value);
        const calendarMode = Vue.ref(['grid', 'cards'].includes(savedPrefs.calendarMode) ? savedPrefs.calendarMode : "grid");
        const timelineAxis = Vue.ref(['vertical', 'horizontal'].includes(savedPrefs.timelineAxis) ? savedPrefs.timelineAxis : "vertical");
        const timerMode = Vue.ref(['stopwatch', 'pomodoro'].includes(savedPrefs.timerMode) ? savedPrefs.timerMode : "stopwatch");
        const subjectsViewMode = Vue.ref(['tree', 'table', 'diagram'].includes(savedPrefs.subjectsViewMode) ? savedPrefs.subjectsViewMode : "tree");
        const onlyBookmarkedChapters = Vue.ref(Boolean(savedPrefs.onlyBookmarkedChapters));

        const fType = Vue.ref(savedPrefs.fType || "30days");
        const filterSubs = Vue.ref(Array.isArray(savedPrefs.filterSubs) ? savedPrefs.filterSubs : []);
        const showHoursSeries = Vue.ref(savedPrefs.showHoursSeries !== false);
        const showTestsSeries = Vue.ref(savedPrefs.showTestsSeries !== false);
        const separateTrendCharts = Vue.ref(savedPrefs.separateTrendCharts !== false);
        const examFilterSubs = Vue.ref(Array.isArray(savedPrefs.examFilterSubs) ? savedPrefs.examFilterSubs : []);

        const journalPeriod = Vue.ref(['daily', 'weekly', 'monthly', 'yearly', 'range', 'all'].includes(savedPrefs.journalPeriod) ? savedPrefs.journalPeriod : "monthly");
        const journalRange = Vue.ref(savedPrefs.journalRange || "30days");
        const journalFocusDate = Vue.ref(savedPrefs.journalFocusDate || todayStr.value);
        const journalSearch = Vue.ref("");
        const journalCategory = Vue.ref("all");
        const journalFilterSubs = Vue.ref([]);

        const persistPrefs = () => {
            try {
                localStorage.setItem(UI_PREFS_KEY, JSON.stringify({
                    currentTab: currentTab.value,
                    plannerView: plannerView.value,
                    plannerFocusDate: plannerFocusDate.value,
                    calendarMode: calendarMode.value,
                    timelineAxis: timelineAxis.value,
                    timerMode: timerMode.value,
                    subjectsViewMode: subjectsViewMode.value,
                    onlyBookmarkedChapters: onlyBookmarkedChapters.value,
                    fType: fType.value,
                    filterSubs: filterSubs.value,
                    showHoursSeries: showHoursSeries.value,
                    showTestsSeries: showTestsSeries.value,
                    separateTrendCharts: separateTrendCharts.value,
                    examFilterSubs: examFilterSubs.value,
                    journalPeriod: journalPeriod.value,
                    journalRange: journalRange.value,
                    journalFocusDate: journalFocusDate.value
                }));
            } catch (_) {}
        };

        Vue.watch([
            currentTab, plannerView, plannerFocusDate, calendarMode, timelineAxis,
            timerMode, subjectsViewMode, onlyBookmarkedChapters, fType, filterSubs,
            showHoursSeries, showTestsSeries, separateTrendCharts, examFilterSubs,
            journalPeriod, journalRange, journalFocusDate
        ], persistPrefs, { deep: true });

        const gridContainerRef = Vue.ref(null);
        let plannerScrolledOnce = false;

        Vue.watch(currentTab, (newTab) => {
            if (newTab === 'analytics') Vue.nextTick(() => requestAnimationFrame(build_charts));
            else if (newTab === 'exams') Vue.nextTick(() => requestAnimationFrame(build_exam_charts));
            else if (newTab === 'planner' && !plannerScrolledOnce) {
                Vue.nextTick(() => {
                    if (gridContainerRef.value) {
                        if (timelineAxis.value === 'vertical') gridContainerRef.value.scrollTop = 360;
                        plannerScrolledOnce = true;
                    }
                });
            }
        });

        // Toast & Dialog
        const toastMsg = Vue.ref("");
        let toastTimer = null;
        const showToast = (msg) => {
            toastMsg.value = msg;
            if (toastTimer) clearTimeout(toastTimer);
            toastTimer = setTimeout(() => { toastMsg.value = ""; }, 3200);
        };

        const uiPromptInputRef = Vue.ref(null);
        const uiDialog = Vue.reactive({
            open: false, mode: "confirm", title: "", message: "", value: "", inputType: "text", step: "any", danger: false, resolver: null
        });
        const openDialog = (opts) => new Promise((resolve) => {
            Object.assign(uiDialog, {
                open: true, mode: opts.mode || "confirm", title: opts.title || "تأیید", message: opts.message || "",
                value: opts.defaultValue !== undefined ? String(opts.defaultValue) : "",
                inputType: opts.inputType || "text", step: opts.step || "any", danger: Boolean(opts.danger), resolver: resolve
            });
            Vue.nextTick(() => {
                if (uiDialog.mode === "prompt" && uiPromptInputRef.value) {
                    uiPromptInputRef.value.focus();
                    uiPromptInputRef.value.select();
                }
            });
        });
        const resolveDialog = (accepted) => {
            const resolver = uiDialog.resolver;
            const result = uiDialog.mode === "prompt" ? (accepted ? uiDialog.value : null) : accepted;
            uiDialog.open = false;
            uiDialog.resolver = null;
            if (resolver) resolver(result);
        };

        const isDark = Vue.ref(PlannerCore.getInitialDarkMode(localStorage.getItem('theme_ui_v23')));
        const toggleTheme = () => {
            isDark.value = !isDark.value;
            localStorage.setItem('theme_ui_v23', isDark.value ? 'dark' : 'light');
            document.documentElement.classList.toggle('dark', isDark.value);
            if (currentTab.value === 'analytics') Vue.nextTick(() => requestAnimationFrame(build_charts));
            if (currentTab.value === 'exams') Vue.nextTick(() => requestAnimationFrame(build_exam_charts));
        };

        const generateId = () => Math.random().toString(36).substring(2, 10);
        const getPersianDate = (dateStr, withYear = false) => PlannerCore.getPersianDate(dateStr, withYear);

        // ایندکس سریع دروس و درخت مباحث
        const subjectById = Vue.computed(() => {
            const map = new Map();
            for (const s of state.subjects) map.set(s.id, s);
            return map;
        });
        const getSubjectChapters = (sid) => subjectById.value.get(sid)?.chapters || [];
        const getFlatSubjectChapters = (sid) => PlannerCore.flattenChapters(getSubjectChapters(sid));
        const getChapterName = (sid, chId) => {
            if (!chId) return '';
            const found = getFlatSubjectChapters(sid).find(c => c.id === chId);
            return found ? found.path : '';
        };
        const getChaptersSummary = (sid, chapterIds, fallbackId) => {
            const ids = Array.isArray(chapterIds) && chapterIds.length ? chapterIds : (fallbackId ? [fallbackId] : []);
            if (!ids.length) return '';
            return ids.map(id => getChapterName(sid, id)).filter(Boolean).join('، ');
        };
        const getSubjEmoji = (sid) => subjectById.value.get(sid)?.emoji || '📌';
        const getSubjectName = (sid) => subjectById.value.get(sid)?.name || 'نامشخص';
        const getTaskTheme = (sid) => {
            const s = subjectById.value.get(sid);
            if (!s || !s.color) return { borderRight: '4px solid #94a3b8', backgroundColor: 'rgba(148,163,184,0.14)' };
            return {
                backgroundColor: s.color + '1a',
                borderRight: `4px solid ${s.color}`,
                borderColor: s.color + '44'
            };
        };

        // چندانتخابی فیلتر دروس برای آنالیز و آزمون
        const analyticsSubDropOpen = Vue.ref(false);
        const examSubDropOpen = Vue.ref(false);
        const journalSubDropOpen = Vue.ref(false);
        const toggleFilterSub = (arrRef, sid, onDone = null) => {
            const idx = arrRef.value.indexOf(sid);
            if (idx === -1) arrRef.value.push(sid);
            else arrRef.value.splice(idx, 1);
            if (onDone) onDone();
        };
        const getMultiSubLabel = (arr) => {
            if (!arr || !arr.length) return 'همه درس‌ها';
            if (arr.length === 1) return `${getSubjEmoji(arr[0])} ${getSubjectName(arr[0])}`;
            return `${arr.length} درس انتخاب‌شده`;
        };

        // ========== ناوبری پلنر + پرش به تاریخ شمسی/میلادی ==========
        const weekDays = Vue.computed(() => PlannerCore.getWeekDays(plannerFocusDate.value));
        const visiblePlannerDays = Vue.computed(() => {
            if (plannerView.value === 'daily') {
                return [{
                    dateStr: plannerFocusDate.value,
                    shortDate: getPersianDate(plannerFocusDate.value),
                    dayName: PlannerCore.getPersianWeekday(plannerFocusDate.value)
                }];
            }
            return weekDays.value;
        });

        const monthGrid = Vue.computed(() => PlannerCore.getPersianMonthGrid(plannerFocusDate.value));
        const monthGridCells = Vue.computed(() => monthGrid.value.cells);

        const plannerPeriodLabel = Vue.computed(() => {
            if (plannerView.value === 'daily') return `${PlannerCore.getPersianWeekday(plannerFocusDate.value)} ${getPersianDate(plannerFocusDate.value, true)}`;
            if (plannerView.value === 'monthly') return `${monthGrid.value.monthName} ${new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(monthGrid.value.jy)}`;
            const wd = weekDays.value;
            return `${wd[0].shortDate} تا ${wd[6].shortDate}`;
        });

        const shiftPlannerPeriod = (dir) => {
            if (plannerView.value === 'monthly') {
                plannerFocusDate.value = PlannerCore.shiftJalaliMonth(plannerFocusDate.value, dir);
                return;
            }
            const d = PlannerCore.parseLocalDate(plannerFocusDate.value);
            d.setDate(d.getDate() + (plannerView.value === 'daily' ? dir : dir * 7));
            plannerFocusDate.value = PlannerCore.formatLocalDate(d);
        };
        const goPlannerToday = () => { plannerFocusDate.value = todayStr.value; };
        const selectMonthDay = (dateStr) => { plannerFocusDate.value = dateStr; plannerView.value = 'daily'; };

        // مودال پرش به تاریخ خاص (شمسی و میلادی)
        const jumpModOpen = Vue.ref(false);
        const jumpContext = Vue.ref('planner'); // 'planner' | 'journal'
        const jumpForm = Vue.reactive({ date: todayStr.value, jy: 1405, jm: 9, jd: 15 });
        const openJumpDateModal = (ctx = 'planner') => {
            jumpContext.value = ctx;
            const baseDate = ctx === 'journal' ? journalFocusDate.value : plannerFocusDate.value;
            const j = PlannerCore.getJalaliInfo(baseDate);
            Object.assign(jumpForm, { date: baseDate, jy: j.jy, jm: j.jm, jd: j.jd });
            jumpModOpen.value = true;
        };
        const syncJumpFromGregorian = () => {
            const j = PlannerCore.getJalaliInfo(jumpForm.date);
            jumpForm.jy = j.jy; jumpForm.jm = j.jm; jumpForm.jd = j.jd;
        };
        const syncJumpFromJalali = () => {
            jumpForm.date = PlannerCore.jalaliToDateStr(jumpForm.jy, jumpForm.jm, jumpForm.jd);
        };
        const applyJumpDate = () => {
            if (jumpContext.value === 'journal') {
                journalFocusDate.value = jumpForm.date;
            } else {
                plannerFocusDate.value = jumpForm.date;
            }
            jumpModOpen.value = false;
            showToast(`📅 پرش به تاریخ ${getPersianDate(jumpForm.date, true)}`);
        };

        // تارگت روزانه
        const getDailyTarget = (dateStr) => {
            const v = state.dailyTargets[dateStr];
            return v !== undefined && v !== null ? v : (state.targets.dailyHours || 6);
        };
        const editDailyTarget = async (dateStr) => {
            const current = getDailyTarget(dateStr);
            const val = await openDialog({
                mode: "prompt", title: "ویرایش هدف روزانه",
                message: `هدف مطالعه برای تاریخ ${getPersianDate(dateStr)} (چند ساعت؟):`,
                defaultValue: current, inputType: "number", step: "0.5"
            });
            if (val !== null && val !== "" && !isNaN(Number(val)) && Number(val) >= 0) {
                state.dailyTargets[dateStr] = Number(val);
            }
        };
        const getDayPlannedHrs = (dateStr) => {
            const totalMins = state.planner.filter(p => p.date === dateStr).reduce((acc, t) => acc + (Number(t.duration) || 0), 0);
            return (totalMins / 60).toFixed(1);
        };
        const getDayLoggedHrs = (dateStr) => {
            const totalMins = state.sessions.filter(s => !s.isBreak && s.date === dateStr).reduce((acc, s) => acc + (Number(s.duration) || 0), 0);
            return (totalMins / 60).toFixed(1);
        };

        // ========== آیتم‌های پلنر: تسک‌های برنامه‌ریزی‌شده + جلسات ثبت‌شده سبز ==========
        const getDayLoggedSessions = (dt) => {
            return state.sessions
                .filter(s => !s.isBreak && s.date === dt)
                .map(s => {
                    const start = s.startTime && s.startTime.includes(':') ? s.startTime : '08:00';
                    const dur = Math.max(15, Number(s.duration) || 30);
                    const endMin = Math.min(1439, PlannerCore.timeToMinutes(start) + dur);
                    return {
                        id: 'sess-' + s.id,
                        rawSession: s,
                        isLoggedSession: true,
                        date: s.date,
                        startTime: start,
                        endTime: PlannerCore.minutesToTime(endMin),
                        duration: dur,
                        subjectId: s.subjectId,
                        chapterId: s.chapterId || '',
                        chapterIds: Array.isArray(s.chapterIds) ? s.chapterIds : (s.chapterId ? [s.chapterId] : []),
                        type: s.type || 'مطالعه ثبت‌شده',
                        tests: Number(s.tests) || 0,
                        rating: Number(s.rating) || 8
                    };
                });
        };

        const getDayCardItems = (dt) => {
            const tasks = state.planner.filter(p => p.date === dt).map(t => ({ ...t, isLoggedSession: false, rawTask: t }));
            const logs = getDayLoggedSessions(dt);
            return [...logs, ...tasks].sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""));
        };

        const gridLayoutByDate = Vue.computed(() => {
            const map = new Map();
            for (const t of state.planner) {
                if (t.isAllDay) continue;
                if (!map.has(t.date)) map.set(t.date, []);
                map.get(t.date).push({ ...t, isLoggedSession: false, rawTask: t });
            }
            for (const s of state.sessions) {
                if (s.isBreak || !s.date) continue;
                const start = s.startTime && s.startTime.includes(':') ? s.startTime : '08:00';
                const dur = Math.max(15, Number(s.duration) || 30);
                const endMin = Math.min(1439, PlannerCore.timeToMinutes(start) + dur);
                if (!map.has(s.date)) map.set(s.date, []);
                map.get(s.date).push({
                    id: 'sess-' + s.id,
                    rawSession: s,
                    isLoggedSession: true,
                    date: s.date,
                    startTime: start,
                    endTime: PlannerCore.minutesToTime(endMin),
                    duration: dur,
                    subjectId: s.subjectId,
                    chapterId: s.chapterId || '',
                    chapterIds: Array.isArray(s.chapterIds) ? s.chapterIds : (s.chapterId ? [s.chapterId] : []),
                    type: s.type || 'مطالعه ثبت‌شده',
                    tests: Number(s.tests) || 0,
                    rating: Number(s.rating) || 8
                });
            }
            const layoutMap = new Map();
            for (const [dt, items] of map.entries()) {
                const arranged = PlannerCore.computeTaskLayout(items);
                const perItem = new Map();
                for (const item of arranged) perItem.set(item.task.id, item);
                layoutMap.set(dt, { items: arranged.map(a => a.task), perItem });
            }
            return layoutMap;
        });

        const getGridItems = (dt) => gridLayoutByDate.value.get(dt)?.items || [];
        const getGridItemStyle = (item) => {
            const info = gridLayoutByDate.value.get(item.date)?.perItem.get(item.id);
            const start = info ? info.start : PlannerCore.timeToMinutes(item.startTime || "00:00");
            const size = Math.max(item.duration || 45, 22);
            const totalCols = info ? info.totalCols : 1;
            const col = info ? info.col : 0;

            if (timelineAxis.value === 'horizontal') {
                // محور افقی: ساعت = راست به چپ، ردیف‌های هم‌زمان عمودی
                const pxPerMin = 1.4; // هر ساعت 84 پیکسل
                const rowPct = 100 / totalCols;
                return {
                    right: `${start * pxPerMin}px`,
                    width: `${Math.max(size * pxPerMin, 52)}px`,
                    top: totalCols <= 1 ? '4px' : `calc(${col * rowPct}% + 2px)`,
                    height: totalCols <= 1 ? 'calc(100% - 8px)' : `calc(${rowPct}% - 4px)`
                };
            }
            if (totalCols <= 1) return { top: `${start}px`, height: `${size}px`, left: '4px', right: '4px' };
            const widthPct = 100 / totalCols;
            return { top: `${start}px`, height: `${size}px`, width: `calc(${widthPct}% - 4px)`, left: `calc(${col * widthPct}% + 2px)` };
        };

        // ========== مودال پارت پلنر (با هدف تست، چندانتخابی مبحث و نوع پارت، و افزودن/ویرایش درجا) ==========
        const taskModOpen = Vue.ref(false);
        const tkEditingId = Vue.ref(null);
        const tkError = Vue.ref("");
        const tkData = Vue.reactive({
            id: "", title: "", date: todayStr.value, startTime: "08:00", endTime: "09:30",
            isAllDay: false, subjectId: "", chapterId: "", chapterIds: [], types: [],
            targetTests: 0, priority: "عادی", done: false
        });

        const toggleMultiValue = (arr, val) => {
            const idx = arr.indexOf(val);
            if (idx === -1) arr.push(val);
            else arr.splice(idx, 1);
        };

        const openTaskModal = (dt, t1 = "08:00", t2 = "09:30", taskObj = null) => {
            tkError.value = "";
            if (taskObj) {
                tkEditingId.value = taskObj.id;
                const copy = JSON.parse(JSON.stringify(taskObj));
                if (copy.priority && copy.priority.includes('مهم')) copy.priority = 'مهم';
                else if (copy.priority && copy.priority.includes('تارگت')) copy.priority = 'تارگت';
                else if (!['عادی', 'مهم', 'تارگت'].includes(copy.priority)) copy.priority = 'عادی';
                copy.chapterId = copy.chapterId || "";
                copy.chapterIds = Array.isArray(copy.chapterIds) ? copy.chapterIds : (copy.chapterId ? [copy.chapterId] : []);
                copy.types = Array.isArray(copy.types) ? copy.types : [];
                copy.targetTests = Number(copy.targetTests) || 0;
                Object.assign(tkData, copy);
            } else {
                tkEditingId.value = null;
                Object.assign(tkData, {
                    id: "", title: "", date: dt || todayStr.value, startTime: t1 || "08:00", endTime: t2 || "09:30",
                    isAllDay: false, subjectId: state.subjects[0]?.id || "", chapterId: "", chapterIds: [],
                    types: [], targetTests: 0, priority: "عادی", done: false
                });
            }
            taskModOpen.value = true;
        };

        const saveTkModal = () => {
            if (!tkData.title.trim()) { tkError.value = "لطفاً عنوان پارت را وارد کنید."; return; }
            let duration = 60;
            if (!tkData.isAllDay && tkData.startTime && tkData.endTime) {
                duration = PlannerCore.timeToMinutes(tkData.endTime) - PlannerCore.timeToMinutes(tkData.startTime);
                if (duration <= 0) duration = 30;
            }
            const payload = {
                ...JSON.parse(JSON.stringify(tkData)),
                title: tkData.title.trim(),
                duration,
                targetTests: Math.max(0, Number(tkData.targetTests) || 0),
                chapterId: tkData.chapterIds[0] || tkData.chapterId || ""
            };
            if (tkEditingId.value) {
                const idx = state.planner.findIndex(p => p.id === tkEditingId.value);
                if (idx !== -1) state.planner[idx] = { ...payload, id: tkEditingId.value };
            } else {
                state.planner.push({ ...payload, id: generateId() });
            }
            taskModOpen.value = false;
        };

        const delTPlanner = () => { if (tkEditingId.value) state.planner = state.planner.filter(p => p.id !== tkEditingId.value); };
        const deleteTask = (id) => { state.planner = state.planner.filter(p => p.id !== id); };

        const toggleTaskDone = async (task) => {
            task.done = !task.done;
            if (task.done) {
                const ok = await openDialog({
                    mode: "confirm", title: "ثبت در تاریخچه",
                    message: `پارت «${task.title}» انجام شد! آیا مایلید در تاریخچه مطالعه نیز ثبت شود؟`
                });
                if (ok) {
                    openLogModal({
                        subjectId: task.subjectId,
                        chapterId: task.chapterId || "",
                        chapterIds: Array.isArray(task.chapterIds) ? [...task.chapterIds] : (task.chapterId ? [task.chapterId] : []),
                        type: (Array.isArray(task.types) && task.types.length ? task.types.join(' + ') : task.title),
                        types: Array.isArray(task.types) ? [...task.types] : [],
                        duration: task.duration || 60,
                        tests: Number(task.targetTests) || 0,
                        startTime: task.startTime || "10:00",
                        date: task.date,
                        isBreak: false
                    });
                }
            }
        };

        // ========== تعویق / Postpone و ثبت بخش انجام‌شده + انتقال باقی‌مانده ==========
        const postponeModOpen = Vue.ref(false);
        const postponeForm = Vue.reactive({
            taskId: "",
            mode: "full", // 'full' | 'partial'
            targetDate: "",
            targetTime: "09:00",
            doneMinutes: 60,
            doneTests: 0,
            rating: 8
        });
        const postponeTaskObj = Vue.computed(() => state.planner.find(p => p.id === postponeForm.taskId) || null);
        const postponeSplitPreview = Vue.computed(() => {
            if (!postponeTaskObj.value) return { plannedMins: 0, plannedTests: 0, completedMins: 0, completedTests: 0, remainingMins: 0, remainingTests: 0 };
            return PlannerCore.computePostponeSplit(postponeTaskObj.value, postponeForm.doneMinutes, postponeForm.doneTests);
        });

        const openPostponeModal = (task) => {
            if (!task) return;
            const dur = Math.max(15, Number(task.duration) || 60);
            Object.assign(postponeForm, {
                taskId: task.id,
                mode: "full",
                targetDate: PlannerCore.addDays(task.date || todayStr.value, 1),
                targetTime: task.startTime || "09:00",
                doneMinutes: Math.round(dur / 2),
                doneTests: Math.round((Number(task.targetTests) || 0) / 2),
                rating: 8
            });
            postponeModOpen.value = true;
        };

        const applyPostpone = () => {
            const idx = state.planner.findIndex(p => p.id === postponeForm.taskId);
            if (idx === -1) { postponeModOpen.value = false; return; }
            const task = state.planner[idx];
            const targetDate = postponeForm.targetDate || PlannerCore.addDays(task.date, 1);
            const targetStart = postponeForm.targetTime || task.startTime || "09:00";

            if (postponeForm.mode === 'full') {
                task.date = targetDate;
                if (!task.isAllDay) {
                    task.startTime = targetStart;
                    const endM = Math.min(1439, PlannerCore.timeToMinutes(targetStart) + (Number(task.duration) || 60));
                    task.endTime = PlannerCore.minutesToTime(endM);
                }
                showToast(`⏩ پارت «${task.title}» به ${getPersianDate(targetDate)} منتقل شد.`);
            } else {
                const split = PlannerCore.computePostponeSplit(task, postponeForm.doneMinutes, postponeForm.doneTests);
                // ۱. ثبت بخش انجام‌شده در تاریخچه مطالعه (و نمایش سبز در پلنر امروز)
                if (split.completedMins > 0 || split.completedTests > 0) {
                    const logDur = Math.max(1, split.completedMins);
                    state.sessions.unshift({
                        id: generateId(),
                        isBreak: false,
                        subjectId: task.subjectId || state.subjects[0]?.id || "",
                        chapterId: task.chapterId || "",
                        chapterIds: Array.isArray(task.chapterIds) ? [...task.chapterIds] : (task.chapterId ? [task.chapterId] : []),
                        type: (Array.isArray(task.types) && task.types.length ? task.types.join(' + ') : task.title),
                        types: Array.isArray(task.types) ? [...task.types] : [],
                        date: task.date,
                        startTime: task.startTime || "09:00",
                        duration: logDur,
                        tests: split.completedTests,
                        rating: Number(postponeForm.rating) || 8
                    });
                }

                // ۲. حذف پارت برنامه‌ریزی‌شده فعلی از امروز (چون بخش انجام‌شده به‌صورت سبز ✅ ثبت شد)
                if (split.remainingMins > 0 || split.remainingTests > 0) {
                    const remDur = Math.max(15, split.remainingMins || 30);
                    const remStartMin = PlannerCore.timeToMinutes(targetStart);
                    const remEnd = PlannerCore.minutesToTime(Math.min(1439, remStartMin + remDur));
                    const nextTask = {
                        ...JSON.parse(JSON.stringify(task)),
                        id: generateId(),
                        title: `${task.title} (باقی‌مانده)`,
                        date: targetDate,
                        startTime: targetStart,
                        endTime: remEnd,
                        duration: remDur,
                        targetTests: split.remainingTests,
                        done: false
                    };
                    state.planner.splice(idx, 1);

                    // ۳. ایجاد پارت باقی‌مانده در روز جدید انتخاب‌شده
                    state.planner.push(nextTask);
                    showToast(`✅ بخش انجام‌شده ثبت و باقی‌مانده (${remDur}د / ${split.remainingTests} تست) به ${getPersianDate(targetDate)} منتقل شد!`);
                } else {
                    task.done = true;
                    showToast(`✅ کل پارت «${task.title}» تکمیل و ثبت شد!`);
                }
            }
            postponeModOpen.value = false;
        };

        // ========== درگ ایجاد و جابجایی با لغو خودکار هنگام برگشت به مبدا ==========
        const isDragging = Vue.ref(false);
        const dragDate = Vue.ref(null);
        const dragAnchorMin = Vue.ref(0);
        const dragHoverMin = Vue.ref(0);
        const dragMovedAway = Vue.ref(false);

        const startDrag = (dateStr, hour, quarter) => {
            isDragging.value = true;
            dragDate.value = dateStr;
            const slotStart = hour * 60 + quarter * 15;
            dragAnchorMin.value = slotStart;
            dragHoverMin.value = slotStart;
            dragMovedAway.value = false;
        };
        const onDragEnter = (dateStr, hour, quarter) => {
            if (isDragging.value && dragDate.value === dateStr) {
                const slot = hour * 60 + quarter * 15;
                if (slot !== dragAnchorMin.value) dragMovedAway.value = true;
                dragHoverMin.value = slot;
            }
        };
        const onGlobalMouseUp = () => {
            if (isDragging.value) {
                isDragging.value = false;
                // اگر کاربر کشیده و دوباره به خانه شروع برگشته -> لغو ایجاد پارت!
                if (dragMovedAway.value && dragHoverMin.value === dragAnchorMin.value) {
                    dragDate.value = null;
                    dragMovedAway.value = false;
                    return;
                }
                const s = Math.min(dragAnchorMin.value, dragHoverMin.value);
                let e = Math.max(dragAnchorMin.value, dragHoverMin.value) + 15;
                if (e - s < 30) e = s + 30;
                openTaskModal(dragDate.value, PlannerCore.minutesToTime(s), PlannerCore.minutesToTime(e));
                dragDate.value = null;
                dragMovedAway.value = false;
            }
        };
        const dragBoxStyle = Vue.computed(() => {
            const s = Math.min(dragAnchorMin.value, dragHoverMin.value);
            const e = Math.max(dragAnchorMin.value, dragHoverMin.value) + 15;
            if (timelineAxis.value === 'horizontal') {
                const pxPerMin = 1.4;
                return { right: `${s * pxPerMin}px`, width: `${Math.max((e - s) * pxPerMin, 28)}px`, top: '4px', bottom: '4px' };
            }
            return { top: `${s}px`, height: `${Math.max(e - s, 20)}px` };
        });
        const previewTimeRange = Vue.computed(() => {
            const s = Math.min(dragAnchorMin.value, dragHoverMin.value);
            const e = Math.max(dragAnchorMin.value, dragHoverMin.value) + 15;
            return `${PlannerCore.minutesToTime(s)} - ${PlannerCore.minutesToTime(e)}`;
        });

        const draggedTaskId = Vue.ref(null);
        const dragOverTarget = Vue.reactive({ date: "", h: null, q: null });
        const setDragOverTarget = (date, h, q) => { dragOverTarget.date = date; dragOverTarget.h = h; dragOverTarget.q = q; };
        const onTaskDragStart = (item) => { if (!item.isLoggedSession) draggedTaskId.value = item.id; };
        const onTaskDragEnd = () => { draggedTaskId.value = null; dragOverTarget.date = ""; dragOverTarget.h = null; dragOverTarget.q = null; };
        const onTaskDrop = (dateStr, mode = 'grid') => {
            if (!draggedTaskId.value) return;
            const task = state.planner.find(p => p.id === draggedTaskId.value);
            if (task) {
                task.date = dateStr;
                if (mode === 'grid' && dragOverTarget.date === dateStr && dragOverTarget.h !== null) {
                    const totalM = dragOverTarget.h * 60 + dragOverTarget.q * 15;
                    task.startTime = PlannerCore.minutesToTime(totalM);
                    const endM = Math.min(1439, totalM + (Number(task.duration) || 60));
                    task.endTime = PlannerCore.minutesToTime(endM);
                    task.duration = Math.max(15, endM - totalM);
                }
            }
            onTaskDragEnd();
        };

        // ========== داشبورد، استریک دولینگویی و ژورنال ==========
        const dashStats = Vue.computed(() => PlannerCore.computeDashStats(state.sessions, todayStr.value));
        const streaks = Vue.computed(() => PlannerCore.computeStreaks(state.sessions, state.dailyTargets, state.targets.dailyHours, todayStr.value));
        const weeklyExamCount = Vue.computed(() => {
            const weekStart = PlannerCore.addDays(todayStr.value, -6);
            return state.exams.filter(e => e.date >= weekStart && e.date <= todayStr.value).length;
        });

        // همگام‌سازی خودکار ژورنال امروز با reflection داشبورد
        const dashJournalSubj = Vue.ref("");
        const dashJournalTags = Vue.ref("");
        const saveDashboardJournal = () => {
            const pos = (state.reflection.positives || "").trim();
            const neg = (state.reflection.negatives || "").trim();
            if (!pos && !neg) {
                showToast("لطفاً حداقل یکی از بخش‌های دستاورد یا چالش را بنویسید.");
                return;
            }
            if (!Array.isArray(state.journals)) state.journals = [];
            const nowIso = new Date().toISOString();
            const existing = state.journals.find(j => j.date === todayStr.value);
            if (existing) {
                existing.positives = pos;
                existing.negatives = neg;
                existing.subjectId = dashJournalSubj.value || existing.subjectId || "";
                existing.tags = dashJournalTags.value || existing.tags || "";
                existing.updatedAt = nowIso;
            } else {
                state.journals.unshift({
                    id: generateId(),
                    date: todayStr.value,
                    positives: pos,
                    negatives: neg,
                    notes: "",
                    subjectId: dashJournalSubj.value || "",
                    tags: dashJournalTags.value || "",
                    updatedAt: nowIso
                });
            }
            persistNow();
            showToast("📓 ژورنال امروز با موفقیت در تاریخچه ثبت شد!");
        };

        // تب اختصاصی ژورنال و آرشیو اشتباهات
        const journalPeriodLabel = Vue.computed(() => {
            if (journalPeriod.value === 'daily') return `${PlannerCore.getPersianWeekday(journalFocusDate.value)} ${getPersianDate(journalFocusDate.value, true)}`;
            if (journalPeriod.value === 'weekly') {
                const wd = PlannerCore.getWeekDays(journalFocusDate.value);
                return `${wd[0].shortDate} تا ${wd[6].shortDate}`;
            }
            if (journalPeriod.value === 'monthly') {
                const j = PlannerCore.getJalaliInfo(journalFocusDate.value);
                return `${j.monthName} ${new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(j.jy)}`;
            }
            if (journalPeriod.value === 'yearly') {
                const j = PlannerCore.getJalaliInfo(journalFocusDate.value);
                return `سال ${new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(j.jy)}`;
            }
            if (journalPeriod.value === 'range') return TIME_RANGE_OPTIONS.find(r => r.key === journalRange.value)?.label || 'بازه زمانی';
            return 'کل تاریخچه ژورنال';
        });

        const shiftJournalPeriod = (dir) => {
            if (journalPeriod.value === 'monthly') {
                journalFocusDate.value = PlannerCore.shiftJalaliMonth(journalFocusDate.value, dir);
                return;
            }
            if (journalPeriod.value === 'yearly') {
                journalFocusDate.value = PlannerCore.shiftJalaliMonth(journalFocusDate.value, dir * 12);
                return;
            }
            const d = PlannerCore.parseLocalDate(journalFocusDate.value);
            d.setDate(d.getDate() + (journalPeriod.value === 'weekly' ? dir * 7 : dir));
            journalFocusDate.value = PlannerCore.formatLocalDate(d);
        };

        const filteredJournals = Vue.computed(() => PlannerCore.filterJournals(state.journals, {
            periodMode: journalPeriod.value,
            focusDate: journalFocusDate.value,
            rangeKey: journalRange.value,
            refDateStr: todayStr.value,
            query: journalSearch.value,
            subjectIds: journalFilterSubs.value,
            category: journalCategory.value
        }));

        const journalModOpen = Vue.ref(false);
        const journalForm = Vue.reactive({
            id: null, date: todayStr.value, subjectId: "", tags: "", positives: "", negatives: "", notes: ""
        });
        const openJournalModal = (entry = null) => {
            if (entry) {
                Object.assign(journalForm, JSON.parse(JSON.stringify(entry)));
            } else {
                Object.assign(journalForm, {
                    id: null, date: journalFocusDate.value || todayStr.value, subjectId: "", tags: "",
                    positives: "", negatives: "", notes: ""
                });
            }
            journalModOpen.value = true;
        };
        const saveJournalModal = () => {
            if (!journalForm.positives.trim() && !journalForm.negatives.trim() && !journalForm.notes.trim()) {
                showToast("لطفاً متنی برای ثبت وارد کنید.");
                return;
            }
            if (!Array.isArray(state.journals)) state.journals = [];
            const payload = {
                id: journalForm.id || generateId(),
                date: journalForm.date || todayStr.value,
                subjectId: journalForm.subjectId || "",
                tags: (journalForm.tags || "").trim(),
                positives: (journalForm.positives || "").trim(),
                negatives: (journalForm.negatives || "").trim(),
                notes: (journalForm.notes || "").trim(),
                updatedAt: new Date().toISOString()
            };
            if (journalForm.id) {
                const idx = state.journals.findIndex(j => j.id === journalForm.id);
                if (idx !== -1) state.journals[idx] = payload;
            } else {
                state.journals.unshift(payload);
            }
            if (payload.date === todayStr.value) {
                state.reflection.positives = payload.positives;
                state.reflection.negatives = payload.negatives;
            }
            journalModOpen.value = false;
            showToast("📓 یادداشت ژورنال ذخیره شد.");
        };
        const deleteJournalEntry = async (id) => {
            const ok = await openDialog({ mode: "confirm", title: "حذف یادداشت ژورنال", message: "آیا از حذف این ژورنال مطمئن هستید؟", danger: true });
            if (ok) state.journals = state.journals.filter(j => j.id !== id);
        };

        // ========== کارهای روزانه (Todo) ==========
        const todoInput = Vue.ref("");
        const todoPrio = Vue.ref(state.priorities[0]);
        const sortedTodos = Vue.computed(() => !state.todos ? [] : [...state.todos].sort((a, b) => Number(a.done) - Number(b.done)));
        const addTodo = () => {
            if (!todoInput.value.trim()) return;
            if (!state.todos) state.todos = [];
            state.todos.push({ id: generateId(), text: todoInput.value.trim(), priority: todoPrio.value, done: false });
            todoInput.value = "";
        };
        const delTodo = (id) => { state.todos = state.todos.filter(t => t.id !== id); };
        const todoEditModOpen = Vue.ref(false);
        const todoEditForm = Vue.reactive({ id: "", text: "", priority: "" });
        const openTodoEditModal = (t) => { Object.assign(todoEditForm, { id: t.id, text: t.text, priority: t.priority }); todoEditModOpen.value = true; };
        const saveTodoEdit = () => {
            const target = state.todos.find(t => t.id === todoEditForm.id);
            if (target && todoEditForm.text.trim()) {
                target.text = todoEditForm.text.trim();
                target.priority = todoEditForm.priority;
            }
            todoEditModOpen.value = false;
        };

        const targetsModOpen = Vue.ref(false);
        const openTargetsModal = () => { targetsModOpen.value = true; };

        // ========== کرنومتر و پومودورو با رینگ‌تون آلارم ویندوز ۱۰ ==========
        const timeSeconds = Vue.ref(0);
        const tIsRun = Vue.ref(false);
        let timerInterval = null;
        let runStartedAt = 0;
        let accumulatedMs = 0;

        const syncTimer = () => {
            const totalMs = tIsRun.value ? accumulatedMs + (Date.now() - runStartedAt) : accumulatedMs;
            timeSeconds.value = Math.floor(totalMs / 1000);
        };
        const fmtTime = Vue.computed(() => {
            const h = Math.floor(timeSeconds.value / 3600).toString().padStart(2, '0');
            const m = Math.floor((timeSeconds.value % 3600) / 60).toString().padStart(2, '0');
            const s = (timeSeconds.value % 60).toString().padStart(2, '0');
            return `${h}:${m}:${s}`;
        });
        const tRun = () => {
            if (tIsRun.value) return;
            tIsRun.value = true;
            runStartedAt = Date.now();
            timerInterval = setInterval(syncTimer, 250);
        };
        const tStop = () => {
            if (!tIsRun.value) return;
            accumulatedMs += Date.now() - runStartedAt;
            tIsRun.value = false;
            clearInterval(timerInterval);
            syncTimer();
            const mins = Math.max(Math.round(timeSeconds.value / 60), 1);
            openLogModal({ duration: mins });
        };
        const tReset = () => {
            tIsRun.value = false;
            clearInterval(timerInterval);
            accumulatedMs = 0; runStartedAt = 0; timeSeconds.value = 0;
        };

        const pomoPhase = Vue.ref("focus");
        const pomoDraftFocus = Vue.ref(state.pomodoro.focusMin);
        const pomoDraftBreak = Vue.ref(state.pomodoro.breakMin);
        const pomoRemainingSec = Vue.ref(state.pomodoro.focusMin * 60);
        const pomoIsRun = Vue.ref(false);
        const pomoRounds = Vue.ref(0);
        const pomoSubjectId = Vue.ref(state.subjects[0]?.id || "");
        const pomoChapterIds = Vue.ref([]);
        let pomoInterval = null;
        let pomoEndAt = 0;

        const fmtPomoTime = Vue.computed(() => {
            const sec = Math.max(0, pomoRemainingSec.value);
            const m = Math.floor(sec / 60).toString().padStart(2, '0');
            const s = (sec % 60).toString().padStart(2, '0');
            return `${m}:${s}`;
        });

        // رینگ‌تون چندصدایی شبیه آلارم ویندوز ۱۰ + استاپ‌واچ
        let sharedAudioCtx = null;
        let alarmLoopTimer = null;
        let alarmTimeoutTimer = null;
        const alarmRinging = Vue.reactive({ active: false, title: "", message: "", finishedPhase: "focus", elapsedMin: 25 });

        const getAudioCtx = () => {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
            if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume().catch(() => {});
            return sharedAudioCtx;
        };

        const playSingleTone = (ctx, freq, startTime, dur, type = 'triangle', vol = 0.25) => {
            const osc = ctx.createOscillator();
            const oscHarmonic = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, startTime);
            oscHarmonic.type = 'sine';
            oscHarmonic.frequency.setValueAtTime(freq * 2, startTime);

            gain.gain.setValueAtTime(0.001, startTime);
            gain.gain.exponentialRampToValueAtTime(Math.max(0.01, vol), startTime + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

            const hGain = ctx.createGain();
            hGain.gain.value = 0.22;

            osc.connect(gain);
            oscHarmonic.connect(hGain);
            hGain.connect(gain);
            gain.connect(ctx.destination);
            osc.start(startTime);
            oscHarmonic.start(startTime);
            osc.stop(startTime + dur + 0.02);
            oscHarmonic.stop(startTime + dur + 0.02);
        };

        const playAlarmCycle = (soundType = state.pomodoro.alarmSound, volume = state.pomodoro.alarmVolume) => {
            try {
                const ctx = getAudioCtx();
                if (!ctx) return;
                const t = ctx.currentTime;
                const v = Math.max(0.05, Math.min(1, Number(volume) || 0.85)) * 0.32;

                if (soundType === 'stopwatch') {
                    // صدای دیجیتال کرنومتر / استاپ‌واچ کلاسیک
                    playSingleTone(ctx, 1318.5, t + 0.00, 0.11, 'square', v * 0.45);
                    playSingleTone(ctx, 1318.5, t + 0.14, 0.11, 'square', v * 0.45);
                    playSingleTone(ctx, 1760.0, t + 0.29, 0.22, 'triangle', v * 0.65);
                } else if (soundType === 'gentle') {
                    // ملودی ملایم
                    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
                        playSingleTone(ctx, f, t + idx * 0.18, 0.48, 'sine', v * 0.8);
                    });
                } else {
                    // زنگ آلارم ویندوز ۱۰ (Chimes ملودیک بالارونده)
                    const notes = [
                        { f: 523.25, o: 0.00, d: 0.28 }, // C5
                        { f: 659.25, o: 0.14, d: 0.28 }, // E5
                        { f: 783.99, o: 0.28, d: 0.30 }, // G5
                        { f: 987.77, o: 0.42, d: 0.34 }, // B5
                        { f: 1046.5, o: 0.56, d: 0.55 }, // C6
                        { f: 783.99, o: 0.82, d: 0.26 }, // G5
                        { f: 1046.5, o: 0.96, d: 0.60 }  // C6
                    ];
                    notes.forEach(n => playSingleTone(ctx, n.f, t + n.o, n.d, 'triangle', v));
                }
            } catch (_) {}
        };

        const stopAlarmRing = (andLog = false) => {
            if (alarmLoopTimer) { clearInterval(alarmLoopTimer); alarmLoopTimer = null; }
            if (alarmTimeoutTimer) { clearTimeout(alarmTimeoutTimer); alarmTimeoutTimer = null; }
            const wasFocus = alarmRinging.finishedPhase === 'focus';
            const elapsed = alarmRinging.elapsedMin;
            alarmRinging.active = false;
            if (andLog) {
                openLogModal({
                    isBreak: !wasFocus,
                    subjectId: pomoSubjectId.value || state.subjects[0]?.id || "",
                    chapterIds: [...pomoChapterIds.value],
                    chapterId: pomoChapterIds.value[0] || "",
                    duration: elapsed,
                    type: wasFocus ? 'مطالعه اولیه / درس‌نامه' : 'استراحت بین پارت‌های درسی'
                });
            }
        };

        const startAlarmRing = (phaseFinished, elapsedMin) => {
            stopAlarmRing(false);
            alarmRinging.active = true;
            alarmRinging.finishedPhase = phaseFinished;
            alarmRinging.elapsedMin = elapsedMin;
            alarmRinging.title = phaseFinished === 'focus' ? '🔔 زمان مطالعه پومودورو تمام شد!' : '☕ زمان استراحت تمام شد!';
            alarmRinging.message = phaseFinished === 'focus'
                ? `${elapsedMin} دقیقه مطالعه عمیق به پایان رسید. می‌توانید همین الان با تیک سبز در پلنر و تاریخچه ثبتش کنید.`
                : `استراحت ${elapsedMin} دقیقه‌ای تمام شد. آماده دور بعدی هستید؟`;
            playAlarmCycle();
            alarmLoopTimer = setInterval(() => playAlarmCycle(), 1750);
            alarmTimeoutTimer = setTimeout(() => stopAlarmRing(false), 45000);
        };

        const testAlarmSound = () => {
            playAlarmCycle(state.pomodoro.alarmSound, state.pomodoro.alarmVolume);
        };

        const switchPomoPhase = (phase) => {
            pomoIsRun.value = false;
            clearInterval(pomoInterval);
            pomoPhase.value = phase;
            pomoRemainingSec.value = (phase === 'focus' ? state.pomodoro.focusMin : state.pomodoro.breakMin) * 60;
        };

        const syncPomo = () => {
            if (!pomoIsRun.value) return;
            const rem = Math.max(0, Math.ceil((pomoEndAt - Date.now()) / 1000));
            pomoRemainingSec.value = rem;
            if (rem <= 0) {
                pomoIsRun.value = false;
                clearInterval(pomoInterval);
                const finishedPhase = pomoPhase.value;
                const finishedMin = finishedPhase === 'focus' ? state.pomodoro.focusMin : state.pomodoro.breakMin;
                if (finishedPhase === 'focus') pomoRounds.value++;
                startAlarmRing(finishedPhase, finishedMin);
                if (state.pomodoro.autoSwitch) {
                    switchPomoPhase(finishedPhase === 'focus' ? 'break' : 'focus');
                }
            }
        };

        const pomoStart = () => {
            if (pomoIsRun.value) return;
            getAudioCtx();
            if (pomoRemainingSec.value <= 0) {
                pomoRemainingSec.value = (pomoPhase.value === 'focus' ? state.pomodoro.focusMin : state.pomodoro.breakMin) * 60;
            }
            pomoEndAt = Date.now() + pomoRemainingSec.value * 1000;
            pomoIsRun.value = true;
            pomoInterval = setInterval(syncPomo, 250);
        };
        const pomoPause = () => { if (!pomoIsRun.value) return; syncPomo(); pomoIsRun.value = false; clearInterval(pomoInterval); };
        const pomoReset = () => { stopAlarmRing(false); switchPomoPhase(pomoPhase.value); };
        const applyPomoPreset = (fMin, bMin) => {
            pomoDraftFocus.value = fMin; pomoDraftBreak.value = bMin;
            state.pomodoro.focusMin = fMin; state.pomodoro.breakMin = bMin;
            switchPomoPhase(pomoPhase.value);
            showToast(`🍅 پومودورو روی ${fMin} / ${bMin} دقیقه تنظیم شد.`);
        };
        const isPomoPreset = (fMin, bMin) => state.pomodoro.focusMin === fMin && state.pomodoro.breakMin === bMin;
        const saveCustomPomo = () => {
            const f = Math.max(1, Math.min(300, Math.round(Number(pomoDraftFocus.value) || 25)));
            const b = Math.max(1, Math.min(120, Math.round(Number(pomoDraftBreak.value) || 5)));
            pomoDraftFocus.value = f; pomoDraftBreak.value = b;
            state.pomodoro.focusMin = f; state.pomodoro.breakMin = b;
            switchPomoPhase(pomoPhase.value);
            showToast(`⚙️ زمان پومودورو به ${f} دقیقه مطالعه / ${b} دقیقه استراحت تغییر یافت.`);
        };
        const pomoFinishAndLog = () => {
            pomoPause();
            const totalSec = (pomoPhase.value === 'focus' ? state.pomodoro.focusMin : state.pomodoro.breakMin) * 60;
            const elapsedMin = Math.max(1, Math.round((totalSec - pomoRemainingSec.value) / 60) || (pomoPhase.value === 'focus' ? state.pomodoro.focusMin : state.pomodoro.breakMin));
            openLogModal({
                isBreak: pomoPhase.value === 'break',
                subjectId: pomoSubjectId.value || state.subjects[0]?.id || "",
                chapterIds: [...pomoChapterIds.value],
                chapterId: pomoChapterIds.value[0] || "",
                duration: elapsedMin,
                type: pomoPhase.value === 'break' ? 'استراحت بین پارت‌های درسی' : 'مطالعه اولیه / درس‌نامه'
            });
        };

        // ========== مودال ثبت گزارش واقعی (Log Modal) ==========
        const logModOpen = Vue.ref(false);
        const lhError = Vue.ref("");
        const lhData = Vue.reactive({
            id: null, isBreak: false, subjectId: "", chapterId: "", chapterIds: [],
            type: "مطالعه اولیه / درس‌نامه", types: ["مطالعه اولیه / درس‌نامه"],
            date: todayStr.value, startTime: "10:00", duration: 60, tests: 0, rating: 8
        });

        const setLogBreakMode = (isBreak) => {
            lhData.isBreak = isBreak;
            lhError.value = "";
            if (isBreak && !lhData.id) lhData.type = "استراحت بین پارت‌های درسی";
            else if (!isBreak && !lhData.id) {
                lhData.type = "مطالعه اولیه / درس‌نامه";
                lhData.types = ["مطالعه اولیه / درس‌نامه"];
            }
        };

        const openLogModal = (preset = {}) => {
            lhError.value = "";
            const now = new Date();
            const curTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
            const rawPreset = JSON.parse(JSON.stringify(preset || {}));
            const presetChIds = Array.isArray(rawPreset.chapterIds) ? rawPreset.chapterIds : (rawPreset.chapterId ? [rawPreset.chapterId] : []);
            const presetTypes = Array.isArray(rawPreset.types) && rawPreset.types.length
                ? rawPreset.types
                : (rawPreset.type ? String(rawPreset.type).split(' + ').filter(Boolean) : ["مطالعه اولیه / درس‌نامه"]);

            Object.assign(lhData, {
                id: null, isBreak: false, subjectId: state.subjects[0]?.id || "", chapterId: "",
                date: todayStr.value, startTime: curTime, duration: 60, tests: 0, rating: 8,
                ...rawPreset,
                chapterIds: presetChIds,
                types: presetTypes
            });
            logModOpen.value = true;
        };

        const saveLogData = () => {
            if (!lhData.isBreak && !lhData.subjectId) { lhError.value = "لطفاً درس مورد نظر را انتخاب کنید."; return; }
            if (!lhData.duration || Number(lhData.duration) <= 0) { lhError.value = "لطفاً مدت زمان معتبر وارد کنید."; return; }
            const payload = JSON.parse(JSON.stringify(lhData));
            if (!payload.isBreak) {
                payload.chapterId = payload.chapterIds[0] || payload.chapterId || "";
                payload.type = (Array.isArray(payload.types) && payload.types.length)
                    ? payload.types.join(' + ')
                    : (payload.type || "مطالعه اولیه / درس‌نامه");
            }
            if (payload.id) {
                const idx = state.sessions.findIndex(s => s.id === payload.id);
                if (idx !== -1) state.sessions[idx] = payload;
            } else {
                payload.id = generateId();
                state.sessions.unshift(payload);
            }
            logModOpen.value = false;
            showToast("✅ گزارش در تاریخچه و پلنر ثبت شد!");
            if (currentTab.value === 'analytics') Vue.nextTick(() => requestAnimationFrame(build_charts));
        };

        const deleteSession = async (id) => {
            const ok = await openDialog({ mode: "confirm", title: "حذف گزارش", message: "آیا از حذف این گزارش مطمئن هستید؟", danger: true });
            if (ok) {
                state.sessions = state.sessions.filter(s => s.id !== id);
                if (currentTab.value === 'analytics') Vue.nextTick(() => requestAnimationFrame(build_charts));
            }
        };

        // ========== مدیریت دروس و درخت پله‌ای + افزودن/ویرایش درجا در مودال‌ها ==========
        const quickSubj = async (autoAssignFn = null) => {
            const name = await openDialog({ mode: "prompt", title: "درس جدید", message: "نام درس جدید را وارد کنید:" });
            if (name && name.trim()) {
                const colors = ["#6366f1", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#06b6d4"];
                const newSub = {
                    id: generateId(), name: name.trim(), emoji: "📚",
                    color: colors[Math.floor(Math.random() * colors.length)], chapters: []
                };
                state.subjects.push(newSub);
                if (typeof autoAssignFn === 'function') autoAssignFn(newSub.id);
                showToast(`📚 درس «${newSub.name}» اضافه شد.`);
            }
        };

        const subjModOpen = Vue.ref(false);
        const subjEditForm = Vue.reactive({ id: "", name: "", emoji: "📚", color: "#6366f1" });
        const openSubjectEditModal = (subOrId) => {
            const sub = typeof subOrId === 'string' ? subjectById.value.get(subOrId) : subOrId;
            if (!sub) return;
            Object.assign(subjEditForm, { id: sub.id, name: sub.name, emoji: sub.emoji, color: sub.color });
            subjModOpen.value = true;
        };
        const saveSubjectEdit = () => {
            const s = state.subjects.find(x => x.id === subjEditForm.id);
            if (s && subjEditForm.name.trim()) {
                s.name = subjEditForm.name.trim();
                s.emoji = subjEditForm.emoji || "📚";
                s.color = subjEditForm.color || "#6366f1";
            }
            subjModOpen.value = false;
        };
        const deleteSubject = async (id) => {
            const ok = await openDialog({ mode: "confirm", title: "حذف درس", message: "با حذف درس، تمام مباحث آن نیز حذف می‌شوند. ادامه می‌دهید؟", danger: true });
            if (ok) state.subjects = state.subjects.filter(s => s.id !== id);
        };

        const chpModOpen = Vue.ref(false);
        const chpForm = Vue.reactive({ subId: "", parentId: null, id: null, name: "", estMinutes: 60, bookmarked: false });
        let chpOnSaveCallback = null;

        const openChapterModal = (subId, chObj = null, parentId = null, onSaved = null) => {
            chpOnSaveCallback = onSaved;
            if (chObj) {
                const node = typeof chObj === 'string' ? PlannerCore.findChapterInfo(getSubjectChapters(subId), chObj)?.node : chObj;
                if (!node) return;
                Object.assign(chpForm, {
                    subId, parentId: null, id: node.id, name: node.name,
                    estMinutes: Number(node.estMinutes) || 60, bookmarked: Boolean(node.bookmarked)
                });
            } else {
                Object.assign(chpForm, { subId, parentId, id: null, name: "", estMinutes: 60, bookmarked: false });
            }
            chpModOpen.value = true;
        };

        const saveChapterModal = () => {
            if (!chpForm.name.trim()) return;
            const sub = state.subjects.find(s => s.id === chpForm.subId);
            if (!sub) return;
            if (!sub.chapters) sub.chapters = [];
            const est = Math.max(5, Number(chpForm.estMinutes) || 60);
            let savedId = chpForm.id;
            if (chpForm.id) {
                const info = PlannerCore.findChapterInfo(sub.chapters, chpForm.id);
                if (info) {
                    info.node.name = chpForm.name.trim();
                    info.node.estMinutes = est;
                    info.node.bookmarked = Boolean(chpForm.bookmarked);
                }
            } else {
                savedId = generateId();
                const newNode = {
                    id: savedId, name: chpForm.name.trim(), estMinutes: est,
                    bookmarked: Boolean(chpForm.bookmarked), expanded: true, children: []
                };
                if (chpForm.parentId) {
                    const pInfo = PlannerCore.findChapterInfo(sub.chapters, chpForm.parentId);
                    if (pInfo) {
                        if (!Array.isArray(pInfo.node.children)) pInfo.node.children = [];
                        pInfo.node.expanded = true;
                        pInfo.node.children.push(newNode);
                    } else sub.chapters.push(newNode);
                } else {
                    sub.chapters.push(newNode);
                }
            }
            chpModOpen.value = false;
            if (typeof chpOnSaveCallback === 'function' && savedId) {
                chpOnSaveCallback(savedId);
                chpOnSaveCallback = null;
            }
        };

        const deleteChapter = (subId, chId) => {
            const sub = state.subjects.find(s => s.id === subId);
            if (!sub) return;
            const info = PlannerCore.findChapterInfo(sub.chapters, chId);
            if (info) info.parentArray.splice(info.index, 1);
        };

        const toggleChapterBookmark = (node) => { node.bookmarked = !node.bookmarked; };
        const indentChapterNode = ({ subId, nodeId }) => {
            const sub = state.subjects.find(s => s.id === subId);
            if (!sub) return;
            const info = PlannerCore.findChapterInfo(sub.chapters, nodeId);
            if (!info || info.index === 0) return;
            const prevSibling = info.parentArray[info.index - 1];
            PlannerCore.moveChapterNode(sub.chapters, nodeId, prevSibling.id, 'inside');
        };
        const outdentChapterNode = ({ subId, nodeId }) => {
            const sub = state.subjects.find(s => s.id === subId);
            if (!sub) return;
            const findParent = (arr, parentNode = null) => {
                for (let i = 0; i < arr.length; i++) {
                    if (arr[i].id === nodeId) return { parentNode, arr, index: i };
                    if (arr[i].children && arr[i].children.length) {
                        const r = findParent(arr[i].children, arr[i]);
                        if (r) return r;
                    }
                }
                return null;
            };
            const res = findParent(sub.chapters);
            if (res && res.parentNode) {
                PlannerCore.moveChapterNode(sub.chapters, nodeId, res.parentNode.id, 'after');
            }
        };

        const chapterDragState = Vue.reactive({ subId: "", nodeId: "", overId: "", mode: "after" });
        const onChapterDragStart = ({ subId, nodeId }) => {
            chapterDragState.subId = subId;
            chapterDragState.nodeId = nodeId;
        };
        const onChapterDragOver = ({ subId, nodeId, event }) => {
            if (!chapterDragState.nodeId || chapterDragState.subId !== subId || chapterDragState.nodeId === nodeId) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const relY = event.clientY - rect.top;
            const ratio = rect.height ? relY / rect.height : 0.5;
            chapterDragState.overId = nodeId;
            chapterDragState.mode = ratio < 0.28 ? 'before' : (ratio > 0.72 ? 'after' : 'inside');
        };
        const onChapterDropNode = ({ subId, targetId }) => {
            if (chapterDragState.nodeId && chapterDragState.subId === subId && chapterDragState.nodeId !== targetId) {
                const sub = state.subjects.find(s => s.id === subId);
                if (sub) PlannerCore.moveChapterNode(sub.chapters, chapterDragState.nodeId, targetId, chapterDragState.mode);
            }
            chapterDragState.subId = ""; chapterDragState.nodeId = ""; chapterDragState.overId = "";
        };

        const getChapterLoggedCount = (subId, chId) => PlannerCore.getChapterStats(state.sessions, state.planner, subId, chId).loggedCount;
        const getChapterLoggedMinutes = (subId, chId) => PlannerCore.getChapterStats(state.sessions, state.planner, subId, chId).loggedMinutes;

        const allChaptersTableRows = Vue.computed(() => {
            const rows = [];
            for (const sub of state.subjects) {
                const flat = PlannerCore.flattenChapters(sub.chapters || []);
                for (const item of flat) {
                    if (onlyBookmarkedChapters.value && !item.bookmarked) continue;
                    rows.push({
                        subject: sub,
                        ...item,
                        loggedCount: getChapterLoggedCount(sub.id, item.id),
                        loggedMinutes: getChapterLoggedMinutes(sub.id, item.id)
                    });
                }
            }
            return rows;
        });

        // ========== جعبه لایتنر ==========
        const cardModOpen = Vue.ref(false);
        const editingCardId = Vue.ref(null);
        const showCardAns = Vue.ref(false);
        const showAllCardsList = Vue.ref(false);
        const cardError = Vue.ref("");
        const newCard = Vue.reactive({ front: "", back: "", imgF: "", imgB: "" });
        const leitnerCount = (stage) => state.leitner.filter(c => c.stage === stage).length;
        const dueCards = Vue.computed(() => state.leitner.filter(c => c.stage <= 5 && (!c.nextReview || c.nextReview <= todayStr.value)));
        const activeCard = Vue.computed(() => dueCards.value[0] || null);

        const openCardModal = (cardObj = null) => {
            cardError.value = "";
            if (cardObj) {
                editingCardId.value = cardObj.id;
                Object.assign(newCard, { front: cardObj.front, back: cardObj.back, imgF: cardObj.imgF || "", imgB: cardObj.imgB || "" });
            } else {
                editingCardId.value = null;
                Object.assign(newCard, { front: "", back: "", imgF: "", imgB: "" });
            }
            cardModOpen.value = true;
        };
        const onCardImageUpload = (e, field) => {
            const file = e.target.files[0]; if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => { newCard[field] = ev.target.result; };
            reader.readAsDataURL(file);
            e.target.value = "";
        };
        const saveNewCard = () => {
            if (!newCard.front.trim() || !newCard.back.trim()) { cardError.value = "لطفاً متن روی کارت و پشت کارت را تکمیل کنید."; return; }
            if (editingCardId.value) {
                const c = state.leitner.find(x => x.id === editingCardId.value);
                if (c) { c.front = newCard.front.trim(); c.back = newCard.back.trim(); c.imgF = newCard.imgF || ""; c.imgB = newCard.imgB || ""; }
            } else {
                state.leitner.push({ id: generateId(), front: newCard.front.trim(), back: newCard.back.trim(), imgF: newCard.imgF || "", imgB: newCard.imgB || "", stage: 1, nextReview: todayStr.value });
            }
            cardModOpen.value = false;
        };
        const deleteCard = async (id) => {
            const ok = await openDialog({ mode: "confirm", title: "حذف فلش‌کارت", message: "آیا از حذف این کارت مطمئن هستید؟", danger: true });
            if (ok) state.leitner = state.leitner.filter(c => c.id !== id);
        };
        const answerCard = (known) => { if (!activeCard.value) return; showCardAns.value = false; PlannerCore.scheduleLeitnerCard(activeCard.value, known, todayStr.value); };

        // ========== آزمون‌ها و درصدها ==========
        const examModOpen = Vue.ref(false);
        const examError = Vue.ref("");
        const examForm = Vue.reactive({ id: null, subjectId: "", title: "", date: todayStr.value, totalQuestions: 50, percent: 60 });
        const examCalc = Vue.reactive({ correct: 0, wrong: 0 });
        const examStats = Vue.computed(() => PlannerCore.aggregateExamAnalytics(state.exams, state.subjects, examFilterSubs.value));
        const filteredExams = Vue.computed(() => {
            const fSet = new Set(examFilterSubs.value);
            return state.exams
                .filter(e => !fSet.size || fSet.has(e.subjectId))
                .slice()
                .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
        });
        const openExamModal = (exObj = null) => {
            examError.value = ""; examCalc.correct = 0; examCalc.wrong = 0;
            if (exObj) Object.assign(examForm, JSON.parse(JSON.stringify(exObj)));
            else Object.assign(examForm, { id: null, subjectId: state.subjects[0]?.id || "", title: "", date: todayStr.value, totalQuestions: 50, percent: 60 });
            examModOpen.value = true;
        };
        const applyExamCalc = () => { examForm.percent = PlannerCore.computeExamPercent(examCalc.correct, examCalc.wrong, examForm.totalQuestions); };
        const saveExamModal = () => {
            if (!examForm.subjectId) { examError.value = "لطفاً درس را انتخاب کنید."; return; }
            if (!examForm.totalQuestions || Number(examForm.totalQuestions) <= 0) { examError.value = "تعداد کل سوالات را معتبر وارد کنید."; return; }
            if (examForm.percent === "" || isNaN(Number(examForm.percent))) { examError.value = "درصد آزمون را معتبر وارد کنید."; return; }
            const payload = {
                id: examForm.id || generateId(), subjectId: examForm.subjectId,
                title: (examForm.title || "").trim(), date: examForm.date || todayStr.value,
                totalQuestions: Number(examForm.totalQuestions), percent: Number(Number(examForm.percent).toFixed(1))
            };
            if (examForm.id) {
                const idx = state.exams.findIndex(x => x.id === examForm.id);
                if (idx !== -1) state.exams[idx] = payload;
            } else state.exams.unshift(payload);
            examModOpen.value = false;
            if (currentTab.value === 'exams') Vue.nextTick(() => requestAnimationFrame(build_exam_charts));
        };
        const deleteExam = async (id) => {
            const ok = await openDialog({ mode: "confirm", title: "حذف آزمون", message: "آیا از حذف نتیجه این آزمون مطمئن هستید؟", danger: true });
            if (ok) {
                state.exams = state.exams.filter(e => e.id !== id);
                if (currentTab.value === 'exams') Vue.nextTick(() => requestAnimationFrame(build_exam_charts));
            }
        };

        let examChartInstances = {};
        const build_exam_charts = () => {
            if (typeof Chart === 'undefined') return;
            Object.values(examChartInstances).forEach(c => c && c.destroy());
            examChartInstances = {};
            if (!filteredExams.value.length) return;

            const textColor = isDark.value ? '#cbd5e1' : '#475569';
            const gridColor = isDark.value ? '#334155' : '#e2e8f0';
            Chart.defaults.color = textColor;
            Chart.defaults.borderColor = gridColor;
            Chart.defaults.font.family = "'Nazanin', 'B Nazanin', 'BNazanin', Tahoma, sans-serif";
            Chart.defaults.font.size = 14;

            const stats = examStats.value;
            const trendCtx = document.getElementById("c-exam-trend");
            if (trendCtx && stats.trendList.length) {
                examChartInstances.trend = new Chart(trendCtx, {
                    type: 'line',
                    data: {
                        labels: stats.trendList.map(e => `${getPersianDate(e.date)} (${getSubjectName(e.subjectId)})`),
                        datasets: [{
                            label: 'درصد آزمون (%)',
                            data: stats.trendList.map(e => e.percent),
                            borderColor: '#6366f1', backgroundColor: '#6366f128',
                            fill: true, tension: 0.3, pointRadius: 6, pointHoverRadius: 8
                        }]
                    },
                    options: {
                        responsive: true, maintainAspectRatio: false,
                        scales: { y: { min: 0, max: 100, title: { display: true, text: 'درصد' } } }
                    }
                });
            }
            const subCtx = document.getElementById("c-exam-subjects");
            if (subCtx && stats.subjectAverages.length) {
                examChartInstances.subjects = new Chart(subCtx, {
                    type: 'bar',
                    data: {
                        labels: stats.subjectAverages.map(s => s.name),
                        datasets: [{
                            label: 'میانگین درصد (%)',
                            data: stats.subjectAverages.map(s => s.avg),
                            backgroundColor: stats.subjectAverages.map(s => s.avg >= 70 ? '#10b981' : (s.avg >= 45 ? '#f59e0b' : '#f43f5e')),
                            borderRadius: 8, maxBarThickness: 48
                        }]
                    },
                    options: {
                        responsive: true, maintainAspectRatio: false,
                        scales: { y: { min: 0, max: 100, title: { display: true, text: 'میانگین درصد' } } }
                    }
                });
            }
        };

        // ========== آنالیز، نمودارهای مجزا و مودال جزئیات با کلیک روی نمودار ==========
        const limitH = Vue.ref(true);
        const drilldown = Vue.reactive({ open: false, title: "", sessions: [] });

        const repHistory = Vue.computed(() => {
            let list = [...state.sessions];
            const bound = PlannerCore.getRangeStartDate(fType.value, todayStr.value);
            if (bound) list = list.filter(s => s.date >= bound);
            if (filterSubs.value.length) {
                const fSet = new Set(filterSubs.value);
                list = list.filter(s => fSet.has(s.subjectId));
            }
            return list.sort((a, b) => b.date.localeCompare(a.date) || (b.startTime || "").localeCompare(a.startTime || ""));
        });

        const openChartDrilldown = (title, sessions) => {
            drilldown.title = title;
            drilldown.sessions = sessions;
            drilldown.open = true;
        };

        let chartInstances = {};
        const build_charts = () => {
            if (typeof Chart === 'undefined') return;
            Object.values(chartInstances).forEach(c => c && c.destroy());
            chartInstances = {};
            if (!repHistory.value.length) return;

            const textColor = isDark.value ? '#cbd5e1' : '#475569';
            const gridColor = isDark.value ? '#334155' : '#e2e8f0';
            Chart.defaults.color = textColor;
            Chart.defaults.borderColor = gridColor;
            Chart.defaults.font.family = "'Nazanin', 'B Nazanin', 'BNazanin', Tahoma, sans-serif";
            Chart.defaults.font.size = 14;

            const agg = PlannerCore.aggregateAnalytics(repHistory.value, state.subjects);
            const comboLabels = agg.sortedDates.map(d => getPersianDate(d));
            const studyOnlySessions = repHistory.value.filter(s => !s.isBreak);

            if (separateTrendCharts.value) {
                if (showHoursSeries.value) {
                    const hrsCtx = document.getElementById("c-hours");
                    if (hrsCtx && agg.sortedDates.length) {
                        chartInstances.hours = new Chart(hrsCtx, {
                            type: 'line',
                            data: {
                                labels: comboLabels,
                                datasets: [{
                                    label: 'ساعت مطالعه',
                                    data: agg.sortedDates.map(d => Number(agg.dailyData[d].hrs.toFixed(2))),
                                    borderColor: '#6366f1', backgroundColor: '#6366f125',
                                    fill: true, tension: 0.3, pointRadius: 5, pointHoverRadius: 7
                                }]
                            },
                            options: {
                                responsive: true, maintainAspectRatio: false,
                                scales: { y: { beginAtZero: true, title: { display: true, text: 'ساعت' } } },
                                onClick: (_evt, els) => {
                                    if (!els.length) return;
                                    const dt = agg.sortedDates[els[0].index];
                                    openChartDrilldown(`📅 مطالعات روز ${getPersianDate(dt, true)}`, studyOnlySessions.filter(s => s.date === dt));
                                }
                            }
                        });
                    }
                }
                if (showTestsSeries.value) {
                    const tstCtx = document.getElementById("c-tests");
                    if (tstCtx && agg.sortedDates.length) {
                        chartInstances.tests = new Chart(tstCtx, {
                            type: 'bar',
                            data: {
                                labels: comboLabels,
                                datasets: [{
                                    label: 'تعداد تست',
                                    data: agg.sortedDates.map(d => agg.dailyData[d].tests),
                                    backgroundColor: '#10b981cc', borderColor: '#10b981',
                                    borderRadius: 6, maxBarThickness: 44
                                }]
                            },
                            options: {
                                responsive: true, maintainAspectRatio: false,
                                scales: { y: { beginAtZero: true, title: { display: true, text: 'تست' } } },
                                onClick: (_evt, els) => {
                                    if (!els.length) return;
                                    const dt = agg.sortedDates[els[0].index];
                                    openChartDrilldown(`🎯 تست‌های روز ${getPersianDate(dt, true)}`, studyOnlySessions.filter(s => s.date === dt));
                                }
                            }
                        });
                    }
                }
            } else if (showHoursSeries.value || showTestsSeries.value) {
                const comboCtx = document.getElementById("c-combo");
                if (comboCtx && agg.sortedDates.length) {
                    const datasets = [];
                    if (showHoursSeries.value) {
                        datasets.push({
                            label: 'ساعت مطالعه',
                            data: agg.sortedDates.map(d => Number(agg.dailyData[d].hrs.toFixed(1))),
                            borderColor: '#6366f1', backgroundColor: '#6366f199',
                            type: 'bar', maxBarThickness: 32, borderRadius: 6, yAxisID: 'y'
                        });
                    }
                    if (showTestsSeries.value) {
                        datasets.push({
                            label: 'تعداد تست',
                            data: agg.sortedDates.map(d => agg.dailyData[d].tests),
                            borderColor: '#10b981', backgroundColor: '#10b981cc',
                            type: 'bar', maxBarThickness: 32, borderRadius: 6, yAxisID: 'y1'
                        });
                    }
                    chartInstances.combo = new Chart(comboCtx, {
                        type: 'bar',
                        data: { labels: comboLabels, datasets },
                        options: {
                            responsive: true, maintainAspectRatio: false,
                            scales: {
                                y: { display: showHoursSeries.value, type: 'linear', position: 'right', beginAtZero: true, title: { display: true, text: 'ساعت' } },
                                y1: { display: showTestsSeries.value, type: 'linear', position: 'left', beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: 'تست' } }
                            },
                            onClick: (_evt, els) => {
                                if (!els.length) return;
                                const dt = agg.sortedDates[els[0].index];
                                openChartDrilldown(`📅 گزارش روز ${getPersianDate(dt, true)}`, studyOnlySessions.filter(s => s.date === dt));
                            }
                        }
                    });
                }
            }

            const subjNames = Object.keys(agg.subjectMinutes);
            const fallbackPalette = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6'];
            const pieCtx = document.getElementById("c-pie");
            if (pieCtx && subjNames.length) {
                chartInstances.pie = new Chart(pieCtx, {
                    type: 'doughnut',
                    data: {
                        labels: subjNames,
                        datasets: [{
                            data: subjNames.map(n => Number((agg.subjectMinutes[n] / 60).toFixed(2))),
                            backgroundColor: subjNames.map((n, i) => agg.subjectColors[n] || fallbackPalette[i % fallbackPalette.length])
                        }]
                    },
                    options: {
                        responsive: true, maintainAspectRatio: false,
                        onClick: (_evt, els) => {
                            if (!els.length) return;
                            const name = subjNames[els[0].index];
                            openChartDrilldown(`📚 جزئیات مطالعه درس «${name}»`, studyOnlySessions.filter(s => getSubjectName(s.subjectId) === name));
                        }
                    }
                });
            }

            const barCtx = document.getElementById("c-bar");
            if (barCtx) {
                chartInstances.bar = new Chart(barCtx, {
                    type: 'bar',
                    data: {
                        labels: Array.from({ length: 24 }, (_, i) => `${i}:00`),
                        datasets: [{
                            label: 'ساعت مطالعه',
                            data: agg.hourlyHours.map(v => Number(v.toFixed(2))),
                            backgroundColor: '#6366f1',
                            borderRadius: 4
                        }]
                    },
                    options: {
                        responsive: true, maintainAspectRatio: false,
                        onClick: (_evt, els) => {
                            if (!els.length) return;
                            const hour = els[0].index;
                            const matched = agg.hourlySessions[hour] || [];
                            openChartDrilldown(`🕒 مطالعات ساعت ${hour}:00 تا ${hour}:59`, matched);
                        }
                    }
                });
            }
        };

        Vue.watch([showHoursSeries, showTestsSeries, separateTrendCharts], () => {
            if (currentTab.value === 'analytics') Vue.nextTick(() => requestAnimationFrame(build_charts));
        });

        // ========== پشتیبان‌گیری JSON و همگام‌سازی گیتهاب (Private Gist) ==========
        const ghSync = Vue.reactive({ ...savedGh, busy: false, guideOpen: false, statusMsg: "" });
        Vue.watch(() => ({ token: ghSync.token, gistId: ghSync.gistId, autoSync: ghSync.autoSync, lastSyncedAt: ghSync.lastSyncedAt }), (val) => {
            try { localStorage.setItem(GH_SYNC_KEY, JSON.stringify(val)); } catch (_) {}
        }, { deep: true });

        const testGithubConnection = async () => {
            if (!ghSync.token.trim()) { ghSync.statusMsg = "لطفاً ابتدا توکن گیتهاب (PAT) را وارد کنید."; return; }
            ghSync.busy = true; ghSync.statusMsg = "در حال بررسی اتصال به گیتهاب...";
            try {
                const res = await fetch("https://api.github.com/user", {
                    headers: { Authorization: `Bearer ${ghSync.token.trim()}`, Accept: "application/vnd.github+json" }
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const user = await res.json();
                ghSync.statusMsg = `✅ متصل به حساب گیتهاب: ${user.login}`;
                showToast(`✅ اتصال با گیتهاب (${user.login}) برقرار است!`);
            } catch (err) {
                ghSync.statusMsg = `❌ خطا در اتصال (نیاز به اینترنت یا توکن معتبر با دسترسی gist): ${err.message}`;
            } finally { ghSync.busy = false; }
        };

        const pushToGithub = async () => {
            if (!ghSync.token.trim()) { showToast("ابتدا توکن گیتهاب را وارد کنید."); return; }
            ghSync.busy = true; ghSync.statusMsg = "در حال ارسال اطلاعات به گیتهاب...";
            try {
                const body = {
                    description: "Smart Study Planner Backup (دفتر برنامه‌ریزی هوشمند)",
                    public: false,
                    files: { "study-planner-backup.json": { content: JSON.stringify(state, null, 2) } }
                };
                const url = ghSync.gistId.trim()
                    ? `https://api.github.com/gists/${ghSync.gistId.trim()}`
                    : "https://api.github.com/gists";
                const method = ghSync.gistId.trim() ? "PATCH" : "POST";
                const res = await fetch(url, {
                    method,
                    headers: {
                        Authorization: `Bearer ${ghSync.token.trim()}`,
                        Accept: "application/vnd.github+json",
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(body)
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                if (data.id) ghSync.gistId = data.id;
                ghSync.lastSyncedAt = new Date().toLocaleString('fa-IR');
                ghSync.statusMsg = `✅ با موفقیت در Gist (${ghSync.gistId}) ذخیره شد!`;
                showToast("☁️ همگام‌سازی و ارسال به گیتهاب انجام شد!");
            } catch (err) {
                ghSync.statusMsg = `❌ خطا در ارسال به گیتهاب: ${err.message}`;
                showToast("خطا در ارسال به گیتهاب.");
            } finally { ghSync.busy = false; }
        };

        const pullFromGithub = async () => {
            if (!ghSync.token.trim() || !ghSync.gistId.trim()) {
                showToast("برای دریافت از گیتهاب، توکن و Gist ID لازم است.");
                return;
            }
            ghSync.busy = true; ghSync.statusMsg = "در حال دریافت از گیتهاب...";
            try {
                const res = await fetch(`https://api.github.com/gists/${ghSync.gistId.trim()}`, {
                    headers: { Authorization: `Bearer ${ghSync.token.trim()}`, Accept: "application/vnd.github+json" }
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                const fileObj = data.files && (data.files["study-planner-backup.json"] || Object.values(data.files)[0]);
                if (!fileObj || !fileObj.content) throw new Error("فایل پشتیبان در Gist یافت نشد.");
                const normalized = PlannerCore.normalizePlannerData(JSON.parse(fileObj.content), defaultData);
                if (!normalized) throw new Error("فرمت فایل گیتهاب معتبر نیست.");
                Object.assign(state, normalized);
                pomoDraftFocus.value = state.pomodoro.focusMin;
                pomoDraftBreak.value = state.pomodoro.breakMin;
                persistNow();
                ghSync.lastSyncedAt = new Date().toLocaleString('fa-IR');
                ghSync.statusMsg = "✅ اطلاعات با موفقیت از گیتهاب بازیابی شد!";
                showToast("📥 بازیابی از گیتهاب با موفقیت انجام شد!");
            } catch (err) {
                ghSync.statusMsg = `❌ خطا در دریافت از گیتهاب: ${err.message}`;
                showToast("خطا در دریافت از گیتهاب.");
            } finally { ghSync.busy = false; }
        };

        const copyBackupJson = async () => {
            try {
                await navigator.clipboard.writeText(JSON.stringify(state, null, 2));
                showToast("📋 کل دیتای پشتیبان در کلیپ‌بورد کپی شد!");
            } catch (_) {
                showToast("امکان کپی مستقیم نبود؛ از دکمه دانلود استفاده کنید.");
            }
        };

        const downloadJson = () => {
            const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const dlAnchor = document.createElement('a');
            dlAnchor.href = url;
            dlAnchor.download = `study-planner-v2.5-${todayStr.value}.json`;
            document.body.appendChild(dlAnchor);
            dlAnchor.click();
            dlAnchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            showToast("فایل پشتیبان دانلود شد.");
        };

        const uploadJson = (e) => {
            const file = e.target.files[0]; if (!file) return;
            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const normalized = PlannerCore.normalizePlannerData(JSON.parse(event.target.result), defaultData);
                    if (!normalized) { showToast("فایل انتخاب شده معتبر نمی‌باشد."); return; }
                    Object.assign(state, normalized);
                    pomoDraftFocus.value = state.pomodoro.focusMin;
                    pomoDraftBreak.value = state.pomodoro.breakMin;
                    persistNow();
                    showToast("اطلاعات با موفقیت بازیابی شد!");
                } catch (_) {
                    showToast("فایل انتخاب شده معتبر نمی‌باشد.");
                } finally { e.target.value = ""; }
            };
            reader.readAsText(file);
        };

        const hardReset = async () => {
            const ok = await openDialog({ mode: "confirm", title: "بازنشانی کامل", message: "هشدار: تمام اطلاعات شما پاک خواهد شد. آیا مطمئن هستید؟", danger: true });
            if (ok) {
                if (saveTimer) clearTimeout(saveTimer);
                localStorage.removeItem(STORAGE_KEY);
                localStorage.removeItem(UI_PREFS_KEY);
                localStorage.removeItem("PLANNER_DATA_APP_STUDY_MASTER_AIO_02x");
                location.reload();
            }
        };

        const onKeyDown = (e) => {
            if (e.key !== 'Escape') return;
            if (isDragging.value) { isDragging.value = false; dragDate.value = null; dragMovedAway.value = false; }
            else if (alarmRinging.active) stopAlarmRing(false);
            else if (uiDialog.open) resolveDialog(false);
            else if (drilldown.open) drilldown.open = false;
            else if (jumpModOpen.value) jumpModOpen.value = false;
            else if (postponeModOpen.value) postponeModOpen.value = false;
            else if (journalModOpen.value) journalModOpen.value = false;
            else if (targetsModOpen.value) targetsModOpen.value = false;
            else if (todoEditModOpen.value) todoEditModOpen.value = false;
            else if (chpModOpen.value) chpModOpen.value = false;
            else if (subjModOpen.value) subjModOpen.value = false;
            else if (examModOpen.value) examModOpen.value = false;
            else if (cardModOpen.value) cardModOpen.value = false;
            else if (logModOpen.value) logModOpen.value = false;
            else if (taskModOpen.value) taskModOpen.value = false;
            analyticsSubDropOpen.value = false;
            examSubDropOpen.value = false;
            journalSubDropOpen.value = false;
        };

        const onVisibilityChange = () => {
            if (!document.hidden) {
                const nowStr = PlannerCore.formatLocalDate(new Date());
                if (nowStr !== todayStr.value) todayStr.value = nowStr;
                if (tIsRun.value) syncTimer();
                if (pomoIsRun.value) syncPomo();
            }
        };

        Vue.onMounted(() => {
            const loader = document.getElementById("loader");
            if (loader) { loader.style.opacity = '0'; setTimeout(() => { loader.style.display = 'none'; }, 200); }
            document.documentElement.classList.toggle('dark', isDark.value);
            if (currentTab.value === 'analytics') Vue.nextTick(() => requestAnimationFrame(build_charts));
            else if (currentTab.value === 'exams') Vue.nextTick(() => requestAnimationFrame(build_exam_charts));
            window.addEventListener("mouseup", onGlobalMouseUp);
            window.addEventListener("keydown", onKeyDown);
            window.addEventListener("beforeunload", persistNow);
            document.addEventListener("visibilitychange", onVisibilityChange);
        });

        Vue.onUnmounted(() => {
            if (saveTimer) clearTimeout(saveTimer);
            if (timerInterval) clearInterval(timerInterval);
            if (pomoInterval) clearInterval(pomoInterval);
            if (toastTimer) clearTimeout(toastTimer);
            stopAlarmRing(false);
            Object.values(chartInstances).forEach(c => c && c.destroy());
            Object.values(examChartInstances).forEach(c => c && c.destroy());
            window.removeEventListener("mouseup", onGlobalMouseUp);
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("beforeunload", persistNow);
            document.removeEventListener("visibilitychange", onVisibilityChange);
        });

        return {
            state, tabs, currentTab, todayStr, isDark, toggleTheme, getPersianDate,
            PART_TYPE_OPTIONS, TIME_RANGE_OPTIONS, JALALI_MONTHS: PlannerCore.JALALI_MONTHS,
            plannerView, plannerFocusDate, calendarMode, timelineAxis, weekDays, visiblePlannerDays, monthGridCells,
            plannerPeriodLabel, shiftPlannerPeriod, goPlannerToday, selectMonthDay,
            jumpModOpen, jumpContext, jumpForm, openJumpDateModal, syncJumpFromGregorian, syncJumpFromJalali, applyJumpDate,
            gridContainerRef, getDailyTarget, editDailyTarget, getDayPlannedHrs, getDayLoggedHrs,
            getSubjEmoji, getSubjectName, getSubjectChapters, getFlatSubjectChapters, getChapterName, getChaptersSummary, getTaskTheme,
            openTaskModal, saveTkModal, delTPlanner, deleteTask, toggleTaskDone, toggleMultiValue,
            postponeModOpen, postponeForm, postponeTaskObj, postponeSplitPreview, openPostponeModal, applyPostpone,
            getDayCardItems, getGridItems, getGridItemStyle, isDragging, dragDate, startDrag, onDragEnter,
            dragBoxStyle, previewTimeRange, onTaskDragStart, onTaskDragEnd, onTaskDrop, setDragOverTarget,
            taskModOpen, tkEditingId, tkData, tkError,
            dashStats, streaks, weeklyExamCount, todoInput, todoPrio, sortedTodos, addTodo, delTodo,
            todoEditModOpen, todoEditForm, openTodoEditModal, saveTodoEdit, targetsModOpen, openTargetsModal,
            dashJournalSubj, dashJournalTags, saveDashboardJournal,
            journalPeriod, journalRange, journalFocusDate, journalSearch, journalCategory, journalFilterSubs,
            journalPeriodLabel, shiftJournalPeriod, filteredJournals,
            journalModOpen, journalForm, openJournalModal, saveJournalModal, deleteJournalEntry,
            timerMode, timeSeconds, fmtTime, tIsRun, tRun, tStop, tReset,
            pomoPhase, pomoDraftFocus, pomoDraftBreak, fmtPomoTime, pomoIsRun, pomoRounds, pomoSubjectId, pomoChapterIds,
            alarmRinging, stopAlarmRing, testAlarmSound,
            switchPomoPhase, pomoStart, pomoPause, pomoReset, applyPomoPreset, isPomoPreset, saveCustomPomo, pomoFinishAndLog,
            formatDurationLabel: PlannerCore.formatDurationLabel,
            logModOpen, lhData, lhError, setLogBreakMode, openLogModal, saveLogData, deleteSession,
            subjectsViewMode, onlyBookmarkedChapters, allChaptersTableRows, chapterDragState,
            quickSubj, subjModOpen, subjEditForm, openSubjectEditModal, saveSubjectEdit, deleteSubject,
            chpModOpen, chpForm, openChapterModal, saveChapterModal, deleteChapter,
            toggleChapterBookmark, indentChapterNode, outdentChapterNode,
            onChapterDragStart, onChapterDragOver, onChapterDropNode, getChapterLoggedCount,
            cardModOpen, editingCardId, showCardAns, showAllCardsList, newCard, cardError, leitnerCount, dueCards, activeCard,
            openCardModal, onCardImageUpload, saveNewCard, deleteCard, answerCard,
            examFilterSubs, examSubDropOpen, examModOpen, examError, examForm, examCalc, examStats, filteredExams,
            openExamModal, applyExamCalc, saveExamModal, deleteExam, build_exam_charts,
            fType, filterSubs, analyticsSubDropOpen, journalSubDropOpen, showHoursSeries, showTestsSeries, separateTrendCharts,
            limitH, repHistory, build_charts, drilldown, toggleFilterSub, getMultiSubLabel,
            ghSync, testGithubConnection, pushToGithub, pullFromGithub, copyBackupJson,
            downloadJson, uploadJson, hardReset, uiDialog, uiPromptInputRef, resolveDialog, toastMsg
        };
    }
});

app.mount("#app");
