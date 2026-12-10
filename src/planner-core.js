(function (root) {
    const persianDateCache = new Map();
    const persianWeekdayCache = new Map();
    const JALALI_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];

    function getInitialDarkMode(savedTheme) {
        return savedTheme !== 'light';
    }

    function parseLocalDate(dateStr) {
        if (!dateStr || typeof dateStr !== 'string') return new Date();
        const parts = dateStr.split('-').map(Number);
        if (parts.length !== 3 || parts.some(isNaN)) return new Date(dateStr);
        return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
    }

    function formatLocalDate(date) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function addDays(dateStr, days) {
        const d = parseLocalDate(dateStr);
        d.setDate(d.getDate() + Number(days || 0));
        return formatLocalDate(d);
    }

    function gregorianToJalali(gy, gm, gd) {
        const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
        const gy2 = (gm > 2) ? (gy + 1) : gy;
        let days = 355666 + (365 * gy) + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + g_d_m[gm - 1];
        let jy = -1595 + (33 * Math.floor(days / 12053));
        days %= 12053;
        jy += 4 * Math.floor(days / 1461);
        days %= 1461;
        if (days > 365) {
            jy += Math.floor((days - 1) / 365);
            days = (days - 1) % 365;
        }
        const jm = (days < 186) ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
        const jd = 1 + ((days < 186) ? (days % 31) : ((days - 186) % 30));
        return { jy, jm, jd };
    }

    function jalaliToGregorian(jy, jm, jd) {
        jy += 1595;
        let days = -355668 + (365 * jy) + (Math.floor(jy / 33) * 8) + Math.floor(((jy % 33) + 3) / 4) + jd + ((jm < 7) ? (jm - 1) * 31 : ((jm - 7) * 30) + 186);
        let gy = 400 * Math.floor(days / 146097);
        days %= 146097;
        if (days > 36524) {
            gy += 100 * Math.floor(--days / 36524);
            days %= 36524;
            if (days >= 365) days++;
        }
        gy += 4 * Math.floor(days / 1461);
        days %= 1461;
        if (days > 365) {
            gy += Math.floor((days - 1) / 365);
            days = (days - 1) % 365;
        }
        let gd = days + 1;
        const sal_a = [0, 31, ((gy % 4 === 0 && gy % 100 !== 0) || (gy % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        let gm = 0;
        for (gm = 1; gm <= 12 && gd > sal_a[gm]; gm++) gd -= sal_a[gm];
        return { gy, gm, gd };
    }

    function isJalaliLeap(jy) {
        const mod = ((jy - (jy > 0 ? 474 : 473)) % 2820 + 2820) % 2820 + 474;
        return (((mod + 38) * 682) % 2816) < 682;
    }

    function getJalaliMonthLength(jy, jm) {
        if (jm <= 6) return 31;
        if (jm <= 11) return 30;
        return isJalaliLeap(jy) ? 30 : 29;
    }

    function jalaliToDateStr(jy, jm, jd) {
        const safeMonth = Math.max(1, Math.min(12, Number(jm) || 1));
        const maxDay = getJalaliMonthLength(jy, safeMonth);
        const safeDay = Math.max(1, Math.min(maxDay, Number(jd) || 1));
        const g = jalaliToGregorian(Number(jy), safeMonth, safeDay);
        return formatLocalDate(new Date(g.gy, g.gm - 1, g.gd, 12, 0, 0));
    }

    function getPersianDate(dateStr, includeYear = false) {
        if (!dateStr) return '';
        const key = dateStr + (includeYear ? ':y' : '');
        if (persianDateCache.has(key)) return persianDateCache.get(key);
        try {
            const opts = includeYear
                ? { day: 'numeric', month: 'long', year: 'numeric' }
                : { day: 'numeric', month: 'long' };
            const formatted = new Intl.DateTimeFormat('fa-IR', opts).format(parseLocalDate(dateStr));
            if (persianDateCache.size > 600) persianDateCache.clear();
            persianDateCache.set(key, formatted);
            return formatted;
        } catch (_) {
            return dateStr;
        }
    }

    function getPersianWeekday(dateStr) {
        if (persianWeekdayCache.has(dateStr)) return persianWeekdayCache.get(dateStr);
        try {
            const formatted = new Intl.DateTimeFormat('fa-IR', { weekday: 'long' }).format(parseLocalDate(dateStr));
            if (persianWeekdayCache.size > 500) persianWeekdayCache.clear();
            persianWeekdayCache.set(dateStr, formatted);
            return formatted;
        } catch (_) {
            return '';
        }
    }

    function getJalaliInfo(dateStr) {
        const d = parseLocalDate(dateStr);
        const j = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
        return { ...j, monthName: JALALI_MONTHS[j.jm - 1] };
    }

    function getPersianMonthGrid(refDateStr) {
        const { jy, jm } = getJalaliInfo(refDateStr);
        const firstG = jalaliToGregorian(jy, jm, 1);
        const firstDate = new Date(firstG.gy, firstG.gm - 1, firstG.gd, 12, 0, 0);
        const startOffset = (firstDate.getDay() + 1) % 7;
        const monthLen = getJalaliMonthLength(jy, jm);
        const totalCells = Math.ceil((startOffset + monthLen) / 7) * 7;

        const gridStart = new Date(firstDate);
        gridStart.setDate(firstDate.getDate() - startOffset);

        const cells = [];
        for (let i = 0; i < totalCells; i++) {
            const d = new Date(gridStart);
            d.setDate(gridStart.getDate() + i);
            const dateStr = formatLocalDate(d);
            const j = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
            cells.push({
                dateStr,
                shortDate: getPersianDate(dateStr),
                jalaliDay: new Intl.NumberFormat('fa-IR').format(j.jd),
                inMonth: j.jy === jy && j.jm === jm
            });
        }
        return { jy, jm, monthName: JALALI_MONTHS[jm - 1], cells };
    }

    function shiftJalaliMonth(refDateStr, deltaMonths) {
        const { jy, jm, jd } = getJalaliInfo(refDateStr);
        let totalMonths = jy * 12 + (jm - 1) + deltaMonths;
        const newJy = Math.floor(totalMonths / 12);
        const newJm = ((totalMonths % 12) + 12) % 12 + 1;
        const newJd = Math.min(jd, getJalaliMonthLength(newJy, newJm));
        const g = jalaliToGregorian(newJy, newJm, newJd);
        return formatLocalDate(new Date(g.gy, g.gm - 1, g.gd, 12, 0, 0));
    }

    function timeToMinutes(timeStr) {
        if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return 0;
        const [h, m] = timeStr.split(':').map(Number);
        if (isNaN(h) || isNaN(m)) return 0;
        return Math.max(0, Math.min(1440, h * 60 + m));
    }

    function minutesToTime(mins) {
        const clamped = Math.max(0, Math.min(1439, Math.round(mins)));
        const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
        const mm = String(clamped % 60).padStart(2, '0');
        return `${hh}:${mm}`;
    }

    function formatDurationLabel(mins) {
        const m = Math.max(0, Math.round(Number(mins) || 0));
        if (m < 60) return `${m} دقیقه`;
        const h = Math.floor(m / 60);
        const rem = m % 60;
        return rem ? `${h} ساعت و ${rem} دقیقه` : `${h} ساعت`;
    }

    function getWeekDays(refDateStr) {
        const curr = parseLocalDate(refDateStr);
        const dayOfWeek = curr.getDay();
        const diffToSaturday = dayOfWeek === 6 ? 0 : dayOfWeek + 1;
        const saturday = new Date(curr);
        saturday.setDate(curr.getDate() - diffToSaturday);

        const list = [];
        for (let i = 0; i < 7; i++) {
            const d = new Date(saturday);
            d.setDate(saturday.getDate() + i);
            const dateStr = formatLocalDate(d);
            list.push({
                dateStr,
                shortDate: getPersianDate(dateStr),
                dayName: getPersianWeekday(dateStr)
            });
        }
        return list;
    }

    function computeTaskLayout(tasks) {
        if (!Array.isArray(tasks) || !tasks.length) return [];
        const items = tasks
            .map(t => {
                const start = timeToMinutes(t.startTime || '00:00');
                const dur = Math.max(Number(t.duration) || 45, 20);
                return { task: t, start, end: start + dur, col: 0, totalCols: 1 };
            })
            .sort((a, b) => a.start - b.start || b.end - a.end);

        let cluster = [];
        let clusterMaxEnd = -1;

        const flushCluster = () => {
            if (!cluster.length) return;
            const colEnds = [];
            for (const item of cluster) {
                let placed = false;
                for (let c = 0; c < colEnds.length; c++) {
                    if (colEnds[c] <= item.start) {
                        item.col = c;
                        colEnds[c] = item.end;
                        placed = true;
                        break;
                    }
                }
                if (!placed) {
                    item.col = colEnds.length;
                    colEnds.push(item.end);
                }
            }
            const total = colEnds.length;
            for (const item of cluster) item.totalCols = total;
            cluster = [];
        };

        for (const item of items) {
            if (cluster.length && item.start >= clusterMaxEnd) flushCluster();
            cluster.push(item);
            if (item.end > clusterMaxEnd) clusterMaxEnd = item.end;
        }
        flushCluster();
        return items;
    }

    // درخت چندسطحی مباحث (سبک بوکمارک PDF-XChange)
    function normalizeChapterNode(node) {
        if (!node || typeof node !== 'object') return null;
        return {
            id: node.id || ('ch-' + Math.random().toString(36).slice(2, 9)),
            name: String(node.name || 'مبحث بدون نام'),
            estMinutes: Math.max(5, Number(node.estMinutes) || 60),
            bookmarked: Boolean(node.bookmarked),
            expanded: node.expanded !== false,
            children: Array.isArray(node.children)
                ? node.children.map(normalizeChapterNode).filter(Boolean)
                : []
        };
    }

    function flattenChapters(chapters, depth = 0, parentPath = '') {
        const list = [];
        if (!Array.isArray(chapters)) return list;
        for (let i = 0; i < chapters.length; i++) {
            const c = chapters[i];
            if (!c) continue;
            const path = parentPath ? `${parentPath} › ${c.name}` : c.name;
            const children = Array.isArray(c.children) ? c.children : [];
            list.push({
                id: c.id,
                name: c.name,
                estMinutes: Number(c.estMinutes) || 60,
                bookmarked: Boolean(c.bookmarked),
                expanded: c.expanded !== false,
                depth,
                path,
                hasChildren: children.length > 0,
                node: c
            });
            if (children.length) {
                list.push(...flattenChapters(children, depth + 1, path));
            }
        }
        return list;
    }

    function findChapterInfo(chapters, id, parentArr = null) {
        const arr = parentArr || chapters;
        if (!Array.isArray(arr)) return null;
        for (let i = 0; i < arr.length; i++) {
            const item = arr[i];
            if (item.id === id) return { node: item, parentArray: arr, index: i };
            if (Array.isArray(item.children) && item.children.length) {
                const found = findChapterInfo(item.children, id, item.children);
                if (found) return found;
            }
        }
        return null;
    }

    function isDescendant(node, targetId) {
        if (!node || !Array.isArray(node.children)) return false;
        for (const ch of node.children) {
            if (ch.id === targetId || isDescendant(ch, targetId)) return true;
        }
        return false;
    }

    function moveChapterNode(chapters, draggedId, targetId, mode = 'after') {
        if (!Array.isArray(chapters) || !draggedId || !targetId || draggedId === targetId) return false;
        const srcInfo = findChapterInfo(chapters, draggedId);
        if (!srcInfo) return false;
        if (isDescendant(srcInfo.node, targetId)) return false;

        // ابتدا گره را از محل فعلی جدا می‌کنیم
        const [movedNode] = srcInfo.parentArray.splice(srcInfo.index, 1);

        const dstInfo = findChapterInfo(chapters, targetId);
        if (!dstInfo) {
            srcInfo.parentArray.splice(srcInfo.index, 0, movedNode);
            return false;
        }

        if (mode === 'inside') {
            if (!Array.isArray(dstInfo.node.children)) dstInfo.node.children = [];
            dstInfo.node.expanded = true;
            dstInfo.node.children.push(movedNode);
        } else if (mode === 'before') {
            dstInfo.parentArray.splice(dstInfo.index, 0, movedNode);
        } else {
            dstInfo.parentArray.splice(dstInfo.index + 1, 0, movedNode);
        }
        return true;
    }

    function computePostponeSplit(task, doneMinutes, doneTests) {
        const plannedMins = Math.max(15, Number(task && task.duration) || 60);
        const plannedTests = Math.max(0, Number(task && task.targetTests) || 0);
        const completedMins = Math.max(0, Math.min(plannedMins, Math.round(Number(doneMinutes) || 0)));
        const completedTests = Math.max(0, Math.round(Number(doneTests) || 0));
        const remainingMins = Math.max(0, plannedMins - completedMins);
        const remainingTests = Math.max(0, plannedTests - completedTests);
        return {
            plannedMins,
            plannedTests,
            completedMins,
            completedTests,
            remainingMins,
            remainingTests
        };
    }

    function getRangeStartDate(rangeKey, refDateStr) {
        const now = parseLocalDate(refDateStr);
        const map = {
            '1day': 0,
            '7days': 6,
            '14days': 13,
            '30days': 29,
            '60days': 59,
            '90days': 89,
            '180days': 179,
            '365days': 364
        };
        if (rangeKey === 'all' || !(rangeKey in map)) return null;
        const target = new Date(now);
        target.setDate(now.getDate() - map[rangeKey]);
        return formatLocalDate(target);
    }

    function computeDashStats(sessions, todayStr) {
        let studyMins = 0, breakMins = 0, tests = 0, ratingSum = 0, ratingCount = 0;
        for (let i = 0; i < sessions.length; i++) {
            const s = sessions[i];
            if (s.date !== todayStr) continue;
            const dur = Number(s.duration) || 0;
            if (s.isBreak) {
                breakMins += dur;
            } else {
                studyMins += dur;
                tests += Number(s.tests) || 0;
                const r = Number(s.rating) || 0;
                if (r > 0) { ratingSum += r; ratingCount++; }
            }
        }
        return {
            hrs: (studyMins / 60).toFixed(1),
            brs: (breakMins / 60).toFixed(1),
            tests,
            qlty: ratingCount ? (ratingSum / ratingCount).toFixed(1) : '-'
        };
    }

    function computeStreaks(sessions, dailyTargets, defaultDailyHours, todayStr) {
        const studyDays = new Set();
        const dayMinutes = new Map();
        for (let i = 0; i < sessions.length; i++) {
            const s = sessions[i];
            if (s.isBreak || !s.date) continue;
            studyDays.add(s.date);
            dayMinutes.set(s.date, (dayMinutes.get(s.date) || 0) + (Number(s.duration) || 0));
        }
        const getTarget = (ds) => {
            const v = dailyTargets && dailyTargets[ds];
            return v !== undefined && v !== null ? Number(v) : (Number(defaultDailyHours) || 6);
        };

        let studyStreak = 0;
        let cur = parseLocalDate(todayStr);
        for (let guard = 0; guard < 3650; guard++) {
            const curStr = formatLocalDate(cur);
            if (studyDays.has(curStr)) { studyStreak++; cur.setDate(cur.getDate() - 1); }
            else if (studyStreak === 0 && curStr === todayStr) cur.setDate(cur.getDate() - 1);
            else break;
        }

        let targetStreak = 0;
        cur = parseLocalDate(todayStr);
        for (let guard = 0; guard < 3650; guard++) {
            const curStr = formatLocalDate(cur);
            const hrs = (dayMinutes.get(curStr) || 0) / 60;
            const target = getTarget(curStr);
            if (hrs >= target && target > 0) { targetStreak++; cur.setDate(cur.getDate() - 1); }
            else if (targetStreak === 0 && curStr === todayStr) cur.setDate(cur.getDate() - 1);
            else break;
        }
        return { study: studyStreak, target: targetStreak };
    }

    function aggregateAnalytics(sessions, subjects) {
        const subjectMap = new Map();
        (subjects || []).forEach(s => subjectMap.set(s.id, s));
        const dailyData = {};
        const subjectMinutes = {};
        const subjectColors = {};
        const hourlyHours = Array(24).fill(0);
        const hourlySessions = Array.from({ length: 24 }, () => []);

        for (let i = 0; i < sessions.length; i++) {
            const s = sessions[i];
            if (s.isBreak) continue;
            const dur = Number(s.duration) || 0;
            if (!dailyData[s.date]) dailyData[s.date] = { hrs: 0, tests: 0 };
            dailyData[s.date].hrs += dur / 60;
            dailyData[s.date].tests += Number(s.tests) || 0;

            const subj = subjectMap.get(s.subjectId);
            const name = subj ? subj.name : 'نامشخص';
            subjectMinutes[name] = (subjectMinutes[name] || 0) + dur;
            if (!subjectColors[name]) subjectColors[name] = subj && subj.color ? subj.color : null;

            if (s.startTime && s.startTime.includes(':')) {
                const startMin = timeToMinutes(s.startTime);
                let remaining = dur;
                let cursor = startMin;
                const seenHours = new Set();
                while (remaining > 0) {
                    const h = Math.floor(cursor / 60) % 24;
                    const nextHourBoundary = (Math.floor(cursor / 60) + 1) * 60;
                    const chunk = Math.min(remaining, nextHourBoundary - cursor);
                    hourlyHours[h] += chunk / 60;
                    if (!seenHours.has(h)) {
                        hourlySessions[h].push(s);
                        seenHours.add(h);
                    }
                    remaining -= chunk;
                    cursor += chunk;
                }
            }
        }
        return { sortedDates: Object.keys(dailyData).sort(), dailyData, subjectMinutes, subjectColors, hourlyHours, hourlySessions };
    }

    function computeExamPercent(correct, wrong, total) {
        const t = Number(total) || 0;
        if (t <= 0) return 0;
        const c = Math.max(0, Number(correct) || 0);
        const w = Math.max(0, Number(wrong) || 0);
        const pct = ((c * 3 - w) / (t * 3)) * 100;
        return Number(Math.max(-33.3, Math.min(100, pct)).toFixed(1));
    }

    function aggregateExamAnalytics(exams, subjects, filterSubjectIds = []) {
        const subjectMap = new Map();
        (subjects || []).forEach(s => subjectMap.set(s.id, s));

        const filterSet = Array.isArray(filterSubjectIds)
            ? new Set(filterSubjectIds.filter(Boolean))
            : (filterSubjectIds ? new Set([filterSubjectIds]) : new Set());

        const allExams = Array.isArray(exams) ? exams : [];
        const filtered = allExams.filter(e => !filterSet.size || filterSet.has(e.subjectId));
        const trendList = filtered.slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));

        const bySubject = new Map();
        let totalPct = 0;
        for (const ex of filtered) {
            const pct = Number(ex.percent) || 0;
            totalPct += pct;
            const entry = bySubject.get(ex.subjectId) || { sum: 0, count: 0 };
            entry.sum += pct;
            entry.count += 1;
            bySubject.set(ex.subjectId, entry);
        }

        const subjectAverages = [];
        for (const [sid, info] of bySubject.entries()) {
            const subj = subjectMap.get(sid);
            subjectAverages.push({
                subjectId: sid,
                name: subj ? `${subj.emoji} ${subj.name}` : 'نامشخص',
                rawName: subj ? subj.name : 'نامشخص',
                color: subj?.color || '#6366f1',
                avg: Number((info.sum / info.count).toFixed(1)),
                count: info.count
            });
        }
        subjectAverages.sort((a, b) => b.avg - a.avg);

        const avgPercent = filtered.length ? (totalPct / filtered.length).toFixed(1) : '0.0';
        const strongest = subjectAverages.length ? `${subjectAverages[0].name} (${subjectAverages[0].avg}%)` : '-';
        const weakestItem = subjectAverages.length ? subjectAverages[subjectAverages.length - 1] : null;
        const weakest = weakestItem ? `${weakestItem.name} (${weakestItem.avg}%)` : '-';

        return { trendList, subjectAverages, avgPercent, strongest, weakest };
    }

    function getChapterStats(sessions, planner, subjectId, chapterId) {
        let loggedCount = 0;
        let loggedMinutes = 0;
        for (const s of (sessions || [])) {
            if (s.isBreak || s.subjectId !== subjectId) continue;
            const matchesSingle = s.chapterId === chapterId;
            const matchesMulti = Array.isArray(s.chapterIds) && s.chapterIds.includes(chapterId);
            if (matchesSingle || matchesMulti) {
                loggedCount++;
                loggedMinutes += Number(s.duration) || 0;
            }
        }
        return { loggedCount, loggedMinutes };
    }

    function filterJournals(journals, opts = {}) {
        const list = Array.isArray(journals) ? journals : [];
        const {
            periodMode = 'all', // 'daily' | 'weekly' | 'monthly' | 'yearly' | 'range' | 'all'
            focusDate = '',
            rangeKey = 'all',
            refDateStr = '',
            query = '',
            subjectIds = [],
            category = 'all' // 'all' | 'positives' | 'negatives' | 'notes'
        } = opts;

        const q = String(query || '').trim().toLowerCase();
        const subSet = new Set(Array.isArray(subjectIds) ? subjectIds.filter(Boolean) : []);
        const startBound = (periodMode === 'range' && rangeKey !== 'all')
            ? getRangeStartDate(rangeKey, refDateStr || focusDate)
            : null;

        let weekSet = null;
        let focusJalali = null;
        if (focusDate) {
            if (periodMode === 'weekly') {
                weekSet = new Set(getWeekDays(focusDate).map(d => d.dateStr));
            } else if (periodMode === 'monthly' || periodMode === 'yearly') {
                focusJalali = getJalaliInfo(focusDate);
            }
        }

        return list
            .filter(j => {
                if (!j || !j.date) return false;
                if (periodMode === 'daily' && focusDate && j.date !== focusDate) return false;
                if (periodMode === 'weekly' && weekSet && !weekSet.has(j.date)) return false;
                if (periodMode === 'monthly' && focusJalali) {
                    const ji = getJalaliInfo(j.date);
                    if (ji.jy !== focusJalali.jy || ji.jm !== focusJalali.jm) return false;
                }
                if (periodMode === 'yearly' && focusJalali) {
                    const ji = getJalaliInfo(j.date);
                    if (ji.jy !== focusJalali.jy) return false;
                }
                if (startBound && j.date < startBound) return false;
                if (subSet.size && (!j.subjectId || !subSet.has(j.subjectId))) return false;
                if (category === 'positives' && !(j.positives || '').trim()) return false;
                if (category === 'negatives' && !(j.negatives || '').trim()) return false;
                if (category === 'notes' && !(j.notes || '').trim()) return false;
                if (q) {
                    const hay = `${j.positives || ''} ${j.negatives || ''} ${j.notes || ''} ${j.tags || ''}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                }
                return true;
            })
            .slice()
            .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    }

    function scheduleLeitnerCard(card, known, todayStr) {
        const intervals = [1, 2, 4, 7, 15, 30];
        const nextD = parseLocalDate(todayStr);
        if (known) {
            card.stage = Math.min((Number(card.stage) || 1) + 1, 6);
            nextD.setDate(nextD.getDate() + (intervals[card.stage - 1] || 1));
        } else {
            card.stage = 1;
            nextD.setDate(nextD.getDate() + 1);
        }
        card.nextReview = formatLocalDate(nextD);
        return card;
    }

    function normalizePlannerData(parsed, defaultData) {
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
        const rawSubjects = Array.isArray(parsed.subjects) ? parsed.subjects : JSON.parse(JSON.stringify(defaultData.subjects));
        const subjects = rawSubjects.map(s => ({
            ...s,
            chapters: Array.isArray(s.chapters)
                ? s.chapters.map(normalizeChapterNode).filter(Boolean)
                : []
        }));

        const reflection = parsed.reflection && typeof parsed.reflection === 'object'
            ? { positives: String(parsed.reflection.positives || ''), negatives: String(parsed.reflection.negatives || '') }
            : { positives: '', negatives: '' };

        const journals = Array.isArray(parsed.journals) ? parsed.journals.map(j => ({
            id: j.id || ('jr-' + Math.random().toString(36).slice(2, 9)),
            date: String(j.date || ''),
            positives: String(j.positives || ''),
            negatives: String(j.negatives || ''),
            notes: String(j.notes || ''),
            subjectId: String(j.subjectId || ''),
            tags: String(j.tags || ''),
            updatedAt: String(j.updatedAt || '')
        })) : [];

        return {
            subjects,
            sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
            planner: Array.isArray(parsed.planner) ? parsed.planner : [],
            leitner: Array.isArray(parsed.leitner) ? parsed.leitner : [],
            exams: Array.isArray(parsed.exams) ? parsed.exams : [],
            todos: Array.isArray(parsed.todos) ? parsed.todos : [],
            journals,
            priorities: Array.isArray(parsed.priorities) && parsed.priorities.length ? parsed.priorities : [...defaultData.priorities],
            reflection,
            dailyTargets: parsed.dailyTargets && typeof parsed.dailyTargets === 'object' && !Array.isArray(parsed.dailyTargets)
                ? parsed.dailyTargets
                : {},
            targets: parsed.targets && typeof parsed.targets === 'object'
                ? {
                    dailyHours: Number(parsed.targets.dailyHours ?? defaultData.targets.dailyHours ?? 6),
                    dailyTests: Number(parsed.targets.dailyTests ?? defaultData.targets.dailyTests ?? 50),
                    weeklyExams: Number(parsed.targets.weeklyExams ?? defaultData.targets.weeklyExams ?? 2),
                    targetExamPercent: Number(parsed.targets.targetExamPercent ?? defaultData.targets.targetExamPercent ?? 70),
                    streakGoalDays: Math.max(1, Number(parsed.targets.streakGoalDays ?? defaultData.targets.streakGoalDays ?? 7))
                }
                : { ...defaultData.targets },
            pomodoro: parsed.pomodoro && typeof parsed.pomodoro === 'object'
                ? {
                    focusMin: Math.max(1, Number(parsed.pomodoro.focusMin) || 25),
                    breakMin: Math.max(1, Number(parsed.pomodoro.breakMin) || 5),
                    autoSwitch: parsed.pomodoro.autoSwitch !== false,
                    alarmSound: ['win10', 'stopwatch', 'gentle'].includes(parsed.pomodoro.alarmSound) ? parsed.pomodoro.alarmSound : 'win10',
                    alarmVolume: parsed.pomodoro.alarmVolume !== undefined ? Math.max(0.1, Math.min(1, Number(parsed.pomodoro.alarmVolume))) : 0.85
                }
                : { ...defaultData.pomodoro }
        };
    }

    root.PlannerCore = {
        JALALI_MONTHS,
        getInitialDarkMode,
        parseLocalDate,
        formatLocalDate,
        addDays,
        gregorianToJalali,
        jalaliToGregorian,
        getJalaliMonthLength,
        jalaliToDateStr,
        getPersianDate,
        getPersianWeekday,
        getJalaliInfo,
        getPersianMonthGrid,
        shiftJalaliMonth,
        timeToMinutes,
        minutesToTime,
        formatDurationLabel,
        getWeekDays,
        computeTaskLayout,
        normalizeChapterNode,
        flattenChapters,
        findChapterInfo,
        moveChapterNode,
        computePostponeSplit,
        getRangeStartDate,
        computeDashStats,
        computeStreaks,
        aggregateAnalytics,
        computeExamPercent,
        aggregateExamAnalytics,
        getChapterStats,
        filterJournals,
        scheduleLeitnerCard,
        normalizePlannerData
    };
})(typeof window !== 'undefined' ? window : globalThis);
