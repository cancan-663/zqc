import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenCheck, CheckSquare } from 'lucide-react';
import { AuroraBackground } from './components/AuroraBackground';
import { FullscreenFocusOverlay } from './components/FullscreenFocusOverlay';
import { HeaderBar } from './components/HeaderBar';
import { MarkdownExportModal } from './components/MarkdownExportModal';
import { PomodoroPanel } from './components/PomodoroPanel';
import { ReviewWorkspace } from './components/ReviewWorkspace';
import { SettingsModal } from './components/SettingsModal';
import { TodoWorkspace } from './components/TodoWorkspace';
import {
  AppData,
  DailyReview,
  RightTab,
  Task,
  TaskPriority,
  TimerMode,
  TimerSettings,
  TodoViewMode,
} from './types/dashboard';
import { audioEngine } from './utils/audio';
import { addDays, generateId, getTodayKey } from './utils/date';
import {
  createCleanAppData,
  createEmptyReview,
  createSampleAppData,
} from './utils/sampleData';
import { loadAppData, saveAppData } from './utils/storage';

export default function App() {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayKey());
  const [rightTab, setRightTab] = useState<RightTab>('todos');
  const [todoViewMode, setTodoViewMode] = useState<TodoViewMode>('kanban');

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [fullscreenFocus, setFullscreenFocus] = useState(false);
  const [dismissedCarryOver, setDismissedCarryOver] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Pomodoro state
  const [timerMode, setTimerMode] = useState<TimerMode>('focus');
  const [secondsLeft, setSecondsLeft] = useState(() => data.settings.focusMinutes * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [linkedTaskId, setLinkedTaskId] = useState<string | undefined>(() => {
    const firstDoing = data.tasks.find(
      (t) => t.date === getTodayKey() && t.status === 'doing'
    );
    return firstDoing?.id;
  });

  const endTimestampRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  }, []);

  // Persist AppData to localStorage
  useEffect(() => {
    saveAppData(data);
  }, [data]);

  // Sync Web Audio white noise
  useEffect(() => {
    audioEngine.setNoise(data.settings.noiseType, data.settings.noiseVolume);
  }, [data.settings.noiseType, data.settings.noiseVolume]);

  useEffect(() => {
    return () => {
      audioEngine.stopNoise();
    };
  }, []);

  const getModeDurationSeconds = useCallback(
    (mode: TimerMode, settings: TimerSettings = data.settings) => {
      if (mode === 'focus') return settings.focusMinutes * 60;
      if (mode === 'shortBreak') return settings.shortBreakMinutes * 60;
      return settings.longBreakMinutes * 60;
    },
    [data.settings]
  );

  const handleTimerComplete = useCallback(
    (completedMode: TimerMode) => {
      setIsRunning(false);
      endTimestampRef.current = null;

      if (data.settings.soundEnabled) {
        audioEngine.playCompletionChime(completedMode !== 'focus');
      }

      const linkedTask = data.tasks.find((t) => t.id === linkedTaskId);
      const todayKey = getTodayKey();
      const durationMinutes =
        completedMode === 'focus'
          ? data.settings.focusMinutes
          : completedMode === 'shortBreak'
            ? data.settings.shortBreakMinutes
            : data.settings.longBreakMinutes;

      if (completedMode === 'focus') {
        setData((prev) => ({
          ...prev,
          sessions: [
            ...prev.sessions,
            {
              id: generateId('pomo'),
              date: todayKey,
              taskId: linkedTask?.id,
              taskTitle: linkedTask?.title,
              mode: 'focus',
              durationMinutes,
              completedAt: Date.now(),
            },
          ],
          tasks: linkedTask
            ? prev.tasks.map((t) =>
                t.id === linkedTask.id
                  ? { ...t, completedPomos: t.completedPomos + 1 }
                  : t
              )
            : prev.tasks,
        }));

        showToast(
          linkedTask
            ? `🍅 完成专注！已为「${linkedTask.title}」累计 +1 番茄`
            : '🍅 完成一个深度专注番茄钟！'
        );

        if (
          data.settings.desktopNotify &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          new Notification('阿灿看板 · 专注完成', {
            body: linkedTask
              ? `已完成「${linkedTask.title}」的 ${durationMinutes} 分钟专注，休息一下吧！`
              : `已完成 ${durationMinutes} 分钟深度专注，起来喝口水吧！`,
          });
        }

        const nextMode: TimerMode = 'shortBreak';
        const nextSeconds = getModeDurationSeconds(nextMode);
        setTimerMode(nextMode);
        setSecondsLeft(nextSeconds);
        if (data.settings.autoStartBreak) {
          endTimestampRef.current = Date.now() + nextSeconds * 1000;
          setIsRunning(true);
        }
      } else {
        showToast('☕ 休息结束，随时可以开启下一轮专注');
        const nextSeconds = getModeDurationSeconds('focus');
        setTimerMode('focus');
        setSecondsLeft(nextSeconds);
      }
    },
    [data.settings, data.tasks, linkedTaskId, getModeDurationSeconds, showToast]
  );

  // Drift-resistant countdown tick
  useEffect(() => {
    if (!isRunning) {
      endTimestampRef.current = null;
      return;
    }

    if (!endTimestampRef.current) {
      endTimestampRef.current = Date.now() + secondsLeft * 1000;
    }

    const interval = window.setInterval(() => {
      if (!endTimestampRef.current) return;
      const remaining = Math.max(0, Math.ceil((endTimestampRef.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        window.clearInterval(interval);
        handleTimerComplete(timerMode);
      }
    }, 250);

    return () => window.clearInterval(interval);
  }, [isRunning, timerMode, handleTimerComplete]);

  // Update browser tab title when timer is active
  useEffect(() => {
    if (!isRunning) {
      document.title = '阿灿看板 · 极光个人专注工作台';
      return;
    }
    const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
    const secs = String(secondsLeft % 60).padStart(2, '0');
    const prefix = timerMode === 'focus' ? '🍅' : '☕';
    document.title = `${prefix} ${mins}:${secs} · 阿灿看板`;
  }, [isRunning, secondsLeft, timerMode]);

  const handleSwitchMode = (mode: TimerMode) => {
    setIsRunning(false);
    endTimestampRef.current = null;
    setTimerMode(mode);
    setSecondsLeft(getModeDurationSeconds(mode));
  };

  const handleToggleRun = useCallback(() => {
    setIsRunning((prev) => {
      if (!prev) {
        endTimestampRef.current = Date.now() + secondsLeft * 1000;
      } else {
        endTimestampRef.current = null;
      }
      return !prev;
    });
  }, [secondsLeft]);

  const handleResetTimer = useCallback(() => {
    setIsRunning(false);
    endTimestampRef.current = null;
    setSecondsLeft(getModeDurationSeconds(timerMode));
  }, [getModeDurationSeconds, timerMode]);

  // Global keyboard shortcuts when not typing in fields or inside modals
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (exportModalOpen) setExportModalOpen(false);
        if (settingsModalOpen) setSettingsModalOpen(false);
        return;
      }

      if (fullscreenFocus || exportModalOpen || settingsModalOpen) return;

      const active = document.activeElement;
      const tag = active?.tagName;
      const isEditing =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (active instanceof HTMLElement && active.isContentEditable);

      if (isEditing) return;

      if (e.key === 'n' || e.key === 'N' || e.key === '/') {
        e.preventDefault();
        setRightTab('todos');
        window.requestAnimationFrame(() => {
          composerInputRef.current?.focus();
          composerInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      } else if (e.code === 'Space') {
        e.preventDefault();
        handleToggleRun();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setFullscreenFocus(true);
      } else if (e.key === '1') {
        setRightTab('todos');
      } else if (e.key === '2') {
        setRightTab('review');
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [fullscreenFocus, exportModalOpen, settingsModalOpen, handleToggleRun]);

  const handleSkipTimer = () => {
    handleTimerComplete(timerMode);
  };

  const handleUpdateSettings = (patch: Partial<TimerSettings>) => {
    setData((prev) => {
      const nextSettings = { ...prev.settings, ...patch };
      if (!isRunning) {
        if (timerMode === 'focus' && patch.focusMinutes !== undefined) {
          setSecondsLeft(patch.focusMinutes * 60);
        } else if (timerMode === 'shortBreak' && patch.shortBreakMinutes !== undefined) {
          setSecondsLeft(patch.shortBreakMinutes * 60);
        } else if (timerMode === 'longBreak' && patch.longBreakMinutes !== undefined) {
          setSecondsLeft(patch.longBreakMinutes * 60);
        }
      }
      return { ...prev, settings: nextSettings };
    });
  };

  const todayKey = getTodayKey();
  const isToday = selectedDate === todayKey;
  const yesterdayKey = addDays(todayKey, -1);

  const selectedDateTasks = useMemo(
    () => data.tasks.filter((t) => t.date === selectedDate),
    [data.tasks, selectedDate]
  );

  const todayActiveTasks = useMemo(
    () => data.tasks.filter((t) => t.date === todayKey && t.status !== 'done'),
    [data.tasks, todayKey]
  );

  const selectedDateSessions = useMemo(
    () => data.sessions.filter((s) => s.date === selectedDate),
    [data.sessions, selectedDate]
  );

  const yesterdayUnfinished = useMemo(() => {
    if (!isToday || dismissedCarryOver) return [];
    const todayTitles = new Set(
      data.tasks.filter((t) => t.date === todayKey).map((t) => t.title)
    );
    return data.tasks.filter(
      (t) => t.date === yesterdayKey && t.status !== 'done' && !todayTitles.has(t.title)
    );
  }, [data.tasks, isToday, dismissedCarryOver, todayKey, yesterdayKey]);

  const currentReview: DailyReview = useMemo(
    () => data.reviews[selectedDate] || createEmptyReview(selectedDate),
    [data.reviews, selectedDate]
  );

  const handleAddTask = (payload: {
    title: string;
    priority: TaskPriority;
    tag: string;
    isMIT: boolean;
    estimatedPomos: number;
  }) => {
    const newTask: Task = {
      id: generateId('task'),
      date: selectedDate,
      title: payload.title,
      status: 'todo',
      priority: payload.priority,
      tag: payload.tag,
      isMIT: payload.isMIT,
      estimatedPomos: payload.estimatedPomos,
      completedPomos: 0,
      notes: '',
      subtasks: [],
      createdAt: Date.now(),
    };
    setData((prev) => ({
      ...prev,
      tasks: [newTask, ...prev.tasks],
    }));
  };

  const handleUpdateTask = (taskId: string, patch: Partial<Task>) => {
    setData((prev) => {
      const target = prev.tasks.find((t) => t.id === taskId);
      if (target && patch.status === 'done' && target.status !== 'done' && prev.settings.soundEnabled) {
        audioEngine.playTaskCheck();
      }
      return {
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
      };
    });
  };

  const handleDeleteTask = (taskId: string) => {
    if (linkedTaskId === taskId) {
      setLinkedTaskId(undefined);
    }
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
  };

  const handleFocusTask = (taskId: string) => {
    setLinkedTaskId(taskId);
    const task = data.tasks.find((t) => t.id === taskId);
    if (task && task.status === 'todo') {
      handleUpdateTask(taskId, { status: 'doing' });
    }
    if (timerMode !== 'focus') {
      handleSwitchMode('focus');
    }
    if (!isRunning) {
      const targetSeconds =
        timerMode === 'focus' ? secondsLeft : getModeDurationSeconds('focus');
      endTimestampRef.current = Date.now() + targetSeconds * 1000;
      setIsRunning(true);
    }
    showToast(`🎯 已锁定专注任务：${task?.title || ''}`);
  };

  const handleCarryOverYesterday = () => {
    if (yesterdayUnfinished.length === 0) return;
    const cloned: Task[] = yesterdayUnfinished.map((t) => ({
      ...t,
      id: generateId('task'),
      date: todayKey,
      status: 'todo',
      completedPomos: 0,
      createdAt: Date.now(),
      completedAt: undefined,
    }));
    setData((prev) => ({
      ...prev,
      tasks: [...cloned, ...prev.tasks],
    }));
    showToast(`✨ 已将昨日 ${cloned.length} 项未完成待办顺延至今日`);
  };

  const handleUpdateReview = (patch: Partial<DailyReview>) => {
    setData((prev) => {
      const existing = prev.reviews[selectedDate] || createEmptyReview(selectedDate);
      return {
        ...prev,
        reviews: {
          ...prev.reviews,
          [selectedDate]: {
            ...existing,
            ...patch,
            date: selectedDate,
            updatedAt: Date.now(),
          },
        },
      };
    });
  };

  const handleClearSample = () => {
    setData(createCleanAppData());
    setLinkedTaskId(undefined);
    setSelectedDate(getTodayKey());
    showToast('🌱 已清空示例数据，开始记录属于你的每一天！');
  };

  const linkedTask = data.tasks.find((t) => t.id === linkedTaskId);
  const doneCount = selectedDateTasks.filter((t) => t.status === 'done').length;
  const focusMinutes = selectedDateSessions
    .filter((s) => s.mode === 'focus')
    .reduce((sum, s) => sum + s.durationMinutes, 0);

  return (
    <div className="relative min-h-screen text-slate-100">
      <AuroraBackground />

      <HeaderBar
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        onPrevDay={() => setSelectedDate((d) => addDays(d, -1))}
        onNextDay={() => setSelectedDate((d) => addDays(d, 1))}
        isSampleMode={data.isSampleMode}
        onClearSample={handleClearSample}
        onOpenExport={() => setExportModalOpen(true)}
        onOpenSettings={() => setSettingsModalOpen(true)}
        todayDoneCount={doneCount}
        todayTotalCount={selectedDateTasks.length}
        todayFocusMinutes={focusMinutes}
      />

      {/* Main Split Workspace: Left Persistent Focus Column + Right Tabbed Workspace */}
      <main className="mx-auto grid max-w-[1460px] grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]">
        {/* Left Persistent Column */}
        <div className="lg:sticky lg:top-24 lg:self-start">
          <PomodoroPanel
            mode={timerMode}
            onSwitchMode={handleSwitchMode}
            secondsLeft={secondsLeft}
            totalSeconds={getModeDurationSeconds(timerMode)}
            isRunning={isRunning}
            onToggleRun={handleToggleRun}
            onReset={handleResetTimer}
            onSkip={handleSkipTimer}
            onOpenFullscreen={() => setFullscreenFocus(true)}
            linkedTask={linkedTask}
            todayActiveTasks={todayActiveTasks}
            onSelectLinkedTask={setLinkedTaskId}
            settings={data.settings}
            onUpdateSettings={handleUpdateSettings}
            sessions={data.sessions}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
          />
        </div>

        {/* Right Tabbed Workspace */}
        <section className="min-w-0 flex-1">
          {/* Workspace Tab Bar */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1.5 backdrop-blur-xl">
              <button
                type="button"
                onClick={() => setRightTab('todos')}
                title="每日待办 (快捷键 1)"
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition cursor-pointer ${
                  rightTab === 'todos'
                    ? 'bg-gradient-to-r from-sky-500/25 to-indigo-500/25 text-white border border-sky-400/30 shadow-[0_0_18px_rgba(56,189,248,0.16)]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <CheckSquare className="h-4 w-4 text-sky-400" />
                每日待办
                <span className="font-mono-num rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-slate-200">
                  {doneCount}/{selectedDateTasks.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRightTab('review')}
                title="每日复盘 (快捷键 2)"
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition cursor-pointer ${
                  rightTab === 'review'
                    ? 'bg-gradient-to-r from-violet-500/25 to-sky-500/25 text-white border border-violet-400/30 shadow-[0_0_18px_rgba(167,139,250,0.16)]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <BookOpenCheck className="h-4 w-4 text-violet-400" />
                每日复盘
                {Boolean(
                  currentReview.highlight ||
                    currentReview.obstacle ||
                    currentReview.freeNotes
                ) && <span className="h-2 w-2 rounded-full bg-teal-400" />}
              </button>
            </div>

            <div className="hidden items-center gap-3 text-[11px] text-slate-500 xl:flex">
              <span>
                <kbd className="font-mono-num rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-slate-300">
                  Space
                </kbd>{' '}
                计时
              </span>
              <span>
                <kbd className="font-mono-num rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-slate-300">
                  F
                </kbd>{' '}
                全屏
              </span>
              <span>
                <kbd className="font-mono-num rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-slate-300">
                  1 / 2
                </kbd>{' '}
                切页
              </span>
            </div>
          </div>

          {rightTab === 'todos' ? (
            <TodoWorkspace
              selectedDate={selectedDate}
              isToday={isToday}
              tasks={selectedDateTasks}
              tags={data.tags}
              viewMode={todoViewMode}
              onChangeViewMode={setTodoViewMode}
              linkedTaskId={linkedTaskId}
              isTimerRunning={isRunning}
              composerInputRef={composerInputRef}
              onFocusTask={handleFocusTask}
              onAddTask={handleAddTask}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
              yesterdayUnfinishedCount={yesterdayUnfinished.length}
              onCarryOverYesterday={handleCarryOverYesterday}
              onDismissCarryOver={() => setDismissedCarryOver(true)}
            />
          ) : (
            <ReviewWorkspace
              selectedDate={selectedDate}
              tasks={selectedDateTasks}
              sessions={selectedDateSessions}
              review={currentReview}
              onUpdateReview={handleUpdateReview}
              onOpenExport={() => setExportModalOpen(true)}
            />
          )}
        </section>
      </main>

      {/* Modals & Overlays */}
      <FullscreenFocusOverlay
        open={fullscreenFocus}
        onClose={() => setFullscreenFocus(false)}
        mode={timerMode}
        secondsLeft={secondsLeft}
        totalSeconds={getModeDurationSeconds(timerMode)}
        isRunning={isRunning}
        onToggleRun={handleToggleRun}
        onReset={handleResetTimer}
        linkedTask={linkedTask}
        noiseType={data.settings.noiseType}
        onChangeNoise={(noiseType) => handleUpdateSettings({ noiseType })}
      />

      <MarkdownExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        data={data}
        selectedDate={selectedDate}
      />

      <SettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        data={data}
        onUpdateSettings={handleUpdateSettings}
        onUpdateTags={(tags) => setData((prev) => ({ ...prev, tags }))}
        onImportData={(newData) => {
          setData(newData);
          showToast('✅ 已从 JSON 文件恢复全部看板数据');
        }}
        onResetSample={() => {
          setData(createSampleAppData());
          setSelectedDate(getTodayKey());
          showToast('✨ 已恢复欢迎示例数据');
        }}
        onWipeClean={() => {
          setData(createCleanAppData());
          setLinkedTaskId(undefined);
          showToast('🧹 已清空全部本地数据');
        }}
      />

      {/* Floating Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-2xl border border-sky-400/35 bg-[#0e1526]/95 px-4 py-2.5 text-xs font-medium text-sky-100 shadow-[0_12px_36px_rgba(0,0,0,0.6)] backdrop-blur-xl">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
