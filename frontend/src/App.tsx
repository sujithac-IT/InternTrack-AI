import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, PointerEvent, ReactNode } from 'react';
import axios from 'axios';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Code2,
  FileCode2,
  FileText,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Upload,
  Users,
  X,
  Zap,
} from 'lucide-react';

// In development, Vite proxies /api to FastAPI. For a deployed frontend,
// provide VITE_API_URL (for example https://api.example.com/api).
const configuredApi = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const API = configuredApi
  ? (configuredApi.endsWith('/api') ? configuredApi : `${configuredApi}/api`)
  : '/api';
const TOKEN_KEY = 'token';

type Role = 'intern' | 'tl';
type User = {
  id: number;
  name: string;
  email: string;
  role: Role;
  department: string;
  team_lead_id?: number | null;
};
type WeeklyReport = { id: number; intern_id: number; week: string; accomplished: string; learned: string; blockers: string; next_goals: string; created_at: string };
type ProgressSnapshot = { intern_id: number; tasks_total: number; tasks_completed: number; task_completion_pct: number; weekly_reports: number; weekly_report_streak: number; badges: Array<{ id: string; name: string; description: string; earned: boolean }> };
type Task = {
  id: number;
  title: string;
  description: string;
  criteria: string[];
  deadline: string;
  intern_id: number;
  team_lead_id: number;
  status: string;
};
type EvaluationResult = {
  id: number;
  task_id: number;
  attempt: number;
  completion_pct: number;
  accuracy_score: number | null;
  ai_score: number | null;
  automated_score: number | null;
  confidence: string;
  model_id?: string | null;
  criteria_results: Array<{ criterion: string; status: string; score: number; evidence?: string; reason?: string; missing_requirements?: string[]; technical_issues?: string[] }>;
  feedback: {
    summary?: string;
    strengths?: string[];
    improvements?: string[];
    provider?: string;
    missing_requirements?: string[];
    technical_issues?: string[];
    evaluation_error?: string;
  };
  provider: string;
  status: string;
  tl_score?: number | null;
  tl_remarks?: string;
  official_review?: { decision?: string; ratings?: Record<string, number>; criterion_notes?: Record<string, string>; acceptance_checks?: string[] };
  created_at: string;
  content?: string;
  file_name?: string;
};
type ReviewRow = { task: Task; submission: EvaluationResult };
const REVIEW_RUBRIC = [
  { id: 'correctness', label: 'Correctness', weight: 30, detail: 'Meets the task brief and acceptance criteria.' },
  { id: 'code_quality', label: 'Code quality', weight: 25, detail: 'Readable structure, maintainability, and sound practices.' },
  { id: 'timeliness', label: 'Timeliness', weight: 15, detail: 'Submitted against the assigned due date.' },
  { id: 'communication', label: 'Communication', weight: 15, detail: 'Clear explanation, updates, and handoff context.' },
  { id: 'learning_initiative', label: 'Learning and initiative', weight: 15, detail: 'Shows learning, initiative, and use of feedback.' },
] as const;
type ReviewRubricId = typeof REVIEW_RUBRIC[number]['id'];
type ReviewState = {
  ratings: Partial<Record<ReviewRubricId, number>>;
  notes: Partial<Record<ReviewRubricId, string>>;
  acceptanceChecks: string[];
  remarks: string;
};
const emptyReview = (): ReviewState => ({ ratings: {}, notes: {}, acceptanceChecks: [], remarks: '' });

const errorMessage = (error: any, fallback: string) => {
  if (!error?.response && (error?.code === 'ERR_NETWORK' || error?.message === 'Network Error')) {
    return 'Can’t reach the InternTrack service. Start the backend with start-interntrack.ps1, then retry.';
  }
  if (error?.code === 'ECONNABORTED') return 'The service took too long to respond. Please retry.';
  return error?.response?.data?.detail || error?.message || fallback;
};

export default function App() {
  const sceneRef = useRef<HTMLDivElement>(null);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState<User | null>(null);
  const [page, setPage] = useState('Overview');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [stats, setStats] = useState<any>({});
  const [users, setUsers] = useState<User[]>([]);
  const [reviewRows, setReviewRows] = useState<ReviewRow[]>([]);
  const [weeklyReports, setWeeklyReports] = useState<WeeklyReport[]>([]);
  const [progressSnapshots, setProgressSnapshots] = useState<ProgressSnapshot[]>([]);
  const [caseSheet, setCaseSheet] = useState<any | null>(null);
  const [selected, setSelected] = useState<Task | null>(null);
  const [submissionHistory, setSubmissionHistory] = useState<EvaluationResult[]>([]);
  const [result, setResult] = useState<EvaluationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [submission, setSubmission] = useState('');
  const [github, setGithub] = useState('');
  const [completion, setCompletion] = useState(100);
  const [file, setFile] = useState<File | null>(null);
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    intern_id: '',
    deadline: '',
    criteria: '',
  });
  const [review, setReview] = useState<ReviewState>(emptyReview);
  const [openCriterionNotes, setOpenCriterionNotes] = useState<ReviewRubricId[]>([]);
  const [report, setReport] = useState({
    week: 'Week 1',
    accomplished: '',
    learned: '',
    blockers: '',
    next_goals: '',
  });
  const [internForm, setInternForm] = useState({ name: '', email: '', password: '', department: 'Technology' });

  const headers = useMemo(() => ({ Authorization: 'Bearer ' + token }), [token]);
  const interns = users.filter((person) => person.role === 'intern');
  const internNames = useMemo(
    () => new Map(interns.map((person) => [person.id, person.name])),
    [interns],
  );

  async function refresh() {
    if (!token) return;
    setRefreshing(true);
    try {
      const meResponse = await axios.get(API + '/auth/me', { headers });
      const currentUser = meResponse.data as User;
      if (currentUser.role !== 'intern' && currentUser.role !== 'tl') {
        throw Object.assign(new Error('Only Intern and Team Lead accounts can use this workspace.'), {
          response: { status: 403 },
        });
      }

      const [taskResponse, statsResponse, userResponse, submissionResponse, reportResponse, progressResponse] = await Promise.all([
        axios.get(API + '/tasks', { headers }),
        axios.get(API + '/dashboard', { headers }),
        currentUser.role === 'tl'
          ? axios.get(API + '/users', { headers })
          : Promise.resolve({ data: [] }),
        currentUser.role === 'tl'
          ? axios.get(API + '/submissions', { headers })
          : Promise.resolve({ data: [] }),
        axios.get(API + '/weekly-reports', { headers }),
        axios.get(API + '/progress', { headers }),
      ]);
      const taskData = taskResponse.data as Task[];
      setUser(currentUser);
      setTasks(taskData);
      setStats(statsResponse.data);
      setUsers(userResponse.data as User[]);
      setWeeklyReports(reportResponse.data as WeeklyReport[]);
      setProgressSnapshots(currentUser.role === 'tl' ? progressResponse.data.interns : [progressResponse.data]);

      if (currentUser.role === 'tl') {
        const taskById = new Map(taskData.map((task) => [task.id, task]));
        const latestByTask = new Map<number, EvaluationResult>();
        for (const item of submissionResponse.data as EvaluationResult[]) {
          const latest = latestByTask.get(item.task_id);
          if (!latest || item.attempt > latest.attempt) latestByTask.set(item.task_id, item);
        }
        setReviewRows(
          Array.from(latestByTask.entries()).flatMap(([taskId, item]) => {
            const task = taskById.get(taskId);
            return task ? [{ task, submission: item }] : [];
          }),
        );
      } else {
        setReviewRows([]);
      }
      setError('');
    } catch (requestError: any) {
      const status = requestError?.response?.status;
      if (status === 401 || status === 403) {
        localStorage.removeItem(TOKEN_KEY);
        setToken('');
        setUser(null);
        setError(
          errorMessage(
            requestError,
            'Your session is no longer permitted. Sign in with an Intern or Team Lead account.',
          ),
        );
      } else {
        setError(errorMessage(requestError, 'Could not load your workspace.'));
      }
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (token) void refresh();
    const interval = token
      ? window.setInterval(() => {
          if (document.visibilityState === 'visible') void refresh();
        }, 30_000)
      : undefined;
    return () => {
      if (interval) window.clearInterval(interval);
    };
    // The request should rerun only when the authenticated token changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function moveScene(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch' || !sceneRef.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    const scene = sceneRef.current;
    scene.style.setProperty('--far-x', x * -10 + 'px');
    scene.style.setProperty('--far-y', y * -7 + 'px');
    scene.style.setProperty('--near-x', x * -20 + 'px');
    scene.style.setProperty('--near-y', y * -14 + 'px');
    scene.style.setProperty('--tilt-x', y * 2.2 + 'deg');
    scene.style.setProperty('--tilt-y', x * -3.2 + 'deg');
  }

  function resetScene() {
    sceneRef.current?.style.setProperty('--far-x', '0px');
    sceneRef.current?.style.setProperty('--far-y', '0px');
    sceneRef.current?.style.setProperty('--near-x', '0px');
    sceneRef.current?.style.setProperty('--near-y', '0px');
    sceneRef.current?.style.setProperty('--tilt-x', '0deg');
    sceneRef.current?.style.setProperty('--tilt-y', '0deg');
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await axios.post(API + '/auth/login', {
        email: loginEmail.trim(),
        password: loginPassword,
      });
      const signedInUser = response.data.user as User | undefined;
      if (signedInUser && signedInUser.role !== 'intern' && signedInUser.role !== 'tl') {
        setError('Only Intern and Team Lead accounts can use this workspace.');
        return;
      }
      localStorage.setItem(TOKEN_KEY, response.data.access_token);
      setToken(response.data.access_token);
      setUser(signedInUser || null);
      setLoginPassword('');
    } catch (loginError: any) {
      setError(errorMessage(loginError, 'Could not sign in. Check your email and password.'));
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    localStorage.removeItem(TOKEN_KEY);
    setToken('');
    setUser(null);
    setSelected(null);
    setResult(null);
    setSubmissionHistory([]);
    setPage('Overview');
    setError('');
    setSuccess('');
  }

  async function openTask(task: Task) {
    setSelected(task);
    setResult(null);
    setSubmissionHistory([]);
    setSubmission('');
    setGithub('');
    setFile(null);
    setPage('Task workspace');
    try {
      const response = await axios.get(API + '/tasks/' + task.id + '/submissions', { headers });
      const history = response.data as EvaluationResult[];
      setSubmissionHistory(history);
      const latest = history[history.length - 1] || null;
      setResult(latest);
      if (latest) {
        const savedReview = latest.official_review || {};
        setReview({
          ratings: (savedReview.ratings || {}) as ReviewState['ratings'],
          notes: (savedReview.criterion_notes || {}) as ReviewState['notes'],
          acceptanceChecks: savedReview.acceptance_checks || [],
          remarks: latest.tl_remarks || '',
        });
        setOpenCriterionNotes(Object.keys(savedReview.criterion_notes || {}) as ReviewRubricId[]);
      } else {
        setReview(emptyReview());
        setOpenCriterionNotes([]);
      }
    } catch (requestError: any) {
      setError(errorMessage(requestError, 'Could not load submissions for this task.'));
    }
  }

  async function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const formData = new FormData();
      formData.append('content', submission);
      formData.append('github_url', github);
      formData.append('completion_pct', String(completion));
      if (file) formData.append('file', file);
      const response = await axios.post(
        API + '/tasks/' + selected.id + '/submit',
        formData,
        { headers: { ...headers, 'Content-Type': 'multipart/form-data' } },
      );
      setResult(response.data);
      setSubmissionHistory((history) => [...history, response.data]);
      setSuccess('Your submission has been saved for Team Lead review.');
      await refresh();
    } catch (requestError: any) {
      setError(errorMessage(requestError, 'Submission failed.'));
    } finally {
      setBusy(false);
    }
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await axios.post(
        API + '/tasks',
        {
          ...taskForm,
          intern_id: Number(taskForm.intern_id),
          criteria: taskForm.criteria.split('\n').map((item) => item.trim()).filter(Boolean),
        },
        { headers },
      );
      setSuccess('Task assigned to your intern.');
      setTaskForm({ title: '', description: '', intern_id: '', deadline: '', criteria: '' });
      await refresh();
    } catch (requestError: any) {
      setError(errorMessage(requestError, 'Task creation failed.'));
    } finally {
      setBusy(false);
    }
  }

  async function createIntern(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const response = await axios.post(API + '/users', internForm, { headers });
      setSuccess(`${response.data.name} was added to your team. Share the initial password securely.`);
      setInternForm({ name: '', email: '', password: '', department: 'Technology' });
      await refresh();
    } catch (requestError: any) {
      setError(errorMessage(requestError, 'Intern could not be added.'));
    } finally {
      setBusy(false);
    }
  }

  async function openCaseSheet(intern: User) {
    setBusy(true);
    setError('');
    try {
      const response = await axios.get(API + '/interns/' + intern.id + '/case-sheet', { headers });
      setCaseSheet(response.data);
      setPage('Intern case sheet');
    } catch (requestError: any) {
      setError(errorMessage(requestError, 'The intern case sheet could not be loaded.'));
    } finally {
      setBusy(false);
    }
  }

  async function saveOfficialReview(decision: 'approve' | 'send_back') {
    if (!result) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await axios.post(
        API + '/submissions/' + result.id + '/review',
        { ratings: review.ratings, criterion_notes: review.notes, acceptance_checks: review.acceptanceChecks, remarks: review.remarks, decision },
        { headers },
      );
      setSuccess(decision === 'approve' ? 'Official rubric score saved and task approved.' : 'Feedback sent back to the intern for revision.');
      await refresh();
      if (selected) await openTask(selected);
    } catch (requestError: any) {
      setError(errorMessage(requestError, 'Review could not be saved.'));
    } finally {
      setBusy(false);
    }
  }

  async function sendReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await axios.post(API + '/weekly-reports', report, { headers });
      setSuccess('Weekly report submitted.');
      setReport({ ...report, accomplished: '', learned: '', blockers: '', next_goals: '' });
      await refresh();
    } catch (requestError: any) {
      setError(errorMessage(requestError, 'Weekly report could not be submitted.'));
    } finally {
      setBusy(false);
    }
  }

  const navigation =
    user?.role === 'intern'
      ? [
          { label: 'Overview', icon: LayoutDashboard },
          { label: 'My tasks', icon: ClipboardIcon },
          { label: 'Weekly report', icon: CalendarDays },
          { label: 'Learning activities', icon: BookOpen },
        ]
      : [
          { label: 'Overview', icon: LayoutDashboard },
          { label: 'My interns', icon: Users },
          { label: 'Tasks & reviews', icon: ClipboardIcon },
          { label: 'Review queue', icon: MessageSquareText },
        ];

  if (!token) {
    return (
      <div className="login-shell" onPointerMove={moveScene} onPointerLeave={resetScene}>
        <div className="scene-backdrop" aria-hidden="true" ref={sceneRef}>
          <div className="scene-horizon" />
          <div className="scene-floor" />
          <div className="scene-orbit orbit-one" />
          <div className="scene-orbit orbit-two" />
          <div className="scene-monolith monolith-left" />
          <div className="scene-monolith monolith-right" />
          <div className="scene-signal signal-one" />
          <div className="scene-signal signal-two" />
        </div>
        <main className="login-layout">
          <section className="login-story">
            <Brand />
            <div className="story-copy">
              <div className="eyebrow"><span className="eyebrow-line" /> INTERNSHIP WORKSPACE</div>
              <h1>Grow with clarity.<br /><span>Build with purpose.</span></h1>
              <p>
                One focused space for meaningful work, thoughtful feedback, and steady progress.
              </p>
            </div>
            <div className="story-scene" aria-hidden="true">
              <div className="scene-frame frame-back" />
              <div className="scene-frame frame-mid" />
              <div className="scene-floor-lines" />
              <div className="scene-core">
                <div className="core-ring ring-outer" />
                <div className="core-ring ring-inner" />
                <div className="core-light"><Sparkles size={23} /></div>
              </div>
              <div className="scene-caption"><span className="live-dot" /> PIXEL DIGITAL WORKSPACE <span>01 / 04</span></div>
              <div className="scene-tag tag-left"><Target size={14} /> GOALS IN FOCUS</div>
              <div className="scene-tag tag-right"><Activity size={14} /> PROGRESS, IN VIEW</div>
            </div>
            <div className="story-footer">
              <span>Powered by <b>Pixel Web Solutions</b></span>
              <span>InternTrack AI <i>·</i> 2026</span>
            </div>
          </section>

          <section className="login-panel">
            <div className="mobile-brand"><Brand /></div>
            <div className="login-panel-top">
              <span className="secure-label"><ShieldCheck size={15} /> SECURE WORKSPACE</span>
              <span className="login-index">01 <i>/</i> 02</span>
            </div>
            <div className="login-heading">
              <div className="login-symbol"><Zap size={19} fill="currentColor" /></div>
              <div className="eyebrow">WELCOME BACK</div>
              <h2>Sign in to continue</h2>
              <p>Use the company account assigned to you.</p>
            </div>
            <form onSubmit={login} className="login-form">
              <label htmlFor="login-email">Company email</label>
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                value={loginEmail}
                onChange={(event) => setLoginEmail(event.target.value)}
                placeholder="you@company.com"
                required
              />
              <label htmlFor="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={loginPassword}
                onChange={(event) => setLoginPassword(event.target.value)}
                placeholder="Enter your password"
                required
              />
              <button className="primary sign-in-button" disabled={busy}>
                <span>{busy ? 'Signing in…' : 'Enter workspace'}</span>
                <ArrowRight size={17} />
              </button>
            </form>
            {error && <div className="alert login-alert" role="alert">{error}</div>}
            <div className="login-assurance">
              <div className="assurance-icon"><ShieldCheck size={17} /></div>
              <div><b>Role-based access</b><span>Intern and Team Lead workspaces</span></div>
              <ChevronRight size={16} />
            </div>
            <div className="login-powered">A Pixel Web Solutions product <span>·</span> Built for growth</div>
          </section>
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="session-shell">
        <div className="session-card">
          <Brand />
          <div className="session-loader"><span /></div>
          <h2>{error ? 'Workspace unavailable' : 'Opening your workspace'}</h2>
          <p>{error || 'Connecting securely to InternTrack AI.'}</p>
          <div className="session-actions">
            <button className="secondary-button" onClick={() => void refresh()} disabled={refreshing}>
              <RefreshCw size={15} /> {refreshing ? 'Retrying…' : 'Retry connection'}
            </button>
            <button className="text-button" onClick={logout}>Sign out</button>
          </div>
        </div>
      </div>
    );
  }

  const completionRate = stats.tasks_total
    ? Math.round((stats.tasks_completed / stats.tasks_total) * 100)
    : 0;
  const pendingReviews = reviewRows.filter(
    ({ submission: item }) => item.status !== 'Approved' && item.status !== 'Completed',
  );
  const completeRubric = REVIEW_RUBRIC.every(({ id }) => review.ratings[id] != null);
  const calculatedReviewScore = completeRubric
    ? Math.round(REVIEW_RUBRIC.reduce((total, item) => total + ((review.ratings[item.id] || 0) / 5) * item.weight, 0))
    : null;
  const checkedAcceptanceCriteria = review.acceptanceChecks.length;
  const selectedInternReports = selected ? weeklyReports.filter((item) => item.intern_id === selected.intern_id).slice(0, 3) : [];
  const submissionRepo = result?.content?.match(/GitHub repository:\s*(https?:\/\/[^\s]+)/i)?.[1];
  const daysLate = selected && result ? taskDaysLate(selected.deadline, result.created_at) : 0;
  const pageTitle = page === 'Overview' ? 'Overview' : page === 'Task workspace' && user.role === 'tl' && selected ? selected.title : page;

  return (
    <div className="app-shell" ref={sceneRef} onPointerMove={moveScene} onPointerLeave={resetScene}>
      <div className="app-atmosphere" aria-hidden="true">
        <div className="atmosphere-grid" />
        <div className="atmosphere-glow glow-blue" />
        <div className="atmosphere-glow glow-violet" />
        <div className="atmosphere-arc" />
      </div>
      <aside className="sidebar">
        <Brand compact />
        <div className="sidebar-workspace"><span className="live-dot" /> LIVE WORKSPACE</div>
        <div className="sidebar-label">YOUR SPACE</div>
        <nav className="side-nav" aria-label="Workspace navigation">
          {navigation.map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={'nav-item ' + (page === label ? 'active' : '')}
              onClick={() => { setPage(label); setSelected(null); setResult(null); }}
            >
              <Icon size={17} strokeWidth={1.8} />
              <span>{label}</span>
              {label === 'Review queue' && pendingReviews.length > 0 && (
                <span className="nav-count">{pendingReviews.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-quote">
          <div className="quote-mark">“</div>
          <p>Good work grows when progress is visible.</p>
          <span>PIXEL PRINCIPLE 01</span>
        </div>
        <div className="sidebar-profile">
          <div className="avatar">{initials(user.name)}</div>
          <div className="profile-copy">
            <b>{user.name}</b>
            <span>{user.role === 'tl' ? 'TEAM LEAD' : 'INTERN'} <i>·</i> {user.department}</span>
          </div>
          <button className="logout-button" onClick={logout} aria-label="Sign out" title="Sign out">
            <LogOut size={17} />
          </button>
        </div>
        <div className="sidebar-brandline">INTERNTRACK AI <span>BY PIXEL</span></div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>INTERNTRACK AI</span><i>/</i>{user.role === 'tl' ? 'TEAM LEAD' : 'INTERN'}</div>
          <div className="topbar-actions">
            <span className="topbar-status"><span className="live-dot" /> Workspace active</span>
            <span className="topbar-divider" />
            <button className="refresh-button" onClick={() => void refresh()} disabled={refreshing} aria-label="Refresh workspace">
              <RefreshCw size={16} className={refreshing ? 'spin' : ''} />
            </button>
            <div className="topbar-avatar">{initials(user.name)}</div>
          </div>
        </header>

        <div className="page-heading">
          <div>
            <div className="eyebrow"><span className="eyebrow-line" /> {user.role === 'tl' ? 'TEAM LEAD CONSOLE' : 'INTERN CONSOLE'}</div>
            <h1>{pageTitle}</h1>
          </div>
          <div className="heading-date"><CalendarDays size={15} /> Personal workspace <span>·</span> Live data</div>
        </div>

        {(error || success) && (
          <div className={error ? 'toast toast-error' : 'toast toast-success'} role="status">
            {error ? <X size={16} /> : <CheckCircle2 size={16} />}
            <span>{error || success}</span>
            <button onClick={() => { setError(''); setSuccess(''); }} aria-label="Dismiss notice"><X size={15} /></button>
          </div>
        )}

        {page === 'Overview' && (
          <Overview
            user={user}
            stats={stats}
            tasks={tasks}
            progress={completionRate}
            pendingReviews={pendingReviews}
            internNames={internNames}
            onOpenTask={openTask}
            onNavigate={setPage}
          />
        )}

        {page === 'My tasks' && user.role === 'intern' && (
          <section className="content-section">
            <SectionHeading title="Your assignments" detail="Open a task to review the brief, submit work, and see evaluation feedback." />
            <TaskList tasks={tasks} onOpen={openTask} />
          </section>
        )}

        {page === 'Task workspace' && selected && (
          <section className="content-section">
            <button className="back-link" onClick={() => setPage(user.role === 'intern' ? 'My tasks' : 'Tasks & reviews')}>
              <ArrowRight size={15} /> Back to {user.role === 'intern' ? 'my tasks' : 'tasks & reviews'}
            </button>
            {user.role === 'intern' && <TaskDetail task={selected} internName={internNames.get(selected.intern_id)} />}
            {user.role === 'intern' && (
              <div className="workspace-two-col">
                <div className="surface-panel submission-panel">
                  <div className="panel-kicker"><Code2 size={15} /> YOUR SUBMISSION</div>
                  <h2>Share your work</h2>
                  <p className="panel-intro">Add your implementation, a repository link, or supported source files.</p>
                  <form onSubmit={submitTask} className="stack-form">
                    <label htmlFor="submission-content">Work description or source code</label>
                    <textarea
                      id="submission-content"
                      rows={8}
                      value={submission}
                      onChange={(event) => setSubmission(event.target.value)}
                      placeholder="Explain your approach or paste your code…"
                    />
                    <label htmlFor="submission-github">GitHub repository <span>OPTIONAL</span></label>
                    <input
                      id="submission-github"
                      value={github}
                      onChange={(event) => setGithub(event.target.value)}
                      placeholder="https://github.com/you/project"
                    />
                    <label htmlFor="submission-file">Source file <span>UP TO 10 MB</span></label>
                    <input id="submission-file" type="file" onChange={(event) => setFile(event.target.files?.[0] || null)} />
                    {file && <div className="selected-file"><FileCode2 size={15} /> {file.name}</div>}
                    <div className="completion-control">
                      <label htmlFor="completion">Self-reported completion <b>{completion}%</b></label>
                      <input id="completion" type="range" min="0" max="100" value={completion} onChange={(event) => setCompletion(Number(event.target.value))} />
                      <div className="range-labels"><span>STARTED</span><span>READY TO REVIEW</span></div>
                    </div>
                    <div className="prototype-note submission-ai-notice"><Zap size={15} /><span>Only task details and submitted work go to Google Gemini for advisory feedback. Weekly reports and Team Lead reviews stay in InternTrack. Google may use free-tier prompts and responses to improve its products. Your Team Lead gives the official score; do not include passwords or API keys.</span></div>
                    <button className="primary action-button" disabled={busy}>
                      <Upload size={16} /> {busy ? 'Submitting…' : 'Submit for evaluation'}
                    </button>
                  </form>
                </div>
                <div className="side-stack">
                  {result ? <Evaluation result={result} /> : <EvaluationPlaceholder />}
                  <SubmissionTimeline history={submissionHistory} />
                </div>
              </div>
            )}
            {user.role === 'tl' && (
              <>
                <div className="tl-review-title">
                  <div className="review-route-label">REVIEW QUEUE <span>/</span> REVIEW</div>
                  <div className="tl-review-meta"><span className={'status-chip ' + statusTone(selected.status)}>{selected.status}</span><span>{internNames.get(selected.intern_id) || 'Assigned intern'}</span><span>{selected.deadline ? 'Due ' + formatDate(selected.deadline) : 'No due date'}</span></div>
                </div>
                <div className="workspace-two-col review-workspace">
                  <div className="review-main-column">
                    <section className="surface-panel submission-summary-panel">
                      <div className="review-panel-heading"><h2>Submission</h2>{result && <span>Attempt #{result.attempt}</span>}</div>
                      {result ? (
                        <>
                          <div className="submission-author-row">
                            <div className="avatar avatar-large">{initials(internNames.get(selected.intern_id) || 'IN')}</div>
                            <div><b>{internNames.get(selected.intern_id) || 'Assigned intern'}</b><span>{users.find((person) => person.id === selected.intern_id)?.department || 'Intern'}</span></div>
                            <div className="submission-facts"><span><Clock3 size={13} /> Submitted {formatDateTime(result.created_at)}</span><span className={daysLate > 0 ? 'late-note' : ''}>{daysLate > 0 ? `${daysLate} day${daysLate === 1 ? '' : 's'} after due date` : selected.deadline ? 'Submitted by due date' : 'No due date set'}</span><span>{result.completion_pct}% self-reported task completion</span></div>
                          </div>
                          <div className="submission-links"><b>Links and files</b>{submissionRepo ? <a href={submissionRepo} target="_blank" rel="noreferrer">Open submitted repository <ArrowUpRight size={13} /></a> : <span>No repository link attached.</span>}{result.file_name && <span className="submitted-file"><FileCode2 size={13} /> {result.file_name}</span>}</div>
                        </>
                      ) : <div className="review-no-submission">The intern has not submitted work for this task yet.</div>}
                    </section>
                    {result && <SubmissionEvidence result={result} />}
                    <section className="surface-panel acceptance-check-panel">
                      <div className="review-panel-heading"><div><h2>Check against acceptance criteria</h2><span>{checkedAcceptanceCriteria} of {selected.criteria?.length || 0} verified — tick as you verify</span></div></div>
                      {selected.criteria?.length ? <div className="review-acceptance-list">{selected.criteria.map((criterion) => <label key={criterion} className="review-acceptance-item"><input type="checkbox" checked={review.acceptanceChecks.includes(criterion)} onChange={(event) => setReview({ ...review, acceptanceChecks: event.target.checked ? [...review.acceptanceChecks, criterion] : review.acceptanceChecks.filter((item) => item !== criterion) })} /><span>{criterion}</span></label>)}</div> : <p className="muted-copy">No acceptance criteria were added to this task.</p>}
                    </section>
                    <section className="surface-panel intern-history-panel">
                      <div className="review-panel-heading"><h2>Intern’s notes &amp; history</h2></div>
                      {selectedInternReports.length ? <div className="intern-note-list">{selectedInternReports.map((item) => <article key={item.id}><div><b>{item.week}</b><span>{formatDate(item.created_at.slice(0, 10))}</span></div><p><strong>Accomplished</strong>{item.accomplished}</p><p><strong>Learned</strong>{item.learned}</p>{item.blockers && <p><strong>Blockers</strong>{item.blockers}</p>}</article>)}</div> : <div className="review-no-submission">No weekly notes have been submitted for this intern yet.</div>}
                      <SubmissionTimeline history={submissionHistory} />
                    </section>
                    {result?.provider === 'unavailable' && <div className="ai-config-guidance" role="status"><Zap size={16} /><div><b>Gemini evaluation unavailable</b><span>{result.feedback?.evaluation_error || 'The Gemini API key is not configured on the server.'}</span><small>Add <code>GEMINI_API_KEY</code> to <code>backend/.env</code>, restart the backend, then ask the intern to resubmit. The key stays on the server.</small></div></div>}
                    {result && <details className="ai-evidence-details"><summary><span><Sparkles size={15} /> AI evaluation evidence</span><b>{result.accuracy_score == null ? 'Unscored' : `${Math.round(result.accuracy_score)} / 100`}</b></summary><Evaluation result={result} /></details>}
                    {!result && <EmptyPanel title="AI evaluation will appear after submission" detail="The intern’s submission and evaluation evidence will be shown here." />}
                  </div>
                  <div className="surface-panel official-review">
                    <div className="panel-kicker"><ShieldCheck size={15} /> OFFICIAL TEAM LEAD SCORE</div>
                    <h2>Score</h2>
                    <p className="panel-intro">Rate each criterion from 1–5 against the internship rubric. Your official score is separate from Gemini’s advisory score.</p>
                    {result ? (
                      <form className="rubric-form" onSubmit={(event) => { event.preventDefault(); void saveOfficialReview('approve'); }}>
                        {REVIEW_RUBRIC.map((criterion) => (
                          <div className="rubric-criterion" key={criterion.id}>
                            <div className="rubric-criterion-title"><b>{criterion.label} <span>· {criterion.weight}%</span></b><small>{criterion.detail}</small></div>
                            <div className="rubric-ratings" role="group" aria-label={`${criterion.label}, rate from 1 to 5`}>
                              {[1, 2, 3, 4, 5].map((rating) => <button type="button" key={rating} aria-pressed={review.ratings[criterion.id] === rating} className={review.ratings[criterion.id] === rating ? 'selected' : ''} onClick={() => setReview({ ...review, ratings: { ...review.ratings, [criterion.id]: rating } })}>{rating}</button>)}
                              <button type="button" className="rubric-note-toggle" onClick={() => setOpenCriterionNotes((open) => open.includes(criterion.id) ? open.filter((item) => item !== criterion.id) : [...open, criterion.id])}>{openCriterionNotes.includes(criterion.id) ? '− Note' : '+ Note'}</button>
                            </div>
                            {criterion.id === 'timeliness' && selected.deadline && <small className={daysLate > 0 ? 'late-note' : 'rubric-hint'}>{daysLate > 0 ? `Submitted ${daysLate} day${daysLate === 1 ? '' : 's'} late` : 'Submitted by the task deadline'}</small>}
                            {openCriterionNotes.includes(criterion.id) && <textarea aria-label={`${criterion.label} note`} rows={2} value={review.notes[criterion.id] || ''} onChange={(event) => setReview({ ...review, notes: { ...review.notes, [criterion.id]: event.target.value } })} placeholder={`Evidence or feedback for ${criterion.label.toLowerCase()}…`} />}
                          </div>
                        ))}
                        <label className="overall-comment-label" htmlFor="official-remarks">Overall comment</label>
                        <textarea id="official-remarks" rows={4} minLength={3} value={review.remarks} onChange={(event) => setReview({ ...review, remarks: event.target.value })} placeholder="What went well, what to improve, and the next step…" required />
                        <div className="rubric-total"><span>Task score</span><b>{calculatedReviewScore == null ? '—' : `${calculatedReviewScore}%`}</b><small>{completeRubric ? 'Weighted from the five ratings above.' : 'Rate all five criteria to calculate the official score.'}</small></div>
                        {result.tl_score != null && <div className="saved-official-score">Previously saved official score: <b>{Math.round(result.tl_score)}%</b></div>}
                        <div className="review-actions"><button type="button" className="send-back-button" disabled={busy || review.remarks.trim().length < 3} onClick={() => void saveOfficialReview('send_back')}><RefreshCw size={14} /> Send back</button><button type="submit" className="primary action-button" disabled={busy || !completeRubric || review.remarks.trim().length < 3}><CheckCircle2 size={15} /> {busy ? 'Saving…' : 'Approve & score'}</button></div>
                      </form>
                    ) : <div className="review-wait"><Clock3 size={17} /> Scoring controls appear after an intern submission arrives.</div>}
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {page === 'My interns' && user.role === 'tl' && (
          <section className="content-section">
            <div className="intern-management-grid">
              <div className="surface-panel intern-create-panel">
                <div className="panel-kicker"><Plus size={15} /> TEAM SETUP</div>
                <h2>Add an intern</h2>
                <p className="panel-intro">New interns are assigned directly to your team and visible only to you.</p>
                <form onSubmit={createIntern} className="stack-form">
                  <label htmlFor="intern-name">Full name</label>
                  <input id="intern-name" required maxLength={120} value={internForm.name} onChange={(event) => setInternForm({ ...internForm, name: event.target.value })} />
                  <label htmlFor="intern-email">Company email</label>
                  <input id="intern-email" type="email" required value={internForm.email} onChange={(event) => setInternForm({ ...internForm, email: event.target.value })} />
                  <label htmlFor="intern-password">Initial password <span>MINIMUM 8 CHARACTERS</span></label>
                  <input id="intern-password" type="password" minLength={8} maxLength={128} required value={internForm.password} onChange={(event) => setInternForm({ ...internForm, password: event.target.value })} />
                  <label htmlFor="intern-department">Department</label>
                  <input id="intern-department" value={internForm.department} onChange={(event) => setInternForm({ ...internForm, department: event.target.value })} />
                  <button className="primary action-button" disabled={busy}><Plus size={16} /> {busy ? 'Adding intern…' : 'Add to my team'}</button>
                </form>
              </div>
              <div className="intern-team-panel">
                <SectionHeading title="Your interns" detail="Track each intern’s tasks, weekly rhythm, and three-month case sheet." />
                {interns.length ? (
                  <div className="intern-grid">
                    {interns.map((intern) => {
                      const ownTasks = tasks.filter((task) => task.intern_id === intern.id);
                      const ownReviews = reviewRows.filter((row) => row.task.intern_id === intern.id);
                      const done = ownTasks.filter((task) => task.status === 'Completed').length;
                      const awaiting = ownReviews.filter((row) => row.submission.status !== 'Approved' && row.submission.status !== 'Completed').length;
                      const progressData = progressSnapshots.find((item) => item.intern_id === intern.id);
                      return (
                        <article className="intern-card surface-panel" key={intern.id}>
                          <div className="intern-card-top"><div className="avatar avatar-large">{initials(intern.name)}</div><span className="role-chip"><span className="live-dot" /> INTERN</span></div>
                          <h2>{intern.name}</h2>
                          <p>{intern.email}</p>
                          <div className="intern-progress"><div><span>Task progress</span><b>{done} / {ownTasks.length}</b></div><ProgressBar value={ownTasks.length ? (done / ownTasks.length) * 100 : 0} /></div>
                          <div className="intern-card-foot">
                            <span><FileText size={14} /> {ownTasks.length} tasks</span>
                            <span className={awaiting ? 'review-count attention' : 'review-count'}><MessageSquareText size={14} /> {awaiting} to review</span>
                          </div>
                          <div className="intern-streak"><Sparkles size={14} /> {progressData?.weekly_report_streak || 0}-week report streak <span>·</span> {progressData?.weekly_reports || 0} check-ins</div>
                          <button className="card-link" onClick={() => void openCaseSheet(intern)} disabled={busy}>Open 3-month case sheet <ArrowUpRight size={15} /></button>
                          <button className="card-link secondary-card-link" onClick={() => setPage('Tasks & reviews')}>Manage assigned work <ArrowRight size={15} /></button>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyPanel title="No interns assigned yet" detail="Add an intern with the form. They will be assigned to your team automatically." />
                )}
              </div>
            </div>
          </section>
        )}

        {page === 'Tasks & reviews' && user.role === 'tl' && (
          <section className="content-section">
            <div className="tasks-page-grid">
              <div className="surface-panel task-create-panel">
                <div className="panel-kicker"><Plus size={15} /> NEW ASSIGNMENT</div>
                <h2>Create a task</h2>
                <p className="panel-intro">Set a clear brief and acceptance criteria for one of your interns.</p>
                <form onSubmit={createTask} className="stack-form">
                  <label htmlFor="task-title">Task title</label>
                  <input id="task-title" required value={taskForm.title} onChange={(event) => setTaskForm({ ...taskForm, title: event.target.value })} />
                  <label htmlFor="task-description">Problem statement</label>
                  <textarea id="task-description" required rows={4} value={taskForm.description} onChange={(event) => setTaskForm({ ...taskForm, description: event.target.value })} />
                  <label htmlFor="task-intern">Assign to</label>
                  <select id="task-intern" required value={taskForm.intern_id} onChange={(event) => setTaskForm({ ...taskForm, intern_id: event.target.value })}>
                    <option value="">Choose an intern</option>
                    {interns.map((intern) => <option key={intern.id} value={intern.id}>{intern.name}</option>)}
                  </select>
                  <label htmlFor="task-deadline">Due date <span>OPTIONAL</span></label>
                  <input id="task-deadline" type="date" value={taskForm.deadline} onChange={(event) => setTaskForm({ ...taskForm, deadline: event.target.value })} />
                  <label htmlFor="task-criteria">Acceptance criteria <span>ONE PER LINE</span></label>
                  <textarea id="task-criteria" rows={4} value={taskForm.criteria} onChange={(event) => setTaskForm({ ...taskForm, criteria: event.target.value })} placeholder={'Input is validated\nEdge cases are handled\nREADME explains setup'} />
                  <button className="primary action-button" disabled={busy || !interns.length}><Plus size={16} /> {busy ? 'Assigning…' : 'Create and assign'}</button>
                  {!interns.length && <p className="form-note">A Team Lead can assign work to interns in their team.</p>}
                </form>
              </div>
              <div className="task-list-column">
                <SectionHeading title="Team tasks" detail={tasks.length + ' assignments'} />
                <TaskList tasks={tasks} onOpen={openTask} internNames={internNames} reviewRows={reviewRows} />
              </div>
            </div>
          </section>
        )}

        {page === 'Review queue' && user.role === 'tl' && (
          <section className="content-section">
            <SectionHeading title="Submissions to review" detail="Review AI evidence, inspect submitted work, and enter your official assessment." />
            {pendingReviews.length ? (
              <div className="review-list">
                {pendingReviews.map(({ task, submission: item }) => (
                  <button className="review-row" key={item.id} onClick={() => void openTask(task)}>
                    <div className="review-row-score">{item.accuracy_score == null ? '—' : Math.round(item.accuracy_score)}<small>AI</small></div>
                    <div className="review-row-copy">
                      <b>{task.title}</b>
                      <span>{internNames.get(task.intern_id) || 'Assigned intern'} <i>·</i> Attempt #{item.attempt} <i>·</i> {relativeDate(item.created_at)}</span>
                    </div>
                    <span className="status-chip pending">Awaiting review</span>
                    <ChevronRight size={17} />
                  </button>
                ))}
              </div>
            ) : (
              <EmptyPanel title="You’re all caught up" detail="New submissions from your interns will appear here for review." />
            )}
          </section>
        )}

        {page === 'Intern case sheet' && user.role === 'tl' && caseSheet && (
          <section className="content-section case-sheet-page">
            <div className="case-sheet-actions">
              <button className="back-link" onClick={() => setPage('My interns')}><ArrowRight size={15} /> Back to your interns</button>
              <button className="secondary-button" onClick={() => window.print()}><Printer size={15} /> Print case sheet</button>
            </div>
            <article className="surface-panel case-sheet-header">
              <div>
                <div className="panel-kicker"><FileText size={15} /> THREE-MONTH PERFORMANCE CASE SHEET</div>
                <h2>{caseSheet.intern.name}</h2>
                <p>{caseSheet.intern.email} <span>·</span> {caseSheet.intern.department} <span>·</span> Team Lead: {caseSheet.intern.team_lead}</p>
              </div>
              <div className="case-sheet-duration"><b>{caseSheet.intern.days_elapsed}</b><span>days elapsed</span><small>{caseSheet.intern.days_remaining} days remaining</small></div>
            </article>
            <div className="case-sheet-metrics">
              <MetricCard icon={<ClipboardIcon size={16} />} label="Tasks completed" value={`${caseSheet.summary.tasks_completed}/${caseSheet.summary.tasks_total}`} detail={`${caseSheet.summary.task_completion_pct}% complete`} />
              <MetricCard icon={<Upload size={16} />} label="Submissions" value={caseSheet.summary.submissions} detail={`${caseSheet.summary.average_submitted_completion_pct ?? '—'}% average self-reported completion`} />
              <MetricCard icon={<CalendarDays size={16} />} label="Weekly reports" value={caseSheet.summary.weekly_reports} detail={`${caseSheet.summary.weekly_report_streak}-week current streak`} />
              <MetricCard icon={<ShieldCheck size={16} />} label="Official TL average" value={caseSheet.summary.official_team_lead_average == null ? '—' : `${caseSheet.summary.official_team_lead_average}%`} detail="Official reviews only" />
            </div>
            <div className="case-sheet-columns">
              <section className="surface-panel case-sheet-section">
                <SectionHeading title="Assigned tasks" detail="Completion and submission history" />
                {caseSheet.tasks.length ? <div className="case-task-list">{caseSheet.tasks.map((task: any) => (
                  <div className="case-task-row" key={task.id}><div><b>{task.title}</b><span>{task.attempts} submission{task.attempts === 1 ? '' : 's'} <i>·</i> {task.deadline ? `Due ${formatDate(task.deadline)}` : 'No deadline'}</span></div><span className={'status-chip ' + statusTone(task.status)}>{task.status}</span></div>
                ))}</div> : <p className="muted-copy">No tasks have been assigned yet.</p>}
              </section>
              <section className="surface-panel case-sheet-section">
                <SectionHeading title="Achievements" detail="Milestones earned from recorded work" />
                <div className="case-badges">{caseSheet.badges.map((badge: any) => <div className={badge.earned ? 'case-badge earned' : 'case-badge'} key={badge.id}><Sparkles size={15} /><div><b>{badge.name}</b><span>{badge.description}</span></div><strong>{badge.earned ? 'EARNED' : 'IN PROGRESS'}</strong></div>)}</div>
              </section>
            </div>
            <section className="surface-panel case-sheet-section">
              <SectionHeading title="Submission and review record" detail="AI scores are advisory; official Team Lead scores remain separate." />
              {caseSheet.submissions.length ? <div className="case-table-wrap"><table className="case-table"><thead><tr><th>Task / attempt</th><th>Submitted</th><th>Completion</th><th>AI score</th><th>TL score</th><th>TL feedback and rubric</th></tr></thead><tbody>{caseSheet.submissions.map((item: any) => <tr key={item.id}><td><b>{item.task_title}</b><span>Attempt #{item.attempt}</span></td><td>{item.created_at ? formatDate(item.created_at.slice(0, 10)) : '—'}</td><td>{item.completion_pct}%</td><td>{item.ai_score == null ? '—' : `${Math.round(item.ai_score)}%`}</td><td>{item.team_lead_score == null ? 'Pending' : `${Math.round(item.team_lead_score)}%`}</td><td>{item.feedback || '—'}<div className="case-rubric-results">{REVIEW_RUBRIC.filter((criterion) => item.official_review?.ratings?.[criterion.id] != null).map((criterion) => <span key={criterion.id}>{criterion.label}: {item.official_review.ratings[criterion.id]}/5{item.official_review.criterion_notes?.[criterion.id] ? ` · ${item.official_review.criterion_notes[criterion.id]}` : ''}</span>)}</div></td></tr>)}</tbody></table></div> : <p className="muted-copy">Submissions and reviews will appear here as tasks are completed.</p>}
            </section>
            <div className="case-sheet-columns">
              <section className="surface-panel case-sheet-section">
                <SectionHeading title="Weekly progress reports" detail="Learning activities and check-ins submitted by the intern" />
                {caseSheet.weekly_reports.length ? <div className="case-report-list">{caseSheet.weekly_reports.map((item: any) => <article key={item.id}><div className="case-report-heading"><b>{item.week}</b><span>{item.created_at ? formatDate(item.created_at.slice(0, 10)) : ''}</span></div><p><strong>Accomplished</strong>{item.accomplished}</p><p><strong>Learned</strong>{item.learned}</p>{item.blockers && <p><strong>Blockers</strong>{item.blockers}</p>}{item.next_goals && <p><strong>Next goals</strong>{item.next_goals}</p>}</article>)}</div> : <p className="muted-copy">No weekly reports submitted yet.</p>}
              </section>
              <section className="surface-panel case-sheet-decision"><div className="panel-kicker"><ShieldCheck size={15} /> HUMAN REVIEW</div><h2>Decision support</h2><p>{caseSheet.decision_support.note}</p><div className="decision-status">{caseSheet.decision_support.status}</div><small>Generated {formatDate(caseSheet.generated_at.slice(0, 10))}. This evidence summary does not make an automatic hiring decision.</small></section>
            </div>
          </section>
        )}

        {page === 'Weekly report' && user.role === 'intern' && (
          <section className="content-section">
            <div className="surface-panel report-panel">
              <div className="panel-kicker"><CalendarDays size={15} /> WEEKLY CHECK-IN</div>
              <h2>Capture your progress</h2>
              <p className="panel-intro">Share a concise update with your Team Lead. This report is saved to your workspace.</p>
              <form onSubmit={sendReport} className="stack-form report-form">
                <label htmlFor="report-week">Reporting week</label>
                <input id="report-week" value={report.week} onChange={(event) => setReport({ ...report, week: event.target.value })} required />
                <label htmlFor="report-accomplished">What did you accomplish?</label>
                <textarea id="report-accomplished" required rows={4} value={report.accomplished} onChange={(event) => setReport({ ...report, accomplished: event.target.value })} />
                <label htmlFor="report-learned">What did you learn?</label>
                <textarea id="report-learned" required rows={3} value={report.learned} onChange={(event) => setReport({ ...report, learned: event.target.value })} />
                <label htmlFor="report-blockers">Challenges or blockers <span>OPTIONAL</span></label>
                <textarea id="report-blockers" rows={3} value={report.blockers} onChange={(event) => setReport({ ...report, blockers: event.target.value })} />
                <label htmlFor="report-goals">Goals for next week <span>OPTIONAL</span></label>
                <textarea id="report-goals" rows={3} value={report.next_goals} onChange={(event) => setReport({ ...report, next_goals: event.target.value })} />
                <button className="primary action-button" disabled={busy}>{busy ? 'Submitting…' : 'Submit weekly report'} <ArrowRight size={16} /></button>
              </form>
            </div>
          </section>
        )}

        {page === 'Learning activities' && user.role === 'intern' && (
          <section className="content-section">
            <div className="learning-summary-grid">
              <section className="surface-panel learning-panel">
                <div className="panel-kicker"><BookOpen size={15} /> LEARNING JOURNAL</div>
                <h2>Your learning activities</h2>
                <p className="panel-intro">Learning notes come from your saved weekly progress reports and are visible to your assigned Team Lead.</p>
                <div className="learning-metrics"><div><span>Tasks complete</span><b>{progressSnapshots[0]?.tasks_completed || 0} / {progressSnapshots[0]?.tasks_total || 0}</b></div><div><span>Weekly check-ins</span><b>{progressSnapshots[0]?.weekly_reports || 0}</b></div><div><span>Current streak</span><b>{progressSnapshots[0]?.weekly_report_streak || 0} weeks</b></div></div>
                <button className="secondary-button" onClick={() => setPage('Weekly report')}>Submit weekly report <ArrowRight size={15} /></button>
              </section>
              <section className="surface-panel learning-badges">
                <SectionHeading title="Milestones" detail="Badges update from your task and report activity." />
                <div className="case-badges">{(progressSnapshots[0]?.badges || []).map((badge) => <div className={badge.earned ? 'case-badge earned' : 'case-badge'} key={badge.id}><Sparkles size={15} /><div><b>{badge.name}</b><span>{badge.description}</span></div><strong>{badge.earned ? 'EARNED' : 'IN PROGRESS'}</strong></div>)}</div>
              </section>
            </div>
            <section className="surface-panel case-sheet-section learning-timeline">
              <SectionHeading title="What you learned" detail="Recorded from your weekly reports" />
              {weeklyReports.length ? <div className="case-report-list">{weeklyReports.map((item) => <article key={item.id}><div className="case-report-heading"><b>{item.week}</b><span>{formatDate(item.created_at.slice(0, 10))}</span></div><p><strong>Accomplished</strong>{item.accomplished}</p><p><strong>Learned</strong>{item.learned}</p>{item.blockers && <p><strong>Blockers</strong>{item.blockers}</p>}{item.next_goals && <p><strong>Next goals</strong>{item.next_goals}</p>}</article>)}</div> : <EmptyPanel title="No learning activities yet" detail="Submit your first weekly report to record your progress, learning, and goals." />}
            </section>
          </section>
        )}
      </main>
    </div>
  );
}

function ClipboardIcon({ size = 17, strokeWidth = 1.8 }: { size?: number; strokeWidth?: number }) {
  return <FileText size={size} strokeWidth={strokeWidth} />;
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={'brand ' + (compact ? 'brand-compact' : '')}>
      <div className="brand-symbol"><span /><span /><span /></div>
      <div className="brand-wordmark">
        <b>InternTrack <span>AI</span></b>
        <small>POWERED BY PIXEL WEB SOLUTIONS</small>
      </div>
    </div>
  );
}

function initials(name: string) {
  return name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
}

function Overview({
  user,
  stats,
  tasks,
  progress,
  pendingReviews,
  internNames,
  onOpenTask,
  onNavigate,
}: {
  user: User;
  stats: any;
  tasks: Task[];
  progress: number;
  pendingReviews: ReviewRow[];
  internNames: Map<number, string>;
  onOpenTask: (task: Task) => void;
  onNavigate: (page: string) => void;
}) {
  const isLead = user.role === 'tl';
  const metricCards = isLead
    ? [
        { label: 'Assigned interns', value: internNames.size, icon: Users, note: 'In your team' },
        { label: 'Team assignments', value: stats.tasks_total || 0, icon: FileText, note: 'Across your interns' },
        { label: 'Awaiting review', value: pendingReviews.length, icon: MessageSquareText, note: 'Needs your attention' },
        { label: 'Average AI score', value: stats.ai_scored_submissions ? (stats.average_ai_score || 0) + '%' : '—', icon: Sparkles, note: 'Scored submissions only' },
      ]
    : [
        { label: 'Assigned tasks', value: stats.tasks_total || 0, icon: FileText, note: 'In your workspace' },
        { label: 'Completed', value: stats.tasks_completed || 0, icon: CheckCircle2, note: 'Reviewed by your lead' },
        { label: 'Pending', value: stats.tasks_pending || 0, icon: Clock3, note: 'In progress or review' },
        { label: 'AI score average', value: stats.ai_scored_submissions ? (stats.average_ai_score || 0) + '%' : '—', icon: Sparkles, note: 'Scored submissions only' },
      ];

  return (
    <section className="content-section">
      <div className="welcome-panel">
        <div className="welcome-copy">
          <div className="eyebrow light-eyebrow"><span className="eyebrow-line" /> {isLead ? 'PEOPLE & PROGRESS' : 'YOUR GROWTH JOURNEY'}</div>
          <h2>{isLead ? 'Lead with context,' : 'Make today'}<br /><span>{isLead ? 'support with purpose.' : 'count.'}</span></h2>
          <p>{isLead ? 'A clear view of your team’s work, milestones, and reviews.' : 'A clear view of your work, what comes next, and how you’re progressing.'}</p>
          <div className="welcome-meta"><span><span className="live-dot" /> Connected to your workspace</span><i>·</i><span>{tasks.length} live assignments</span></div>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="welcome-grid" />
          <div className="welcome-ring ring-large" />
          <div className="welcome-ring ring-small" />
          <div className="welcome-node"><Zap size={21} fill="currentColor" /></div>
          <div className="welcome-orbit-dot dot-a" />
          <div className="welcome-orbit-dot dot-b" />
          <div className="welcome-art-label">PIXEL <span>·</span> WORKSPACE</div>
        </div>
        <div className="welcome-corner">01 <span>—</span> 04</div>
      </div>

      <div className="metric-grid">
        {metricCards.map(({ label, value, icon: Icon, note }, index) => (
          <article className="metric-card" key={label}>
            <div className={'metric-icon metric-icon-' + index}><Icon size={17} strokeWidth={1.8} /></div>
            <div className="metric-label">{label}<span>{note}</span></div>
            <strong>{value}</strong>
          </article>
        ))}
      </div>

      <div className="overview-grid">
        <section className="surface-panel overview-tasks">
          <div className="panel-heading-row">
            <div><div className="panel-kicker"><Activity size={14} /> LIVE WORK</div><h2>{isLead ? 'Team assignments' : 'Your assignments'}</h2></div>
            <button className="subtle-link" onClick={() => onNavigate(isLead ? 'Tasks & reviews' : 'My tasks')}>View all <ArrowRight size={15} /></button>
          </div>
          <div className="progress-summary">
            <div className="progress-heading"><span>{isLead ? 'Team completion' : 'Your completion'}</span><b>{progress}%</b></div>
            <ProgressBar value={progress} />
          </div>
          <TaskList tasks={tasks.slice(0, 4)} onOpen={onOpenTask} internNames={internNames} />
        </section>

        <section className="surface-panel focus-panel">
          <div className="panel-kicker"><Target size={14} /> FOCUS POINT</div>
          <h2>{isLead ? 'Reviews move work forward.' : 'Small steps add up.'}</h2>
          <p>{isLead ? 'Review submissions with evidence, then add your official score and feedback.' : 'Open your next assignment, share what you’ve built, and use feedback to guide your next step.'}</p>
          <div className="focus-stat">
            <div className="focus-stat-icon">{isLead ? <MessageSquareText size={17} /> : <CheckCircle2 size={17} />}</div>
            <div><b>{isLead ? pendingReviews.length + ' submissions to review' : progress + '% task completion'}</b><span>{isLead ? 'From interns assigned to you' : 'Based on completed assignments'}</span></div>
            <ArrowUpRight size={16} />
          </div>
          <div className="focus-footer"><span>POWERED BY PIXEL</span><span>INTERNTRACK AI <i>·</i> 01</span></div>
        </section>
      </div>

      {isLead && pendingReviews.length > 0 && (
        <section className="surface-panel overview-review">
          <div className="panel-heading-row">
            <div><div className="panel-kicker"><MessageSquareText size={14} /> TEAM LEAD ACTION</div><h2>Ready for your review</h2></div>
            <button className="subtle-link" onClick={() => onNavigate('Review queue')}>Open queue <ArrowRight size={15} /></button>
          </div>
          {pendingReviews.slice(0, 3).map(({ task, submission: item }) => (
            <button className="review-row compact-review" key={item.id} onClick={() => onOpenTask(task)}>
              <div className="review-row-score">{item.accuracy_score == null ? '—' : Math.round(item.accuracy_score)}<small>AI</small></div>
              <div className="review-row-copy"><b>{task.title}</b><span>{internNames.get(task.intern_id) || 'Assigned intern'} <i>·</i> Attempt #{item.attempt}</span></div>
              <ChevronRight size={17} />
            </button>
          ))}
        </section>
      )}
    </section>
  );
}

function MetricCard({ icon, label, value, detail }: { icon: ReactNode; label: string; value: ReactNode; detail?: string }) {
  return <article className="metric-card"><div className="metric-icon">{icon}</div><div className="metric-label">{label}<span>{detail}</span></div><strong>{value}</strong></article>;
}

function SectionHeading({ title, detail }: { title: string; detail: string }) {
  return <div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> WORKSPACE</div><h2>{title}</h2><p>{detail}</p></div></div>;
}

function TaskList({
  tasks,
  onOpen,
  internNames,
  reviewRows = [],
}: {
  tasks: Task[];
  onOpen: (task: Task) => void;
  internNames?: Map<number, string>;
  reviewRows?: ReviewRow[];
}) {
  if (!tasks.length) {
    return <div className="empty-state"><div className="empty-icon"><FileText size={18} /></div><b>No tasks yet</b><span>Assignments will appear here when they’re ready.</span></div>;
  }
  return (
    <div className="task-list">
      {tasks.map((task) => {
        const taskRows = reviewRows.filter((row) => row.task.id === task.id);
        const reviewCount = taskRows.filter((row) => row.submission.status !== 'Approved' && row.submission.status !== 'Completed').length;
        return (
          <button className="task-row" key={task.id} onClick={() => onOpen(task)}>
            <div className="task-row-icon"><FileText size={17} /></div>
            <div className="task-row-content">
              <b>{task.title}</b>
              <span>{internNames?.get(task.intern_id) ? internNames.get(task.intern_id) + ' · ' : ''}{task.deadline ? 'Due ' + formatDate(task.deadline) : 'No deadline'} · {task.criteria?.length || 0} criteria</span>
            </div>
            {reviewCount > 0 && <span className="status-chip pending">{reviewCount} to review</span>}
            <span className={'status-chip ' + statusTone(task.status)}>{task.status}</span>
            <ChevronRight size={16} className="task-chevron" />
          </button>
        );
      })}
    </div>
  );
}

function TaskDetail({ task, internName }: { task: Task; internName?: string }) {
  return (
    <article className="surface-panel task-detail-panel">
      <div className="task-detail-meta">
        <span className="task-id">TASK / {String(task.id).padStart(3, '0')}</span>
        <span className={'status-chip ' + statusTone(task.status)}>{task.status}</span>
      </div>
      <h2>{task.title}</h2>
      {internName && <div className="assigned-to"><Users size={14} /> Assigned to {internName}</div>}
      <p className="task-description">{task.description}</p>
      <div className="task-detail-bottom">
        <div><div className="panel-kicker"><Target size={14} /> ACCEPTANCE CRITERIA</div>
          {task.criteria?.length ? <ul className="criteria-list">{task.criteria.map((criterion) => <li key={criterion}><span><CheckCircle2 size={14} /></span>{criterion}</li>)}</ul> : <p className="muted-copy">No criteria added to this task.</p>}
        </div>
        <div className="deadline-card"><CalendarDays size={16} /><span>DEADLINE</span><b>{task.deadline ? formatDate(task.deadline) : 'Not specified'}</b></div>
      </div>
    </article>
  );
}

function Evaluation({ result }: { result: EvaluationResult }) {
  const feedback = result.feedback || {};
  return (
    <section className="surface-panel evaluation-panel">
      <div className="panel-kicker"><Sparkles size={14} /> AI EVALUATION</div>
      <div className="evaluation-heading">
        <div><h2>Evaluation evidence</h2><p>Attempt #{result.attempt} <i>·</i> {result.provider === 'gemini' ? 'Gemini review' : result.provider === 'claude' ? 'Claude review' : result.provider === 'unavailable' ? 'AI review unavailable' : 'Legacy local score'}{result.model_id ? ' · ' + result.model_id : ''}</p></div>
        <div className="score-badge"><strong>{result.accuracy_score == null ? '—' : Math.round(result.accuracy_score)}</strong><span>{result.accuracy_score == null ? 'UNSCORED' : '/ 100'}</span></div>
      </div>
      {result.provider === 'unavailable' ? (
        <div className="prototype-note"><Zap size={15} /><span>{feedback.evaluation_error || 'The submission was saved without an AI score. Automated code execution was not performed.'}</span></div>
      ) : result.provider !== 'gemini' && result.provider !== 'claude' ? (
        <div className="prototype-note"><Zap size={15} /><span>This is a legacy local text-matching score, not a semantic AI review or code execution result.</span></div>
      ) : null}
      {(result.provider === 'gemini' || result.provider === 'claude') && (
        <div className="prototype-note"><Zap size={15} /><span>Automated code execution was not performed. Scores reflect {result.provider === 'gemini' ? 'Gemini’s' : 'Claude’s'} review of the submitted evidence only.</span></div>
      )}
      <div className="evaluation-stats">
        <div><span>AI score</span><b>{result.accuracy_score == null ? 'Not scored' : Math.round(result.accuracy_score) + '%'}</b></div>
        <div><span>Automated tests</span><b>Not run</b></div>
        <div><span>Confidence</span><b className="capitalize">{result.confidence || 'Not provided'}</b></div>
      </div>
      <div className="evaluation-divider" />
      <div className="criteria-heading"><h3>Criterion evidence</h3><span>{result.criteria_results?.length || 0} checks</span></div>
      {result.criteria_results?.length ? (
        <div className="evaluation-criteria">
          {result.criteria_results.map((item, index) => (
            <div className="evaluation-criterion" key={index}>
              <span className={'criterion-mark ' + (item.status === 'met' ? 'met' : item.status === 'partial' ? 'partial' : 'missing')}>
                {item.status === 'met' ? <CheckCircle2 size={15} /> : item.status === 'partial' ? <Clock3 size={15} /> : <X size={15} />}
              </span>
              <div><b>{item.criterion}</b><span>{item.evidence || item.reason || 'No evidence details returned.'}</span></div>
              <strong>{item.score}%</strong>
            </div>
          ))}
        </div>
      ) : <p className="muted-copy">No criterion-level evidence was returned.</p>}
      {(feedback.missing_requirements?.length || feedback.technical_issues?.length) ? (
        <div className="evaluation-findings">
          {!!feedback.missing_requirements?.length && <div><h3>Missing requirements</h3>{feedback.missing_requirements.map((item, index) => <p key={'missing-' + index}>− {item}</p>)}</div>}
          {!!feedback.technical_issues?.length && <div><h3>Technical issues</h3>{feedback.technical_issues.map((item, index) => <p key={'issue-' + index}>! {item}</p>)}</div>}
        </div>
      ) : null}
      <div className="feedback-columns">
        <div><h3>What went well</h3>{(feedback.strengths || []).length ? feedback.strengths?.map((item, index) => <p key={index}>+ {item}</p>) : <p className="muted-copy">No strengths recorded.</p>}</div>
        <div><h3>Next improvements</h3>{(feedback.improvements || []).length ? feedback.improvements?.map((item, index) => <p key={index}>→ {item}</p>) : <p className="muted-copy">No suggestions recorded.</p>}</div>
      </div>
      {feedback.summary && <div className="evaluation-summary">{feedback.summary}</div>}
      <div className="evaluation-status"><span className={'status-chip ' + statusTone(result.status)}>{result.status}</span><span>Submitted {relativeDate(result.created_at)}</span></div>
    </section>
  );
}

function SubmissionEvidence({ result }: { result: EvaluationResult | null }) {
  if (!result) return <EmptyPanel title="Submission content pending" detail="The intern’s submitted explanation or source code will appear here." />;
  return (
    <section className="surface-panel evidence-panel">
      <div className="panel-kicker"><Code2 size={14} /> SUBMITTED WORK</div>
      <h2>{result.file_name || 'Written submission'}</h2>
      {result.content ? <pre>{result.content}</pre> : <p className="muted-copy">This submission has no readable text content.</p>}
    </section>
  );
}

function SubmissionTimeline({ history }: { history: EvaluationResult[] }) {
  if (!history.length) return null;
  return (
    <section className="surface-panel timeline-panel">
      <div className="panel-kicker"><Clock3 size={14} /> ATTEMPT HISTORY</div>
      <div className="timeline-list">
        {history.map((item) => (
          <div className="timeline-item" key={item.id}>
            <span className="timeline-dot" />
            <div><b>Attempt #{item.attempt}</b><span>{relativeDate(item.created_at)} <i>·</i> {item.status}</span></div>
            <strong>{item.accuracy_score == null ? '—' : Math.round(item.accuracy_score) + '%'}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function EvaluationPlaceholder() {
  return (
    <section className="surface-panel evaluation-placeholder">
      <div className="placeholder-icon"><Sparkles size={19} /></div>
      <h3>Evaluation will appear here</h3>
      <p>When the intern submits their work, the criterion evidence and AI review will be available for you.</p>
      <div className="placeholder-foot"><span>AI SCORE</span><span>AWAITING SUBMISSION</span></div>
    </section>
  );
}

function EmptyPanel({ title, detail }: { title: string; detail: string }) {
  return <div className="surface-panel empty-panel"><div className="empty-icon"><FileText size={18} /></div><h3>{title}</h3><p>{detail}</p></div>;
}

function ProgressBar({ value }: { value: number }) {
  return <div className="progress-track"><div className="progress-fill" style={{ width: Math.min(100, Math.max(0, value)) + '%' }} /></div>;
}

function formatDate(value: string) {
  const date = new Date(value + (value.length === 10 ? 'T12:00:00' : ''));
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date);
}

function taskDaysLate(deadline: string, submittedAt: string) {
  if (!deadline || !submittedAt) return 0;
  const due = new Date(deadline.slice(0, 10) + 'T23:59:59').getTime();
  const submitted = new Date(submittedAt).getTime();
  if (Number.isNaN(due) || Number.isNaN(submitted) || submitted <= due) return 0;
  return Math.ceil((submitted - due) / 86400000);
}

function relativeDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return days + ' days ago';
  return formatDate(value.slice(0, 10));
}

function statusTone(status: string) {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'completed' || normalized === 'approved') return 'complete';
  if (normalized.includes('review') || normalized === 'submitted') return 'pending';
  return 'active';
}

