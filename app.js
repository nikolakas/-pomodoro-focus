/* ============================================
   POMODORO FOCUS APP LOGIC
   FIXED: duplicate showToast/showSessionRecap removed,
          intention modal btn-start-intention wired,
          visibilitychange uses getActiveSceneKeys(),
          showSessionRecap signature unified
   ============================================ */

const app = {
    state: {
        timer: null,
        mode: 'work',
        timeLeft: 0,
        settings: {
            work: 25, short: 5, long: 15,
            rounds: 4, dailyGoal: 8,
            sound: 'bell', theme: 'normal',
            wallpaper: 'default', accent: 'coral',
            saber: 'blue', swMusic: true, autoStart: false, catGame: true, uiSounds: true, albumColors: true, fiveMinChime: true
        },
        currentRound: 1,
        sessionsToday: 0,
        totalSessions: 0,
        xp: 0,
        level: 1,
        isRunning: false,
        ambientVolume: 50,
        saberColors: {
            blue: '#4fc3f7', green: '#66bb6a',
            red: '#ef5350', purple: '#ab47bc', yellow: '#ffca28'
        },
        accents: {
            coral: '#ff6b6b', cyan: '#4ecdc4',
            violet: '#a78bfa', amber: '#fbbf24', sky: '#38bdf8'
        },
		sessionLabels: {
    work:     { name: 'Deep Work',  color: '#a78bfa' },
    study:    { name: 'Study',      color: '#38bdf8' },
    creative: { name: 'Creative',   color: '#fb923c' },
    admin:    { name: 'Admin',      color: '#94a3b8' },
    other:    { name: 'Other',      color: '#4ecdc4' }
},
        history: [],
        breathingState: { active: false, interval: null, phase: 0 },
        hyperspaceActive: false,
        modeTimers: { work: null, shortBreak: null, longBreak: null },
        timeAdjustment: 0,
        adjustedTotal: null,
       sceneVolumes: {},
      currentIntention: null,
currentSubtasks: [],
        activeNoteFilter: null,
        resetPending: false,
        resetPendingTimer: null
    },

    elements: {},

    // ===================================
    // INITIALIZATION
    // ===================================
    init() {
        this.cacheDOM();
        this.loadSettings();
        this.loadStats();
        this.loadCustomWallpapers();
        this.updateTheme();
        this.bindEvents();
        this.bindSteppers();
		this.initCafeRadio();
		this.initSoundscapes();
		this.initSpotify();
        this.renderStats();
        this.renderNotes();
        this.renderHeatmap();
        this.renderInsights();

        this.setMode('work');
        this.updateSessionCounter();
        this.updateLogo();

        setInterval(() => this.rotateQuote(), 60000);
        this.rotateQuote();
        setInterval(() => this.checkBouzoukiaHours(), 300000); // re-check every 5 min
	setTimeout(() => this.initOnboarding(), 800);

this.restoreSessionState();
this._pendingInvite = this._parseInviteParam();
if (window.firebaseAuth) { this.initFirebase(); } else { window.addEventListener('firebase-ready', () => this.initFirebase(), { once: true }); }
this._watchFirebaseLoad();
requestAnimationFrame(() => document.body.classList.remove('is-booting'));
    },

    // If the Firebase SDK can't load (offline, CDN blocked, ad-blocker), the Sign in
    // button would otherwise be dead. Say so instead.
    _watchFirebaseLoad() {
        const btn = document.getElementById('btn-auth');
        if (!btn || window.firebaseAuth) return;
        const onEarlyClick = () => this.showToast('Connecting…', 'Sign-in is still loading — try again in a second.', '⏳');
        btn.addEventListener('click', onEarlyClick);
        const done = () => btn.removeEventListener('click', onEarlyClick);
        window.addEventListener('firebase-ready', done, { once: true });
        setTimeout(() => {
            if (window.firebaseAuth) return;
            done();
            btn.textContent = 'Offline';
            btn.title = 'Sign-in unavailable — check your connection or ad-blocker';
            btn.addEventListener('click', () => this.showToast('Sign-in unavailable', 'Could not reach Firebase. Check your connection or ad-blocker, then reload.', '⚠️'));
        }, 10000);
    },

    // Read & strip a ?add=<username> invite link so it isn't re-applied on refresh.
    _parseInviteParam() {
        try {
            const params = new URLSearchParams(location.search);
            const add = params.get('add');
            if (!add) return null;
            window.history.replaceState({}, '', location.origin + location.pathname);
            return this.normalizeUsername(add);
        } catch (e) { return null; }
    },

async initFirebase() {
    if (
        !window.firebaseAuth || !window.firebaseDb ||
        !window.firestoreDoc || !window.firestoreOnSnapshot ||
        !window.onAuthStateChanged || !window.signOutFb
    ) return;

    if (this.authStateUnsub) this.authStateUnsub();

    // ── DOM refs ──────────────────────────────────────────────────
    const btnAuth       = document.getElementById('btn-auth');
    const authName      = document.getElementById('auth-name');
    const authAvatar    = document.getElementById('auth-avatar');
    const authBarEl     = document.getElementById('auth-bar');
    const signoutFooter = document.getElementById('btn-signout-footer');
    const modal         = document.getElementById('auth-modal');
    const modalClose    = document.getElementById('auth-modal-close');
    const mainView      = document.getElementById('auth-main-view');
    const resetView     = document.getElementById('auth-reset-view');
    const form          = document.getElementById('auth-form');
    const emailInput    = document.getElementById('auth-input-email');
    const passInput     = document.getElementById('auth-input-password');
    const nameInput     = document.getElementById('auth-input-name');
    const nameRow       = document.getElementById('auth-name-row');
    const errorEl       = document.getElementById('auth-error');
    const submitBtn     = document.getElementById('auth-submit');
    const authTabs      = document.querySelectorAll('.auth-tab');
    const forgotLink    = document.getElementById('auth-forgot-link');
    const googleBtn     = document.getElementById('auth-google-btn');
    const googleError   = document.getElementById('auth-google-error');
    const resetBack     = document.getElementById('auth-reset-back');
    const resetEmailIn  = document.getElementById('auth-reset-email');
    const resetSubmit   = document.getElementById('auth-reset-submit');
    const resetError    = document.getElementById('auth-reset-error');
    const resetSuccess  = document.getElementById('auth-reset-success');

    let authMode = 'signin';

    const AUTH_ERRORS = {
        'auth/email-already-in-use':   'That email is already registered — sign in instead.',
        'auth/invalid-email':           'Please enter a valid email address.',
        'auth/weak-password':           'Password must be at least 6 characters.',
        'auth/user-not-found':          'No account with that email — create one instead.',
        'auth/wrong-password':          'Incorrect password.',
        'auth/invalid-credential':      'Email or password is incorrect.',
        'auth/too-many-requests':       'Too many attempts. Please wait and try again.',
        'auth/popup-closed-by-user':    'Sign-in cancelled.',
        'auth/cancelled-popup-request': 'Sign-in cancelled.',
        'auth/network-request-failed':  'Network error. Check your connection.',
        'auth/unauthorized-domain':     'This domain is not authorised for Google sign-in. Use email/password instead.',
        'auth/invalid-login-credentials': 'Email or password is incorrect.',
        'auth/missing-password':        'Please enter your password.',
        'auth/missing-email':           'Please enter your email.',
        'auth/user-disabled':           'This account has been disabled.',
        // Console-side misconfiguration — say so plainly instead of a generic failure.
        'auth/operation-not-allowed':   'Email sign-in is turned off for this app (enable Email/Password in the Firebase console).',
        'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'Firebase API key rejected — check the project config.',
        'auth/internal-error':          'Firebase had an internal error. Try again in a moment.',
    };
    // Unknown codes still name the code, so a real problem is never hidden behind "something went wrong".
    const authMessage = (err, fallback) => {
        console.error('[auth]', err?.code, err?.message);
        return AUTH_ERRORS[err?.code] || `${fallback} (${err?.code || 'unknown error'})`;
    };

    // ── Modal open/close ──────────────────────────────────────────
    const showMain = () => {
        if (mainView) mainView.style.display = '';
        if (resetView) resetView.style.display = 'none';
        if (resetSuccess) resetSuccess.style.display = 'none';
        if (resetError) resetError.style.display = 'none';
    };
    const openModal = () => {
        if (!modal) return;
        modal.style.display = 'flex';
        showMain();
        emailInput?.focus();
    };
    const closeModal = () => {
        if (!modal) return;
        modal.style.display = 'none';
        if (errorEl) errorEl.style.display = 'none';
        if (googleError) googleError.style.display = 'none';
        if (form) form.reset();
        showMain();
    };

    if (modalClose) modalClose.addEventListener('click', closeModal);
    if (modal) modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
    if (btnAuth) btnAuth.addEventListener('click', openModal);

    // ── Tab switching ─────────────────────────────────────────────
    authTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            authMode = tab.dataset.authTab;
            authTabs.forEach(t => t.classList.toggle('active', t === tab));
            if (nameRow) nameRow.style.display = authMode === 'signup' ? '' : 'none';
            if (forgotLink) forgotLink.style.display = authMode === 'signup' ? 'none' : '';
            if (submitBtn) submitBtn.textContent = authMode === 'signup' ? 'Create Account' : 'Sign In';
            if (passInput) passInput.setAttribute('autocomplete', authMode === 'signup' ? 'new-password' : 'current-password');
            if (errorEl) errorEl.style.display = 'none';
        });
    });

    // ── Email / Password submit ───────────────────────────────────
    if (form) {
        form.addEventListener('submit', async e => {
            e.preventDefault();
            const email = emailInput?.value.trim();
            const pass  = passInput?.value;
            const name  = nameInput?.value.trim();
            if (!email || !pass) {
                if (errorEl) {
                    errorEl.textContent = !email ? 'Please enter your email.' : 'Please enter your password.';
                    errorEl.style.display = 'block';
                }
                return;
            }

            if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = '...'; }
            if (errorEl) errorEl.style.display = 'none';

            try {
                if (authMode === 'signup') {
                    const cred = await window.createUserWithEmailAndPassword(window.firebaseAuth, email, pass);
                    if (name && window.updateProfile) {
                        await window.updateProfile(cred.user, { displayName: name });
                    }
                } else {
                    await window.signInWithEmailAndPassword(window.firebaseAuth, email, pass);
                }
                closeModal();
            } catch (err) {
                if (errorEl) {
                    errorEl.textContent = authMessage(err, 'Sign-in failed.');
                    errorEl.style.display = 'block';
                }
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = authMode === 'signup' ? 'Create Account' : 'Sign In';
                }
            }
        });
    }

    // ── Google Sign-In ────────────────────────────────────────────
    if (googleBtn) {
        googleBtn.addEventListener('click', async () => {
            if (!window.GoogleAuthProvider) return;
            if (googleError) googleError.style.display = 'none';
            const provider = new window.GoogleAuthProvider();
            googleBtn.disabled = true;
            try {
                const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
                if (isMobile && window.signInWithRedirect) {
                    // Popups are blocked on mobile browsers — always use redirect flow
                    await window.signInWithRedirect(window.firebaseAuth, provider);
                    return; // page will reload; result handled below
                }
                await window.signInWithPopup(window.firebaseAuth, provider);
                closeModal();
            } catch (err) {
                if (err.code === 'auth/popup-blocked' && window.signInWithRedirect) {
                    await window.signInWithRedirect(window.firebaseAuth, provider);
                } else if (err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request') {
                    const msg = authMessage(err, 'Google sign-in failed.');
                    if (googleError) { googleError.textContent = msg; googleError.style.display = 'block'; }
                    else if (errorEl) { errorEl.textContent = msg; errorEl.style.display = 'block'; }
                }
            } finally {
                googleBtn.disabled = false;
            }
        });
    }

    // Handle redirect result — fires on every page load after Google redirect
    if (window.getRedirectResult && window.firebaseAuth) {
        window.getRedirectResult(window.firebaseAuth)
            .then(result => { if (result?.user) closeModal(); })
            .catch(err => {
                if (err?.code && err.code !== 'auth/no-current-user') {
                    this.showToast('Sign-in failed', authMessage(err, 'Google sign-in failed.'), '⚠️');
                }
            });
    }

    // ── Forgot Password ───────────────────────────────────────────
    if (forgotLink) {
        forgotLink.addEventListener('click', () => {
            if (mainView) mainView.style.display = 'none';
            if (resetView) resetView.style.display = '';
            if (resetEmailIn && emailInput?.value) resetEmailIn.value = emailInput.value;
            resetEmailIn?.focus();
        });
    }

    if (resetBack) {
        resetBack.addEventListener('click', () => {
            showMain();
        });
    }

    if (resetSubmit && window.sendPasswordResetEmail) {
        resetSubmit.addEventListener('click', async () => {
            const email = resetEmailIn?.value.trim();
            if (!email) return;
            if (resetError) resetError.style.display = 'none';
            if (resetSuccess) resetSuccess.style.display = 'none';
            resetSubmit.disabled = true;
            resetSubmit.textContent = 'Sending...';
            try {
                await window.sendPasswordResetEmail(window.firebaseAuth, email);
                if (resetSuccess) resetSuccess.style.display = 'block';
                if (resetEmailIn) resetEmailIn.value = '';
            } catch (err) {
                if (resetError) {
                    resetError.textContent = authMessage(err, 'Could not send reset email.');
                    resetError.style.display = 'block';
                }
            } finally {
                resetSubmit.disabled = false;
                resetSubmit.textContent = 'Send Reset Email';
            }
        });
    }

    // ── Auth state listener ───────────────────────────────────────
    this.authStateUnsub = window.onAuthStateChanged(window.firebaseAuth, async (user) => {
        if (user) {
            if (authBarEl) authBarEl.classList.add('signed-in');
            if (signoutFooter) {
                signoutFooter.style.display = 'flex';
                signoutFooter.onclick = () => window.signOutFb(window.firebaseAuth);
            }
            const displayName = user.displayName?.split(' ')[0] || user.email?.split('@')[0] || '';
            if (authName) authName.textContent = displayName;
            if (authAvatar) {
                if (user.photoURL) {
                    authAvatar.src = user.photoURL;
                    authAvatar.style.display = 'block';
                } else {
                    authAvatar.style.display = 'none';
                }
            }

            try {
                await this.loadFromFirestore(user.uid);
            } catch (err) {
                console.error('[sync] initial load failed', err);
                this.showToast('Signed in, but sync failed', err?.code === 'permission-denied'
                    ? 'Firestore rules blocked the read — publish firestore.rules.'
                    : 'Your progress is saved locally and will sync later.', '⚠️');
            }

            if (this.userUnsub) this.userUnsub();
            const ref = window.firestoreDoc(window.firebaseDb, 'users', user.uid);
            this.userUnsub = window.firestoreOnSnapshot(ref, (snap) => {
                if (!snap.exists()) return;
                // Skip snapshots from our own pending writes — stats already
                // updated locally. Only process server-confirmed remote changes
                // (e.g. another device completing a session).
                if (snap.metadata.hasPendingWrites) return;
                const remote = snap.data();
                // Only sync stats — never override settings from the snapshot.
                // Settings are synced once at login (loadFromFirestore) and
                // managed locally after that, so they never flicker or revert.
                this.state.history = remote.history || [];
                this.state.xp = remote.xp || 0;
                this.state.level = remote.level || 1;
                this.state.sessionsToday = remote.sessionsToday || 0;
                this.state.totalSessions = remote.totalSessions || 0;
                this.saveStats();
                this.renderStats();
                this.renderHeatmap();
                this.renderInsights();
            });

            this.initSocial(user);
        } else {
            if (authBarEl) authBarEl.classList.remove('signed-in');
            if (signoutFooter) signoutFooter.style.display = 'none';
            if (authName) authName.textContent = '';
            if (authAvatar) { authAvatar.src = ''; authAvatar.style.display = 'none'; }
            if (this.userUnsub) { this.userUnsub(); this.userUnsub = null; }
            this.state.username = null;
            this.loadSocial();
        }
    });
},
async saveToFirestore(uid) {
    if (!uid) return;
    const ref = window.firestoreDoc(window.firebaseDb, 'users', uid);
    await window.firestoreSetDoc(ref, {
        history: this.state.history || [],
        xp: this.state.xp || 0,
        level: this.state.level || 1,
        sessionsToday: this.state.sessionsToday || 0,
        totalSessions: this.state.totalSessions || 0,
        settings: this.state.settings || {},
        lastSaved: new Date().toISOString()
    });
},

async loadFromFirestore(uid) {
    if (!uid) return;
    const ref = window.firestoreDoc(window.firebaseDb, 'users', uid);
    const snap = await window.firestoreGetDoc(ref);
    const remote = snap.exists() ? snap.data() : {};

    const localHistory = JSON.parse(localStorage.getItem('pomodoro_history') || '[]');
    const localToday = parseInt(localStorage.getItem('pomodoro_today') || '0', 10);
    const localTotal = parseInt(localStorage.getItem('pomodoro_total') || '0', 10);
    const localXp = parseInt(localStorage.getItem('pomodoro_xp') || '0', 10);

    const mergedHistory = [...new Map(
        [...(remote.history || []), ...localHistory].map(s => [s.date, s])
    ).values()].sort((a, b) => new Date(a.date) - new Date(b.date));

    const merged = {
        history: mergedHistory,
        xp: Math.max(remote.xp || 0, localXp),
        level: Math.max(remote.level || 1, this.state.level || 1),
        sessionsToday: Math.max(remote.sessionsToday || 0, localToday),
        totalSessions: Math.max(remote.totalSessions || 0, localTotal),
        // Local settings win — the user's most recent choice (already in
        // this.state.settings from loadSettings()) takes priority over remote.
        settings: { ...(remote.settings || {}), ...this.state.settings },
        lastSynced: new Date().toISOString()
    };

    await window.firestoreSetDoc(ref, merged);

    this.state.history = merged.history;
    this.state.xp = merged.xp;
    this.state.level = merged.level;
    this.state.sessionsToday = merged.sessionsToday;
    this.state.totalSessions = merged.totalSessions;
    this.state.settings = merged.settings;

    this.saveStats();
    this.saveSettings();
    this.updateTheme();
    this.renderStats();
    this.renderNotes();
    this.renderHeatmap();
    this.renderInsights();
},

    // ===================================
    // SOCIAL: friends + leaderboards
    // ===================================
    // Data model (Firestore):
    //   social/{uid}          = { username }                  (owner-only; the handle you picked)
    //   usernames/{username}  = { uid }                        (authed-readable lookup; lowercase, unique)
    //   leaderboard/{uid}     = { name, username, totalHours, level, daily:{YYYY-MM-DD:hrs}, updatedAt }
    //   friendships/{pair}    = { users: [uidA, uidB] }         (pair = sorted uids joined by '_')
    // Friendship is MUTUAL: one doc per pair, created by either side, readable by both.
    SOCIAL_HOURS_PER_LEVEL: 5,
    USERNAME_RE: /^[a-z0-9_]{3,20}$/,

    _friendshipId(a, b) {
        return [a, b].sort().join('_');
    },

    escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },

    localDayKey(d) {
        const dt = (d instanceof Date) ? d : new Date(d);
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    },

    // Map of last 14 local day-keys -> focus hours (from session history)
    computeDailyHoursMap() {
        const map = {};
        const cutoff = Date.now() - 14 * 86400000;
        for (const s of (this.state.history || [])) {
            if (s.type !== 'focus' || !s.date) continue;
            const t = new Date(s.date).getTime();
            if (isNaN(t) || t < cutoff) continue;
            const key = this.localDayKey(s.date);
            map[key] = (map[key] || 0) + (Number(s.duration) || 0) / 60;
        }
        for (const k of Object.keys(map)) map[k] = Math.round(map[k] * 100) / 100;
        return map;
    },

    computeTotalFocusHours() {
        const mins = (this.state.history || [])
            .filter(s => s.type === 'focus')
            .reduce((sum, s) => sum + (Number(s.duration) || 0), 0);
        return Math.round((mins / 60) * 100) / 100;
    },

    levelFromHours(hours) {
        return Math.floor((Number(hours) || 0) / this.SOCIAL_HOURS_PER_LEVEL) + 1;
    },

    normalizeUsername(s) {
        return String(s || '').trim().toLowerCase().replace(/^@+/, '');
    },

    async _getSocialDoc(uid) {
        const ref = window.firestoreDoc(window.firebaseDb, 'social', uid);
        const snap = await window.firestoreGetDoc(ref);
        if (!snap.exists()) {
            await window.firestoreSetDoc(ref, { username: null });
            return { ref, data: { username: null } };
        }
        return { ref, data: snap.data() };
    },

    async loadUsername(uid) {
        const { data } = await this._getSocialDoc(uid);
        this.state.username = data.username || null;
        return this.state.username;
    },

    // Claim or change a username. Returns { ok, error }.
    async setUsername(uid, desired) {
        const name = this.normalizeUsername(desired);
        if (!this.USERNAME_RE.test(name)) {
            const len = name.length;
            const msg = len < 3 ? 'Too short — minimum 3 characters.'
                      : len > 20 ? 'Too long — maximum 20 characters.'
                      : 'Only letters, numbers, and _ allowed.';
            return { ok: false, error: msg };
        }
        const current = this.state.username;
        if (name === current) return { ok: true };
        const newRef = window.firestoreDoc(window.firebaseDb, 'usernames', name);
        let existing;
        try {
            existing = await window.firestoreGetDoc(newRef);
        } catch (e) {
            // Firestore rules may not be published yet — tell the user clearly
            const isPerms = e?.code === 'permission-denied';
            throw new Error(isPerms
                ? 'Permission denied — Firestore rules may not be published yet.'
                : 'Could not reach the database. Check your connection.');
        }
        if (existing.exists()) {
            if (existing.data().uid !== uid) return { ok: false, error: 'That username is already taken.' };
        } else {
            await window.firestoreSetDoc(newRef, { uid });
        }
        this.state.username = name;
        const writes = [
            window.firestoreSetDoc(window.firestoreDoc(window.firebaseDb, 'social', uid), { username: name }),
            this.publishLeaderboard(uid)
        ];
        if (current && current !== name) {
            writes.push(window.firestoreDeleteDoc(window.firestoreDoc(window.firebaseDb, 'usernames', current)).catch(() => {}));
        }
        await Promise.all(writes);
        return { ok: true };
    },

    async publishLeaderboard(uid) {
        if (!uid || !window.firebaseDb) return;
        const user = window.firebaseAuth?.currentUser;
        const name = user?.displayName?.split(' ')[0] || user?.email?.split('@')[0] || 'Anonymous';
        const totalHours = this.computeTotalFocusHours();
        const ref = window.firestoreDoc(window.firebaseDb, 'leaderboard', uid);
        try {
            await window.firestoreSetDoc(ref, {
                name,
                username: this.state.username || null,
                totalHours,
                level: this.levelFromHours(totalHours),
                daily: this.computeDailyHoursMap(),
                updatedAt: new Date().toISOString()
            }, { merge: true }); // merge: keeps the study-room `live` field
        } catch (e) { /* offline / rules — non-fatal */ }
    },

    async initSocial(user) {
        if (!user) return;
        try {
            await this.loadUsername(user.uid);
            // Auto-assign a username if the user has none — makes them findable immediately.
            if (!this.state.username) await this._autoAssignUsername(user);
            await this.publishLeaderboard(user.uid);
        } catch (e) { /* non-fatal */ }
        this.renderUsername();
        this.listenForFriendRequests(user);
        // Consume an invite that arrived via a shared ?add= link.
        if (this._pendingInvite) {
            const handle = this._pendingInvite;
            this._pendingInvite = null;
            this.switchTab('friends');
            await this.addFriendByUsername(handle);
        }
    },

    // Derive a username from email / display name and claim it automatically.
    async _autoAssignUsername(user) {
        if (!window.firebaseDb) return;
        const raw = ((user.displayName || user.email || '').split('@')[0])
            .toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 15);
        const base = raw.length >= 3 ? raw : 'user' + Date.now().toString().slice(-4);
        for (let i = 0; i <= 9; i++) {
            const candidate = i === 0 ? base : `${base.slice(0, 14)}${i}`;
            if (!this.USERNAME_RE.test(candidate)) continue;
            try {
                const snap = await window.firestoreGetDoc(window.firestoreDoc(window.firebaseDb, 'usernames', candidate));
                if (!snap.exists()) {
                    const result = await this.setUsername(user.uid, candidate);
                    if (result.ok) {
                        this.showToast(`Your username is @${candidate}`, 'Friends can now find and add you!', '✓');
                        return;
                    }
                } else if (snap.data()?.uid === user.uid) {
                    this.state.username = candidate;
                    this.renderUsername();
                    return;
                }
            } catch (e) { break; }
        }
    },

    renderUsername() {
        const el = document.getElementById('my-username');
        if (el) el.textContent = this.state.username ? '@' + this.state.username : 'not set yet';
        const input = document.getElementById('username-input');
        if (input && document.activeElement !== input) input.value = this.state.username || '';
        const linkRow = document.getElementById('invite-link-row');
        if (linkRow) linkRow.style.display = this.state.username ? '' : 'none';
    },

    inviteLink() {
        if (!this.state.username) return '';
        return `${location.origin}${location.pathname}?add=${this.state.username}`;
    },

    _setFriendStatus(id, msg, ok) {
        const status = document.getElementById(id);
        if (status) { status.textContent = msg; status.className = 'friends-status' + (ok ? ' ok' : ' err'); }
    },

    async saveUsername() {
        const user = window.firebaseAuth?.currentUser;
        if (!user) { this._setFriendStatus('username-status', 'Sign in first.', false); return; }
        const input = document.getElementById('username-input');
        const btn = document.getElementById('save-username-btn');

        // Show saving state
        if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
        this._setFriendStatus('username-status', '', true);

        let res;
        try {
            res = await this.setUsername(user.uid, input?.value || '');
        } catch (e) {
            res = { ok: false, error: 'Could not save — check your connection and try again.' };
        }

        if (btn) { btn.disabled = false; btn.textContent = 'Save'; }

        if (res.ok) {
            this._setFriendStatus('username-status', '✓ Username saved!', true);
            this.renderUsername();
        } else {
            this._setFriendStatus('username-status', res.error, false);
        }
    },

    addFriendFromInput() {
        const input = document.getElementById('add-friend-input');
        this.addFriendByUsername(input?.value || '');
    },

    async addFriendByUsername(rawName) {
        const user = window.firebaseAuth?.currentUser;
        if (!user) { this._setFriendStatus('add-friend-status', 'Sign in first.', false); return; }
        const name = this.normalizeUsername(rawName);
        if (!this.USERNAME_RE.test(name)) { this._setFriendStatus('add-friend-status', 'Enter a valid username.', false); return; }
        if (name === this.state.username) { this._setFriendStatus('add-friend-status', "That's your own username.", false); return; }
        try {
            const snap = await window.firestoreGetDoc(window.firestoreDoc(window.firebaseDb, 'usernames', name));
            if (!snap.exists()) { this._setFriendStatus('add-friend-status', `No user @${name} found.`, false); return; }
            const friendUid = snap.data().uid;
            if (friendUid === user.uid) { this._setFriendStatus('add-friend-status', "That's you.", false); return; }

            // Already friends?
            const pairRef = window.firestoreDoc(window.firebaseDb, 'friendships', this._friendshipId(user.uid, friendUid));
            const existing = await window.firestoreGetDoc(pairRef);
            if (existing.exists()) { this._setFriendStatus('add-friend-status', `Already friends with @${name}.`, true); return; }

            // Did they already send ME a request? → auto-accept = instant friendship.
            const theirReqRef = window.firestoreDoc(window.firebaseDb, 'friendRequests', `${friendUid}_${user.uid}`);
            const theirReq = await window.firestoreGetDoc(theirReqRef);
            if (theirReq.exists()) {
                await this.acceptFriendRequest(friendUid);
                this._setFriendStatus('add-friend-status', `Matched! You and @${name} are now friends 🎉`, true);
                return;
            }

            // Already sent them a request?
            const myReqRef = window.firestoreDoc(window.firebaseDb, 'friendRequests', `${user.uid}_${friendUid}`);
            const myReq = await window.firestoreGetDoc(myReqRef);
            if (myReq.exists()) { this._setFriendStatus('add-friend-status', `Request already sent to @${name}.`, true); return; }

            // Send a friend request — the other user will accept/decline.
            await window.firestoreSetDoc(myReqRef, {
                from: user.uid,
                to: friendUid,
                fromUsername: this.state.username || null,
                fromName: user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'Someone',
                toUsername: name,
                sentAt: new Date().toISOString()
            });

            const input = document.getElementById('add-friend-input');
            if (input) input.value = '';
            const results = document.getElementById('friend-search-results');
            if (results) results.innerHTML = '';
            this._setFriendStatus('add-friend-status', `Friend request sent to @${name}! 📨`, true);
        } catch (e) {
            this._setFriendStatus('add-friend-status', 'Could not send request. Try again.', false);
        }
    },

    async searchUsers(prefixRaw) {
        const results = document.getElementById('friend-search-results');
        if (!results) return;
        const prefix = this.normalizeUsername(prefixRaw);
        if (prefix.length < 2) { results.innerHTML = ''; return; }
        const user = window.firebaseAuth?.currentUser;
        try {
            const snap = await window.firestoreGetDocs(window.firestoreCollection(window.firebaseDb, 'usernames'));
            const matches = [];
            snap.forEach(d => {
                const uid = d.data().uid;
                if (uid === user?.uid) return;
                if (d.id.startsWith(prefix)) matches.push(d.id);
            });
            matches.sort((a, b) => a.localeCompare(b));
            const top = matches.slice(0, 8);
            if (!top.length) { results.innerHTML = '<div class="friend-search-empty">No users found.</div>'; return; }
            results.innerHTML = top.map(u => `
                <button class="friend-search-item" type="button" data-username="${this.escapeHtml(u)}">
                    <span class="fsi-name">@${this.escapeHtml(u)}</span>
                    <span class="fsi-add">+ Add</span>
                </button>`).join('');
            results.querySelectorAll('.friend-search-item').forEach(btn =>
                btn.addEventListener('click', () => this.addFriendByUsername(btn.dataset.username)));
        } catch (e) {
            results.innerHTML = '';
        }
    },

    async removeFriend(friendUid) {
        const user = window.firebaseAuth?.currentUser;
        if (!user || !friendUid) return;
        try {
            await window.firestoreDeleteDoc(
                window.firestoreDoc(window.firebaseDb, 'friendships', this._friendshipId(user.uid, friendUid))
            );
            await this.loadSocial();
        } catch (e) { /* non-fatal */ }
    },

    renderFriendsList(friends) {
        const el = document.getElementById('friends-list');
        if (!el) return;
        if (!friends.length) {
            el.innerHTML = '<div class="friends-list-empty">No friends yet — add someone above.</div>';
            return;
        }
        el.innerHTML = friends.map(f => `
            <div class="friend-row">
                <span class="friend-row-name">${this.escapeHtml(f.name || 'Anonymous')}</span>
                ${f.username ? `<span class="friend-row-handle">@${this.escapeHtml(f.username)}</span>` : ''}
                <div class="friend-row-actions">
                    <button class="friend-msg-btn" type="button" data-uid="${this.escapeHtml(f.uid)}" data-username="${this.escapeHtml(f.username || '')}" title="Message">💬</button>
                    <button class="friend-remove-btn" type="button" data-uid="${this.escapeHtml(f.uid)}">Remove</button>
                </div>
            </div>`).join('');
        el.querySelectorAll('.friend-remove-btn').forEach(btn =>
            btn.addEventListener('click', () => this.removeFriend(btn.dataset.uid)));
        el.querySelectorAll('.friend-msg-btn').forEach(btn =>
            btn.addEventListener('click', () => this.openChat(btn.dataset.uid, btn.dataset.username)));
        if (window.StudyRoom) window.StudyRoom.watchFriends(friends.map(f => f.uid));
    },

    async loadSocial() {
        const user = window.firebaseAuth?.currentUser;
        const signedOut = document.getElementById('friends-signedout');
        const content = document.getElementById('friends-content');
        if (!user) {
            if (signedOut) signedOut.style.display = 'block';
            if (content) content.style.display = 'none';
            return;
        }
        if (signedOut) signedOut.style.display = 'none';
        if (content) content.style.display = 'block';

        // Instant paint from last-known cache so the Social tab is never blank
        // while we refresh from Firestore in the background.
        const cached = this._readSocialCache(user.uid);
        if (cached) {
            this.renderFriendsList(cached.friendsList);
            this.renderLeaderboards(cached.entries);
        }

        if (this.state.username == null) await this.loadUsername(user.uid);
        await this.publishLeaderboard(user.uid);
        this.renderUsername();

        // Collect uids: me + friends (from the shared friendships collection)
        let friends = [];
        try {
            const q = window.firestoreQuery(
                window.firestoreCollection(window.firebaseDb, 'friendships'),
                window.firestoreWhere('users', 'array-contains', user.uid)
            );
            const snap = await window.firestoreGetDocs(q);
            snap.forEach(d => {
                const other = (d.data().users || []).find(u => u !== user.uid);
                if (other) friends.push(other);
            });
        } catch (e) { /* ignore */ }

        // Fetch every member's public leaderboard doc in parallel (was a sequential
        // loop — one round trip per friend; now a single batched wait).
        const ids = [user.uid, ...friends];
        const lb = {};
        await Promise.all(ids.map(async uid => {
            try {
                const snap = await window.firestoreGetDoc(window.firestoreDoc(window.firebaseDb, 'leaderboard', uid));
                if (snap.exists()) lb[uid] = snap.data();
            } catch (e) { /* ignore unreadable */ }
        }));

        const entries = ids
            .filter(uid => lb[uid])
            .map(uid => ({ uid, ...lb[uid], isMe: uid === user.uid }));

        // Friends list shows everyone you've added, even if they have no stats yet.
        const friendsList = friends.map(uid => ({
            uid, name: lb[uid]?.name, username: lb[uid]?.username
        }));

        this.renderFriendsList(friendsList);
        this.renderLeaderboards(entries);

        // Persist so the next open paints instantly.
        this._writeSocialCache(user.uid, { friendsList, entries });
    },

    // Per-user cache of the social/leaderboard view for instant paint on reopen.
    // Scoped by uid so a shared device never shows one account's friends to another.
    _socialCacheKey(uid) { return `pomodoro_social_cache_${uid}`; },

    _readSocialCache(uid) {
        try {
            const raw = localStorage.getItem(this._socialCacheKey(uid));
            if (!raw) return null;
            const c = JSON.parse(raw);
            if (!c || !Array.isArray(c.entries) || !Array.isArray(c.friendsList)) return null;
            return c;
        } catch (e) { return null; }
    },

    _writeSocialCache(uid, data) {
        try { localStorage.setItem(this._socialCacheKey(uid), JSON.stringify(data)); } catch (e) {}
    },

    renderLeaderboards(entries) {
        const today = this.localDayKey(new Date());
        const weekKeys = [];
        for (let i = 0; i < 7; i++) weekKeys.push(this.localDayKey(new Date(Date.now() - i * 86400000)));

        const dailyVal = e => (e.daily && e.daily[today]) || 0;
        const weekVal = e => weekKeys.reduce((s, k) => s + ((e.daily && e.daily[k]) || 0), 0);

        const fmt = h => {
            const r = Math.round(h * 10) / 10;
            return r >= 1 ? `${r}h` : `${Math.round(h * 60)}m`;
        };

        const render = (listId, valueFn) => {
            const ol = document.getElementById(listId);
            if (!ol) return;
            const ranked = entries.slice().sort((a, b) => valueFn(b) - valueFn(a));
            if (!ranked.length || ranked.every(e => valueFn(e) <= 0)) {
                ol.innerHTML = '<li class="leaderboard-empty">No focus time logged yet.</li>';
                return;
            }
            const medals = ['🥇', '🥈', '🥉'];
            ol.innerHTML = ranked.map((e, i) => {
                const v = valueFn(e);
                const rank = medals[i] || `${i + 1}`;
                const name = (e.name || 'Anonymous') + (e.isMe ? ' (you)' : '');
                return `<li class="leaderboard-row${e.isMe ? ' is-me' : ''}">
                    <span class="lb-rank">${rank}</span>
                    <span class="lb-name">${this.escapeHtml ? this.escapeHtml(name) : name}</span>
                    <span class="lb-level">Lv ${e.level || 1}</span>
                    <span class="lb-value">${fmt(v)}</span>
                </li>`;
            }).join('');
        };

        render('leaderboard-daily', dailyVal);
        render('leaderboard-weekly', weekVal);
    },

    cacheDOM() {
        this.elements = {
            time: document.getElementById('timer-time'),
            label: document.getElementById('timer-label'),
            progress: document.getElementById('timer-progress'),
            glow: document.getElementById('timer-glow'),
            btnStart: document.getElementById('btn-start'),
            btnSkip: document.getElementById('btn-skip'),
            btnReset: document.getElementById('btn-reset'),
            btnZen: document.getElementById('btn-zen'),
            iconPlay: document.getElementById('icon-play'),
            iconPause: document.getElementById('icon-pause'),
            container: document.getElementById('timer-container'),

            modeBtns: document.querySelectorAll('.mode-btn'),
            tabs: document.querySelectorAll('.tab'),
            panels: document.querySelectorAll('.tab-content'),

            sessionText: document.getElementById('session-text'),
            sessionDots: document.getElementById('session-dots'),

            lvlRank: document.getElementById('level-rank'),
            lvlXp: document.getElementById('level-xp'),
            lvlFill: document.getElementById('level-bar-fill'),

            quoteText: document.getElementById('quote-text'),

ambientVolInput: null,

            colorBtns: document.querySelectorAll('#color-picker .color-btn'),
            saberBtns: document.querySelectorAll('#saber-color-picker .color-btn'),
            themeBtn: document.getElementById('btn-theme-toggle'),
            swSettings: document.getElementById('sw-settings'),
            swMusicInput: document.getElementById('setting-sw-music'),
            bsVolumeInput: document.getElementById('b-sunset-volume'),

            wpBtns: document.querySelectorAll('.wp-thumb[data-wp]'),
            wpUpload: document.getElementById('wallpaper-upload'),
            wpGallery: document.getElementById('wallpaper-gallery'),

            btnPreviewSound: document.getElementById('btn-preview-sound')
        };
    },

bindEvents() {
  // Core Timer Controls
  if (this.elements.btnStart) {
this.elements.btnStart.addEventListener('click', () => this.toggleTimer());
  }

  // Friends / leaderboard
  const saveUsernameBtn = document.getElementById('save-username-btn');
  if (saveUsernameBtn) saveUsernameBtn.addEventListener('click', () => this.saveUsername());
  const usernameInput = document.getElementById('username-input');
  if (usernameInput) usernameInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.saveUsername(); } });

  const copyInviteBtn = document.getElementById('copy-invite-btn');
  if (copyInviteBtn) {
    copyInviteBtn.addEventListener('click', () => {
      const link = this.inviteLink();
      if (!link) return;
      navigator.clipboard?.writeText(link).then(() => {
        copyInviteBtn.textContent = 'Copied!';
        setTimeout(() => { copyInviteBtn.textContent = 'Copy link'; }, 1500);
      }).catch(() => {});
    });
  }

  const addFriendBtn = document.getElementById('add-friend-btn');
  if (addFriendBtn) addFriendBtn.addEventListener('click', () => this.addFriendFromInput());
  const addFriendInput = document.getElementById('add-friend-input');
  if (addFriendInput) {
    addFriendInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.addFriendFromInput(); } });
    let searchT;
    addFriendInput.addEventListener('input', () => {
      clearTimeout(searchT);
      searchT = setTimeout(() => this.searchUsers(addFriendInput.value), 250);
    });
  }

  if (this.elements.btnReset) {
    this.elements.btnReset.addEventListener('click', () => {
      const needsConfirm = this.state.isRunning || this.state.timeLeft < (this.state.settings.work * 60);
      if (needsConfirm && !this.state.resetPending) {
        this.state.resetPending = true;
        this.elements.btnReset.classList.add('btn-pending');
        this.elements.btnReset.title = 'Tap again to reset';
        this.state.resetPendingTimer = setTimeout(() => {
          this.state.resetPending = false;
          this.elements.btnReset.classList.remove('btn-pending');
          this.elements.btnReset.title = 'Reset';
        }, 2500);
        return;
      }
      clearTimeout(this.state.resetPendingTimer);
      this.state.resetPending = false;
      this.elements.btnReset.classList.remove('btn-pending');
      this.elements.btnReset.title = 'Reset';
      this.resetTimer();
    });
  }

  if (this.elements.btnSkip) {
this.elements.btnSkip.addEventListener('click', () => this.skipSession());
  }

  const btnResetApp = document.getElementById('btn-reset-app');
  if (btnResetApp) {
    let resetAppPending = false;
    let resetAppTimer = null;
    btnResetApp.addEventListener('click', () => {
      if (!resetAppPending) {
        resetAppPending = true;
        btnResetApp.classList.add('btn-pending');
        btnResetApp.title = 'Tap again to confirm — this cannot be undone';
        resetAppTimer = setTimeout(() => {
          resetAppPending = false;
          btnResetApp.classList.remove('btn-pending');
          btnResetApp.title = 'Reset all app data';
        }, 2500);
        return;
      }
      clearTimeout(resetAppTimer);
      localStorage.clear();
      location.reload();
    });
  }

  const btnMinus5 = document.getElementById('btn-minus5');
  const btnPlus5 = document.getElementById('btn-plus5');
  if (btnMinus5) btnMinus5.addEventListener('click', () => this.adjustTimer(-300));
  if (btnPlus5) btnPlus5.addEventListener('click', () => this.adjustTimer(300));

  if (this.elements.btnZen) {
    this.elements.btnZen.addEventListener('click', () => {
      document.body.classList.toggle('zen-mode');
    });
  }


  // Mode Switching — save current mode's remaining time before switching
  this.elements.modeBtns.forEach(btn => {
    btn.addEventListener('click', e => {
      const newMode = e.target.dataset.mode;
      const prevMode = this.state.mode;
      // Save remaining time for the mode we're leaving
      if (newMode !== prevMode && this.state.timeLeft > 0) {
        this.state.modeTimers[prevMode] = this.state.timeLeft;
      }
      const savedTime = this.state.modeTimers[newMode];
      this.setMode(newMode);
      // Restore saved time for the mode we're switching to
      if (savedTime) {
        this.state.timeLeft = savedTime;
        this.updateTimeDisplay();
        this.updateRing();
      }
    });
  });

  // Tabs
  this.elements.tabs.forEach(tab => {
    tab.addEventListener('click', e => {
      const target = e.target.closest('.tab')?.dataset.tab;
      if (target) this.switchTab(target);
    });
  });


  // Theme cards (4 direct selectors)
  document.querySelectorAll('.theme-card').forEach(btn => {
    btn.addEventListener('click', e => {
      this.state.settings.theme = e.currentTarget.dataset.theme;
      this.saveSettings();
      this.updateTheme();
    });
  });

  // Ember glow dot — toggle focus intensity
  const emberEl = document.getElementById('ember-glow');
  if (emberEl) {
    emberEl.addEventListener('click', () => {
      this.state.settings.focusIntensity = !this.state.settings.focusIntensity;
      document.body.classList.toggle('focus-intense', !!this.state.settings.focusIntensity);
      this.showToast(
        this.state.settings.focusIntensity ? 'High Intensity 🔥' : 'Normal Mode',
        this.state.settings.focusIntensity ? 'Stronger effects. Queen mode engaged.' : 'Effects toned down.',
        this.state.settings.focusIntensity ? '💪' : '🌙'
      );
    });
    emberEl.style.cursor = 'pointer';
  }

  this.elements.colorBtns.forEach(btn => {
    btn.addEventListener('click', e => this.setAccent(e.target.dataset.color));
  });

  this.elements.saberBtns.forEach(btn => {
    btn.addEventListener('click', e => this.setSaber(e.target.dataset.color));
  });

 this.elements.wpBtns.forEach(btn => btn.addEventListener('click', () => this.setWallpaper(btn.dataset.wp)));


  if (this.elements.wpUpload) {
    this.elements.wpUpload.addEventListener('change', e => this.handleImageUpload(e));
  }

  // Sound Preview
  if (this.elements.btnPreviewSound) {
    this.elements.btnPreviewSound.addEventListener('click', () => {
      const sel = document.getElementById('setting-sound');
      if (sel) this.playAudio(sel.value);
    });
  }

  // General Settings Inputs
const inputs = document.querySelectorAll('.settings-page input:not([type="file"]), .settings-page select, #panel-settings input:not([type="file"]), #panel-settings select');
inputs.forEach(input => input.addEventListener('change', () => this.saveSettings()));

  // Notes
  const noteSearch = document.getElementById('note-search');
  if (noteSearch) noteSearch.addEventListener('input', () => this.renderNotes());

  // Chart Range Buttons
  document.querySelectorAll('.chart-range').forEach(btn => {
    btn.addEventListener('click', e => {
      document.querySelectorAll('.chart-range').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      this.renderCharts();
    });
  });

  // BS Volume
  if (this.elements.bsVolumeInput) {
    this.elements.bsVolumeInput.addEventListener('input', e => {
      if (window.AmbienceModule && window.AmbienceModule.setBsVolume) {
        window.AmbienceModule.setBsVolume(e.target.value / 100);
      }
    });
  }

  // Binary Sunset Toggle
  const btnBs = document.getElementById('btn-binary-sunset-toggle');
  if (btnBs) {
    btnBs.addEventListener('click', () => {
      if (!window.AmbienceModule) return;

      const isPlaying = window.AmbienceModule.isActive('binary_sunset');

      if (isPlaying) {
        window.AmbienceModule.stop('binary_sunset');
        btnBs.textContent = '▶ Play Binary Sunset';
      } else {
        window.AmbienceModule.play('binary_sunset');
        btnBs.textContent = '■ Stop Binary Sunset';
      }
    });
  }

  // Ambient auto-pause on tab hide
  document.addEventListener('visibilitychange', () => {
    if (!window.AmbienceModule) return;

    if (document.hidden) {
      this.ambientWasPlaying = window.AmbienceModule.getActiveSceneKeys();
      window.AmbienceModule.stopAll();
    } else {
      // Snap the display to real elapsed time immediately on tab focus —
      // don't wait up to 500ms for the next interval tick.
      if (this.state.isRunning && this.state.sessionStartTime) {
        const elapsed = Math.floor((Date.now() - this.state.sessionStartTime) / 1000);
        if (this.state.mode === 'flow') {
          // Flow counts up and never completes on its own.
          this.state.timeLeft = this.state.sessionTotalSeconds + elapsed;
          this.updateTimeDisplay();
          this.updateRing();
        } else {
          this.state.timeLeft = Math.max(0, this.state.sessionTotalSeconds - elapsed);
          this.updateTimeDisplay();
          this.updateRing();
          if (this.state.timeLeft <= 0) this.onTimerComplete();
        }
      }
      if (this.ambientWasPlaying && this.ambientWasPlaying.length > 0) {
        this.ambientWasPlaying.forEach(k => window.AmbienceModule.play(k));
      }
    }
  });

  // Intention Modal
  const btnSkipIntention = document.getElementById('btn-skip-intention');
  if (btnSkipIntention) {
    btnSkipIntention.addEventListener('click', () => {
      const modal = document.getElementById('intention-modal');
      const input = document.getElementById('intention-input');
      if (modal) modal.style.display = 'none';
      if (input) input.value = '';
      document.querySelectorAll('.subtask-input').forEach(i => i.value = '');
      this.state.currentSubtasks = [];
      this.startTimer();
    });
  }

  const btnStartIntention = document.getElementById('btn-start-intention');
  if (btnStartIntention) {
    document.querySelectorAll('.label-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.label-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.sessionLabel = btn.dataset.label || 'work';
      });
    });

    btnStartIntention.addEventListener('click', () => {
      const inp = document.getElementById('intention-input');
      if (inp && inp.value.trim()) {
        this.state.currentIntention = inp.value.trim();
        if (/maria/i.test(this.state.currentIntention)) {
          this.showToast('Η βασίλισσα μπήκε. 👑💨', 'Locked and loaded.', '💨');
        }
      }

      this.state.currentSubtasks = [];
      document.querySelectorAll('.subtask-input').forEach(input => {
        if (input.value.trim()) {
          this.state.currentSubtasks.push({
            text: input.value.trim(),
            done: false
          });
        }
      });

      const modal = document.getElementById('intention-modal');
      if (modal) modal.style.display = 'none';
      this.startTimer();
    });
  }

  // Tomato 🍅 icon — 3x click easter egg (Terea only)
  let _logoClicks = 0, _logoTimer = null;
  const logoIconEl = document.getElementById('logo-icon');
  if (logoIconEl) {
    logoIconEl.addEventListener('click', () => {
      if (this.state.settings.theme !== 'terea') return;
      _logoClicks++;
      clearTimeout(_logoTimer);
      _logoTimer = setTimeout(() => { _logoClicks = 0; }, 700);
      if (_logoClicks >= 3) {
        _logoClicks = 0;
        this.playAudio('bouzoukia_riff');
        const gColors = ['#ffd700','#ffec6e','#ffffff','#00d4c8','#ffd700'];
        for (let i = 0; i < 35; i++) {
          const p = document.createElement('div');
          p.className = 'confetti-particle';
          p.style.background = gColors[Math.floor(Math.random() * gColors.length)];
          const cx = (Math.random() - 0.5) * 500, cy = (Math.random() - 0.5) * 500 - 120;
          p.style.setProperty('--cx', `${cx}px`); p.style.setProperty('--cy', `${cy}px`);
          this.elements.container.appendChild(p);
          setTimeout(() => p.remove(), 1200);
        }
        this.showToast('Opa! 🎶', 'Bouzoukia για όλους. 💨', '🪗');
      }
    });
  }

  // Keyboard shortcuts
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) return;

    // Cat Dash takes over Space/Escape while it's open and swallows everything
    // else, so a jump doesn't also toggle the pomodoro timer underneath it.
    const catGameModal = document.getElementById('cat-game-modal');
    if (catGameModal && catGameModal.style.display === 'flex') {
      if (e.key === 'Escape') { e.preventDefault(); this.closeCatGame(); }
      else if (e.code === 'Space') { e.preventDefault(); this._catGameJump(); }
      return;
    }

    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && this.journal && this.journal.open
        && document.getElementById('panel-notes').classList.contains('active') && !e.target.closest('.tabs')) {
      e.preventDefault();
      this._journalFlip(e.key === 'ArrowRight' ? 1 : -1);
      return;
    }

    if (e.key === '?') {
      const mod = document.getElementById('shortcut-modal');
      if (mod) mod.style.display = mod.style.display === 'flex' ? 'none' : 'flex';
    }

    if (e.key === 'Escape') {
      const mod = document.getElementById('shortcut-modal');
      if (mod) mod.style.display = 'none';

      const intMod = document.getElementById('intention-modal');
      if (intMod) intMod.style.display = 'none';
    }

    if (e.code === 'Space') {
      e.preventDefault();
      this.toggleTimer();
    }

    if (e.code === 'KeyI') {
      const mod = document.getElementById('intention-modal');
      if (mod) {
        mod.style.display = mod.style.display === 'flex' ? 'none' : 'flex';
        if (mod.style.display === 'flex') {
          setTimeout(() => document.getElementById('intention-input')?.focus(), 50);
        }
      }
    }

    if (e.code === 'KeyZ') {
      document.body.classList.toggle('zen-mode');
    }

    if (e.code === 'KeyN') {
      this.skipSession();
    }

  });

  const btnEod = document.getElementById('btn-eod-close');
  if (btnEod) {
    btnEod.addEventListener('click', () => {
      const modal = document.getElementById('eod-modal');
      if (modal) modal.style.display = 'none';
    });
  }

  // Atmosphere overlay
  const btnSounds = document.getElementById('btn-sounds');
  const atmosphereOverlay = document.getElementById('atmosphere-overlay');
  const btnCloseAtmosphere = document.getElementById('btn-close-atmosphere');
  if (btnSounds && atmosphereOverlay) {
    btnSounds.addEventListener('click', () => {
      atmosphereOverlay.style.display = 'flex';
      // Build the player now that its container is actually on screen.
      this._ensureCafePlayer();
      this._mountSpotify();
      if (window.SpotifyAccount) SpotifyAccount.onSheetOpen();
      this._renderRadio();
    });
  }
  if (btnCloseAtmosphere && atmosphereOverlay) {
    btnCloseAtmosphere.addEventListener('click', () => {
      atmosphereOverlay.style.display = 'none';
    });
    atmosphereOverlay.addEventListener('click', e => {
      if (e.target === atmosphereOverlay) atmosphereOverlay.style.display = 'none';
    });
  }

  // Chat modal
  const chatModal = document.getElementById('chat-modal');
  const chatClose = document.getElementById('chat-modal-close');
  const chatSend = document.getElementById('chat-send-btn');
  const chatInput = document.getElementById('chat-input');
  const closeChatModal = () => {
    if (chatModal) chatModal.style.display = 'none';
    if (this._chatUnsub) { this._chatUnsub(); this._chatUnsub = null; }
  };
  if (chatClose) chatClose.addEventListener('click', closeChatModal);
  if (chatModal) chatModal.addEventListener('click', e => { if (e.target === chatModal) closeChatModal(); });
  if (chatSend) chatSend.addEventListener('click', () => this.sendChatMessage());
  if (chatInput) chatInput.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.sendChatMessage(); } });

  // Cat companion — click / tap to meow, or to play Cat Dash if that's enabled
  const catEl = document.getElementById('cat-companion');
  if (catEl) {
    const onCatActivate = () => {
      if (this.state.settings.catGame) this.openCatGame();
      else this.playMeow();
    };
    catEl.addEventListener('click', onCatActivate);
    catEl.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onCatActivate(); }
    });
  }

  // Interface sounds — only on real user actions, never on programmatic state changes.
  let wasRunning = false;
  document.addEventListener('click', e => { if (e.target.closest('#btn-start')) wasRunning = this.state.isRunning; }, true);
  document.addEventListener('click', e => {
    if (!e.isTrusted) return;
    const t = e.target;
    if (t.closest('#btn-start')) {
      if (this.state.isRunning && !wasRunning) this.uiSound('start');
      else if (!this.state.isRunning && wasRunning) this.uiSound('pause');
      return;
    }
    if (t.closest('.mode-btn')) { this.uiSound('select'); return; }
    if (t.closest('.tab, .stepper-btn, .theme-card, .color-btn, .chart-range, .auth-tab, #btn-reset, #btn-skip, .btn-time-adjust, .wp-thumb')) this.uiSound('tap');
  });
  document.addEventListener('change', e => {
    if (e.isTrusted && e.target.matches('.settings-page input[type="checkbox"]')) this.uiSound(e.target.checked ? 'on' : 'off');
  });

  // Arrow keys move between tabs, as a tablist should.
  const tablist = document.querySelector('.tabs');
  if (tablist) tablist.addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = [...this.elements.tabs];
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    next.focus();
    this.switchTab(next.dataset.tab);
  });

  window.addEventListener('resize', () => this._syncIndicators());
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => this._syncIndicators());
  // Let the first position land without animating, then enable the slide.
  requestAnimationFrame(() => { this._syncIndicators(); requestAnimationFrame(() => document.body.classList.add('seg-ready')); });

  const albumNow = document.getElementById('album-now');
  if (albumNow) albumNow.addEventListener('click', e => { if (e.target.closest('[data-link="toggle"]')) this.toggleLinkPlayback(); });

  // Cat Dash modal chrome
  const catGameModal = document.getElementById('cat-game-modal');
  const catGameClose = document.getElementById('cat-game-close');
  const catGameCanvas = document.getElementById('cat-game-canvas');
  if (catGameClose) catGameClose.addEventListener('click', () => this.closeCatGame());
  if (catGameModal) catGameModal.addEventListener('click', e => { if (e.target === catGameModal) this.closeCatGame(); });
  if (catGameCanvas) catGameCanvas.addEventListener('click', () => this._catGameJump());
},


    bindSteppers() {
        document.querySelectorAll('.stepper-btn').forEach(btn => {
            let interval;
            const updateVal = () => {
                const targetId = btn.dataset.target;
                const step = parseInt(btn.dataset.step);
                const input = document.getElementById(targetId);
                let val = parseInt(input.value) + step;
                if (val >= parseInt(input.min) && val <= parseInt(input.max)) {
                    input.value = val;
                    this.saveSettings();
                    if (!this.state.isRunning && (
                        (targetId === 'setting-work' && this.state.mode === 'work') ||
                        (targetId === 'setting-short' && this.state.mode === 'shortBreak') ||
                        (targetId === 'setting-long' && this.state.mode === 'longBreak')
                    )) {
                        this.setMode(this.state.mode);
                    }
                }
            };
            btn.addEventListener('mousedown', () => { updateVal(); interval = setInterval(updateVal, 150); });
            btn.addEventListener('mouseup', () => clearInterval(interval));
            btn.addEventListener('mouseleave', () => clearInterval(interval));
            btn.addEventListener('touchstart', (e) => { e.preventDefault(); updateVal(); interval = setInterval(updateVal, 150); }, { passive: false });
            btn.addEventListener('touchend', () => clearInterval(interval));
        });
    },
// ===================================
// CAFE RADIO — one ambience channel, streamed from YouTube.
// Volume is remembered; playback state deliberately is not, so opening the
// app never starts making noise on its own.
// ===================================
// ===================================
// SOUNDSCAPES — bundled loops in /sounds, played through Web Audio.
// <audio loop> leaves a gap at every repeat in most browsers; an AudioBuffer
// looped over [SCAPE_LOOP_PAD, SCAPE_LOOP_PAD + seconds) is sample-exact. Each
// file carries half a second of wrap-around on both ends so MP3 encoder padding
// never falls inside that region. Like the café stream, nothing starts without a click.
// ===================================
SCAPE_LOOP_PAD: 0.5,
SOUNDSCAPES: [
    { id: 'rain',      name: 'Rain',        seconds: 90, icon: '<path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2"/><path d="M16 14v6M8 14v6M12 16v6"/>' },
    { id: 'waves',     name: 'Ocean',       seconds: 120, icon: '<path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>' },
    { id: 'fireplace', name: 'Fireplace',   seconds: 120, events: 'fire', icon: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4.1 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>' },
    { id: 'night',     name: 'Night',       seconds: 60, icon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>' },
    { id: 'brown',     name: 'Brown noise', seconds: 30, icon: '<path d="M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2"/>' },
],

initSoundscapes() {
    const savedVol = parseInt(localStorage.getItem('pomodoro_scape_volume'), 10);
    this.scape = {
        ctx: null, master: null, buffers: {}, pending: {},
        current: null, node: null, loadingId: null,
        volume: Number.isFinite(savedVol) ? Math.max(0, Math.min(100, savedVol)) : 60
    };

    const grid = document.getElementById('scape-grid');
    if (grid) {
        grid.innerHTML = this.SOUNDSCAPES.map(sc => `
            <button type="button" class="scape-tile" data-scape="${sc.id}" aria-pressed="false">
                <svg class="scape-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${sc.icon}</svg>
                <span class="scape-name">${sc.name}</span>
                <span class="scape-eq" aria-hidden="true"><i></i><i></i><i></i></span>
            </button>`).join('');
        grid.addEventListener('click', e => {
            const tile = e.target.closest('.scape-tile');
            if (tile) this.toggleScape(tile.dataset.scape);
        });
    }

    const slider = document.getElementById('scape-volume');
    if (slider) {
        slider.value = this.scape.volume;
        slider.addEventListener('input', e => {
            this.scape.volume = parseInt(e.target.value, 10) || 0;
            localStorage.setItem('pomodoro_scape_volume', String(this.scape.volume));
            this._applyScapeVolume(0.05);
            this._renderScapes();
        });
    }
    this._renderScapes();
},

// Perceptual curve — with a linear gain the bottom half of the slider does almost nothing.
_scapeGain() { return Math.pow(this.scape.volume / 100, 2); },

_applyScapeVolume(ramp) {
    const s = this.scape;
    if (!s.master) return;
    const t = s.ctx.currentTime;
    s.master.gain.cancelScheduledValues(t);
    s.master.gain.setTargetAtTime(this._scapeGain(), t, ramp);
},

_ensureScapeCtx() {
    const s = this.scape;
    if (!s.ctx) {
        s.ctx = new (window.AudioContext || window.webkitAudioContext)();
        s.master = s.ctx.createGain();
        s.master.gain.value = this._scapeGain();
        const limiter = s.ctx.createDynamicsCompressor();
        limiter.threshold.value = -6; limiter.knee.value = 6; limiter.ratio.value = 4;
        limiter.attack.value = 0.003; limiter.release.value = 0.25;
        s.master.connect(limiter).connect(s.ctx.destination);
    }
    if (s.ctx.state === 'suspended') s.ctx.resume();
    return s.ctx;
},

_loadScape(id) {
    const s = this.scape;
    if (s.buffers[id]) return Promise.resolve(s.buffers[id]);
    if (!s.pending[id]) {
        s.pending[id] = fetch(`sounds/${id}.mp3`)
            .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
            .then(buf => s.ctx.decodeAudioData(buf))
            .then(audio => { this._healScapeSeam(audio, id); s.buffers[id] = audio; return audio; })
            .finally(() => { delete s.pending[id]; });
    }
    return s.pending[id];
},

// The audio is periodic, but MP3 coding noise differs between the two ends of
// the loop, which can tick on very smooth sounds (brown noise). Crossfade the
// last 20 ms before loopEnd into the 20 ms before loopStart — the same content
// up to coding noise — so the jump back is continuous.
_healScapeSeam(buffer, id) {
    const meta = this.SOUNDSCAPES.find(sc => sc.id === id);
    const sr = buffer.sampleRate;
    const a = Math.round(this.SCAPE_LOOP_PAD * sr);
    const b = Math.round((this.SCAPE_LOOP_PAD + meta.seconds) * sr);
    const m = Math.round(0.02 * sr);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
        const d = buffer.getChannelData(ch);
        for (let i = 0; i < m; i++) {
            const w = (i + 1) / m;
            d[b - m + i] = d[b - m + i] * (1 - w) + d[a - m + i] * w;
        }
    }
},

// Pops and crackles for the fireplace, generated live at random times so the
// fire never audibly repeats (the file underneath is only the smooth roar).
// Events are scheduled ~2 s ahead, so background-tab timer throttling can't
// open up gaps.
_startFireEvents(dest) {
    const ctx = this.scape.ctx;
    if (!this._fireSamples) this._fireSamples = this._makeFireSamples(ctx);
    const { crackles, pops } = this._fireSamples;
    const rand = (a, b) => a + Math.random() * (b - a);
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];

    const fire = (buf, when, gain, type, freq, rate) => {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = rate;
        const filt = ctx.createBiquadFilter();
        filt.type = type; filt.frequency.value = freq; filt.Q.value = type === 'bandpass' ? 1.1 : 0.7;
        const g = ctx.createGain();
        g.gain.value = gain;
        let out = src.connect(filt).connect(g);
        if (ctx.createStereoPanner) { const pan = ctx.createStereoPanner(); pan.pan.value = rand(-0.6, 0.6); out = out.connect(pan); }
        out.connect(dest);
        src.start(when);
    };

    let next = ctx.currentTime + rand(0.3, 1.2);
    const tick = () => {
        const horizon = ctx.currentTime + 2;
        while (next < horizon) {
            if (Math.random() < 0.13) {
                fire(pick(pops), next, rand(0.18, 0.42), 'bandpass', rand(650, 1500), rand(0.8, 1.15));
            } else {
                // A short cluster of 1–5 crackles, like a log settling.
                const count = 1 + Math.floor(Math.pow(Math.random(), 2) * 5);
                let t = next;
                for (let i = 0; i < count; i++) {
                    fire(pick(crackles), t, rand(0.04, 0.2), 'highpass', rand(2200, 6000), rand(0.75, 1.35));
                    t += rand(0.018, 0.13);
                }
            }
            // Exponential gaps averaging ~1 s: unhurried, irregular.
            next += 0.12 - Math.log(1 - Math.random()) * 0.95;
        }
    };
    tick();
    const timer = setInterval(tick, 400);
    return () => clearInterval(timer);
},

_makeFireSamples(ctx) {
    const sr = ctx.sampleRate;
    const burst = (ms, tauMs, thumpHz = 0) => {
        const len = Math.round(sr * ms / 1000);
        const buf = ctx.createBuffer(1, len, sr);
        const d = buf.getChannelData(0);
        const tau = sr * tauMs / 1000;
        for (let i = 0; i < len; i++) {
            const env = Math.exp(-i / tau);
            d[i] = (Math.random() * 2 - 1) * env;
            if (thumpHz) d[i] += 0.6 * Math.sin(2 * Math.PI * thumpHz * i / sr) * Math.exp(-i / (tau * 2.5));
        }
        return buf;
    };
    return {
        crackles: [burst(30, 1.2), burst(45, 2.2), burst(60, 3.5), burst(80, 5.5)],
        pops: [burst(220, 16, 95), burst(300, 24, 80), burst(260, 20, 110)],
    };
},

toggleScape(id) {
    if (this.scape.current === id || this.scape.loadingId === id) this.stopScape();
    else this.playScape(id);
},

async playScape(id) {
    const s = this.scape;
    const meta = this.SOUNDSCAPES.find(sc => sc.id === id);
    if (!meta) return;
    // The AudioContext has to be created/resumed inside the click's call stack,
    // or browsers keep it suspended — so this happens before the first await.
    const ctx = this._ensureScapeCtx();
    s.loadingId = id;
    this._renderScapes();

    let buffer;
    try {
        buffer = await this._loadScape(id);
    } catch (err) {
        console.error('[sounds] failed to load', id, err);
        if (s.loadingId === id) s.loadingId = null;
        this._renderScapes();
        this.showToast('Couldn’t load sound', `${meta.name} failed to load — check your connection and try again.`, '⚠️');
        return;
    }
    // A different tile (or Stop) was pressed while this one was downloading.
    if (s.loadingId !== id) return;
    s.loadingId = null;

    this._fadeOutScapeNode(0.8);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = this.SCAPE_LOOP_PAD;
    src.loopEnd = this.SCAPE_LOOP_PAD + meta.seconds;
    const fade = ctx.createGain();
    fade.gain.setValueAtTime(0, ctx.currentTime);
    fade.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
    src.connect(fade).connect(s.master);
    src.start(0, this.SCAPE_LOOP_PAD);

    const stopEvents = meta.events === 'fire' ? this._startFireEvents(fade) : null;
    s.node = { src, fade, stopEvents };
    s.current = id;
    this._renderScapes();
},

stopScape() {
    this.scape.loadingId = null;
    this._fadeOutScapeNode(0.6);
    this.scape.current = null;
    this._renderScapes();
},

_fadeOutScapeNode(sec) {
    const s = this.scape;
    if (!s.node) return;
    const { src, fade, stopEvents } = s.node;
    if (stopEvents) stopEvents();
    const t = s.ctx.currentTime;
    fade.gain.cancelScheduledValues(t);
    fade.gain.setValueAtTime(fade.gain.value, t);
    fade.gain.linearRampToValueAtTime(0, t + sec);
    src.stop(t + sec + 0.05);
    s.node = null;
},

_renderScapes() {
    const s = this.scape;
    if (!s) return;
    document.querySelectorAll('.scape-tile').forEach(tile => {
        const id = tile.dataset.scape;
        const playing = s.current === id;
        tile.classList.toggle('is-playing', playing);
        tile.classList.toggle('is-loading', s.loadingId === id);
        tile.setAttribute('aria-pressed', playing ? 'true' : 'false');
    });
    const label = document.getElementById('scape-vol-label');
    if (label) label.textContent = `${s.volume}%`;
    this._renderSoundsIndicator();
},

// The dot on the Sounds button means "something is audible", from either source.
_renderSoundsIndicator() {
    const on = !!(this.scape && this.scape.current) || !!(this.cafe && this.cafe.playing)
        || !!(window.SpotifyAccount && SpotifyAccount.playingHere);
    const btn = document.getElementById('btn-sounds');
    if (btn) btn.classList.toggle('sounds-active', on);
},

// ===================================
// SPOTIFY — the official Spotify embed. No developer app or login flow on our
// side: Spotify itself plays full tracks when the visitor is logged in to
// open.spotify.com in the same desktop browser, and 30 s previews otherwise.
// The iframe is used exactly as Spotify's generator emits it (changing it can
// force preview-only playback). Embeds never start without a click.
// ===================================
SPOTIFY_STARTERS: [
    { type: 'playlist', id: '37i9dQZF1DWWQRwui0ExPn', title: 'lofi beats' },
    { type: 'playlist', id: '37i9dQZF1DWZeKCadgRdKQ', title: 'Deep Focus' },
    { type: 'playlist', id: '37i9dQZF1DX4sWSpwq3LiO', title: 'Peaceful Piano' },
    { type: 'playlist', id: '37i9dQZF1DX8Uebhn9wzrS', title: 'chill lofi study beats' },
],

initSpotify() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('pomodoro_spotify') || '{}'); } catch (e) {}
    this.spotify = { current: saved.current || null, recent: Array.isArray(saved.recent) ? saved.recent : [], mounted: false };

    const form = document.getElementById('sp-form');
    if (form) form.addEventListener('submit', e => {
        e.preventDefault();
        const input = document.getElementById('sp-input');
        const parsed = this._parseSpotify(input.value);
        if (parsed.error) { this._spotifyError(parsed.error); return; }
        input.value = '';
        this.loadSpotify(parsed);
    });
    const chips = document.getElementById('sp-chips');
    if (chips) chips.addEventListener('click', e => {
        const del = e.target.closest('[data-sp-remove]');
        if (del) {
            const key = del.dataset.spRemove;
            this.spotify.recent = this.spotify.recent.filter(r => `${r.type}:${r.id}` !== key);
            const cur = this.spotify.current;
            if (cur && `${cur.type}:${cur.id}` === key) {
                this.spotify.current = null;
                this._destroySpotifyPlayer();
                const box = document.getElementById('sp-player');
                if (box) { box.innerHTML = ''; box.hidden = true; delete box.dataset.key; }
                this.spotify.mounted = false;
            }
            this._saveSpotify();
            this._renderSpotifyChips();
            return;
        }
        const chip = e.target.closest('[data-sp-key]');
        if (chip) {
            const [type, id] = chip.dataset.spKey.split(':');
            const known = [...this.spotify.recent, ...this.SPOTIFY_STARTERS].find(r => r.type === type && r.id === id);
            this.loadSpotify(known || { type, id });
        }
    });
    this._renderSpotifyChips();
},

// Accepts open.spotify.com links (with or without intl-xx/ or embed/),
// spotify: URIs, and bare links pasted with tracking parameters.
_parseSpotify(raw) {
    const text = (raw || '').trim();
    if (!text) return { error: 'Paste a link from Spotify first.' };
    if (/spotify\.link\//i.test(text) || /spotify\.app\.link/i.test(text)) {
        return { error: 'That’s a short link. Open it, then copy the full open.spotify.com address from the browser bar.' };
    }
    const m = text.match(/(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?|spotify:)(track|album|playlist|artist|show|episode)[/:]([A-Za-z0-9]{22})/i);
    if (!m) return { error: 'That doesn’t look like a Spotify link. In Spotify use Share → Copy link.' };
    return { type: m[1].toLowerCase(), id: m[2] };
},

_spotifyError(msg) {
    const el = document.getElementById('sp-error');
    if (!el) return;
    el.textContent = msg || '';
    el.hidden = !msg;
},

loadSpotify(item) {
    this._spotifyError('');
    const S = this.spotify;
    // Already showing this one: leave the player alone so playback continues.
    if (S.current && S.current.type === item.type && S.current.id === item.id && document.querySelector('#sp-player iframe')) return;
    S.current = { type: item.type, id: item.id, title: item.title || null, thumb: item.thumb || null };
    S.recent = [S.current, ...S.recent.filter(r => !(r.type === item.type && r.id === item.id))].slice(0, 6);
    this._saveSpotify();
    this._mountSpotify(true);
    this._renderSpotifyChips();
    if (!S.current.title || !S.current.thumb) this._fetchSpotifyTitle(S.current);
},

// The link player uses Spotify's iFrame API (the official way to embed with
// control): it reports which song is playing and whether it's paused, so the
// album colours follow the actual song and the widget can play/pause. The API
// has no next/previous, so the link widget only offers play/pause.
_loadSpotifyIframeApi() {
    if (this._spApiPromise) return this._spApiPromise;
    this._spApiPromise = new Promise((resolve, reject) => {
        const prev = window.onSpotifyIframeApiReady;
        window.onSpotifyIframeApiReady = api => { if (prev) try { prev(api); } catch (e) {} resolve(api); };
        const s = document.createElement('script');
        s.src = 'https://open.spotify.com/embed/iframe-api/v1';
        s.async = true;
        s.onerror = () => reject(new Error('Spotify iFrame API blocked'));
        document.body.appendChild(s);
        setTimeout(() => reject(new Error('Spotify iFrame API timed out')), 12000);
    });
    return this._spApiPromise;
},

// (Re)build the player only when the selection changes — rebuilding it
// would cut off whatever is playing.
_mountSpotify(force = false) {
    const S = this.spotify;
    const box = document.getElementById('sp-player');
    if (!S || !box) return;
    if (!S.current) { box.hidden = true; return; }
    const linkbox = document.getElementById('sp-linkbox');
    if (linkbox) linkbox.open = true;
    const key = `${S.current.type}:${S.current.id}`;
    if (box.dataset.key === key && box.querySelector('iframe') && !force) return;
    const uri = `spotify:${S.current.type}:${S.current.id}`;
    const height = S.current.type === 'track' || S.current.type === 'episode' ? 152 : 352;
    box.dataset.key = key;
    box.hidden = false;
    S.mounted = true;
    this._linkState = null;
    this._renderLinkWidget();

    if (this._spCtrl) {
        this._spCtrl.loadEntity ? this._spCtrl.loadEntity(uri) : this._spCtrl.loadUri(uri);
        const f = box.querySelector('iframe'); if (f) f.height = height;
        return;
    }
    box.innerHTML = '<div id="sp-embed"></div>';
    this._loadSpotifyIframeApi().then(api => {
        api.createController(document.getElementById('sp-embed'), { uri, width: '100%', height }, ctrl => {
            this._spCtrl = ctrl;
            ctrl.addListener('playback_update', e => this._onLinkPlayback(e.data || {}));
        });
    }).catch(err => {
        // API blocked (extension, network): fall back to the plain embed.
        console.warn('[spotify] iFrame API unavailable, using plain embed', err);
        box.innerHTML = `<iframe style="border-radius: 12px" width="100%" height="${height}" title="Spotify Embed" frameborder="0" allowfullscreen allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" src="https://open.spotify.com/embed/${S.current.type}/${S.current.id}?utm_source=generator&theme=0"></iframe>`;
    });
},

_onLinkPlayback(d) {
    const prev = this._linkState || {};
    this._linkState = { uri: d.playingURI || prev.uri, paused: !!d.isPaused, title: prev.title, cover: prev.cover };
    const L = this._linkState;
    clearTimeout(this._linkOffTimer);
    if (L.uri && L.uri !== prev.uri) {
        // Look up the song's own cover (oEmbed of a track gives its album art).
        const [, type, id] = L.uri.split(':');
        this._linkTrackInfo(type, id).then(info => {
            if (!this._linkState || this._linkState.uri !== L.uri) return;
            Object.assign(this._linkState, info);
            this._syncLinkAlbum();
            this._renderLinkWidget();
        });
    }
    this._syncLinkAlbum();
    this._renderLinkWidget();
},

async _linkTrackInfo(type, id) {
    this._linkInfoCache = this._linkInfoCache || {};
    const key = `${type}:${id}`;
    if (this._linkInfoCache[key]) return this._linkInfoCache[key];
    try {
        const r = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${type}/${id}`)}`);
        const d = await r.json();
        return (this._linkInfoCache[key] = { title: d.title || '', cover: d.thumbnail_url || null });
    } catch (e) {
        const cur = this.spotify && this.spotify.current;
        return { title: (cur && cur.title) || '', cover: (cur && cur.thumb) || null };
    }
},

// Colours while it plays; a short pause doesn't flip the app back and forth.
_syncLinkAlbum() {
    const L = this._linkState;
    const fallback = this.spotify && this.spotify.current && this.spotify.current.thumb;
    if (L && !L.paused && (L.cover || fallback)) {
        this.setAlbumSource('link', L.cover || fallback, L.title || (this.spotify.current && this.spotify.current.title) || '');
    } else {
        this._linkOffTimer = setTimeout(() => this.setAlbumSource('link', null), L ? 8000 : 0);
    }
},

toggleLinkPlayback() {
    if (this._spCtrl) this._spCtrl.togglePlay();
},

// Stop all: pause rather than reload, so the player keeps its place.
stopSpotify() {
    if (this._spCtrl) this._spCtrl.pause();
    else { const f = document.querySelector('#sp-player iframe'); if (f) f.src = f.src; }
    clearTimeout(this._linkOffTimer);
    this.setAlbumSource('link', null);
},

_destroySpotifyPlayer() {
    if (this._spCtrl && this._spCtrl.destroy) try { this._spCtrl.destroy(); } catch (e) {}
    this._spCtrl = null;
    this._linkState = null;
    clearTimeout(this._linkOffTimer);
    this.setAlbumSource('link', null);
    this._renderLinkWidget();
},

// Minimal now-playing widget for the link player (play/pause only). The
// connected-account widget (spotify.js) takes precedence when it's showing.
_renderLinkWidget() {
    const card = document.getElementById('album-now');
    if (!card) return;
    const L = this._linkState;
    const accountShowing = !!(document.getElementById('sp-mini') && !document.getElementById('sp-mini').hidden);
    if (!L || !L.uri || accountShowing) { card.hidden = true; return; }
    const cur = (this.spotify && this.spotify.current) || {};
    const cover = L.cover || cur.thumb;
    card.hidden = false;
    card.innerHTML = `${cover ? `<img class="np-cover" src="${this._esc(cover)}" width="44" height="44" alt="">` : ''}
        <span class="np-text"><b>${this._esc(L.title || cur.title || 'Spotify')}</b><span>${this._esc(cur.title && L.title && cur.title !== L.title ? cur.title : 'Spotify')}</span></span>
        <span class="np-ctrls">
            <button type="button" class="np-btn np-btn-main" data-link="toggle" aria-label="${L.paused ? 'Play' : 'Pause'}">${L.paused
                ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>'
                : '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/></svg>'}</button>
        </span>`;
},

async _fetchSpotifyTitle(item) {
    try {
        const url = `https://open.spotify.com/${item.type}/${item.id}`;
        const r = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`);
        if (!r.ok) return;
        const data = await r.json();
        if (!data.title) return;
        const upd = x => { if (x && x.type === item.type && x.id === item.id) { x.title = data.title; x.thumb = data.thumbnail_url || x.thumb || null; } };
        this.spotify.recent.forEach(upd);
        upd(this.spotify.current);
        this._saveSpotify();
        this._renderSpotifyChips();
        this._renderLinkWidget();
    } catch (e) { /* the chip just keeps its generic label */ }
},

_saveSpotify() {
    const { current, recent } = this.spotify;
    localStorage.setItem('pomodoro_spotify', JSON.stringify({ current, recent }));
},

_renderSpotifyChips() {
    const box = document.getElementById('sp-chips');
    if (!box || !this.spotify) return;
    const S = this.spotify;
    const label = r => this._esc(r.title || ({ playlist: 'Playlist', album: 'Album', track: 'Song', artist: 'Artist', show: 'Podcast', episode: 'Episode' }[r.type] || 'Spotify'));
    const isCur = r => S.current && S.current.type === r.type && S.current.id === r.id;
    if (S.recent.length) {
        box.innerHTML = S.recent.map(r => `
            <span class="sp-chip${isCur(r) ? ' active' : ''}">
                <button type="button" class="sp-chip-main" data-sp-key="${r.type}:${r.id}" title="${label(r)}">${label(r)}</button>
                <button type="button" class="sp-chip-x" data-sp-remove="${r.type}:${r.id}" aria-label="Forget ${label(r)}">
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                </button>
            </span>`).join('');
    } else {
        box.innerHTML = `<span class="sp-try">Try</span>` + this.SPOTIFY_STARTERS.map(r =>
            `<span class="sp-chip"><button type="button" class="sp-chip-main" data-sp-key="${r.type}:${r.id}">${label(r)}</button></span>`).join('');
    }
},

CAFE_TRACKS: [
    'h-PfBxoMq_4', // 4K Cozy Coffee Shop Piano Jazz
    'YACyyY64X-E', // Cozy Coffee Shop Ambience smooth jazz
    'gaGrHUekGrc', // Coffee Shop Sounds for Study
    'BywDOO99Ia0', // Coffee Shop Music relax jazz
    'vHcj3REfLc0', // 4K Cozy Coffee Shop
    'X5cG44D_6-o', // Autumn Coffee Shop Ambience jazz
    's_m1QKaQXVc', // STUDY WITH ME CAFE pomodoro
],

initCafeRadio() {
    const savedVol = parseInt(localStorage.getItem('pomodoro_cafe_volume'), 10);
    this.cafe = {
        player: null,
        ready: false,
        playing: false,
        idx: Math.floor(Math.random() * this.CAFE_TRACKS.length),
        volume: Number.isFinite(savedVol) ? Math.max(0, Math.min(100, savedVol)) : 60
    };

    const slider = document.getElementById('radio-volume');
    const playBtn = document.getElementById('radio-play');
    const nextBtn = document.getElementById('radio-next');
    const stopBtn = document.getElementById('btn-stop-all-ambient');

    if (slider) {
        slider.value = this.cafe.volume;
        slider.addEventListener('input', e => {
            this.cafe.volume = parseInt(e.target.value, 10) || 0;
            localStorage.setItem('pomodoro_cafe_volume', String(this.cafe.volume));
            if (this.cafe.player && this.cafe.ready) this.cafe.player.setVolume(this.cafe.volume);
            this._renderRadio();
        });
    }
    if (playBtn) playBtn.addEventListener('click', () => this.toggleCafeRadio());
    if (nextBtn) nextBtn.addEventListener('click', () => this.nextCafeTrack());
    if (stopBtn) stopBtn.addEventListener('click', () => { this.stopCafeRadio(); this.stopScape(); this.stopSpotify(); if (window.SpotifyAccount) SpotifyAccount.pauseHere(); });

    // No YouTube anything at boot — the API and the player are only fetched once
    // the ambience sheet is opened. Nothing to load, nothing that could sound off.
    this._renderRadio();
},

// Injects the IFrame API once, then builds the (paused) player. Called when the
// sheet opens: a player built inside a display:none panel never fires onReady,
// so building it lazily is also the only way it reliably initialises.
_ensureCafePlayer() {
    if (this.cafe.player) return;

    if (window.YT && window.YT.Player) { this._buildCafePlayer(); return; }

    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
    }
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); this._buildCafePlayer(); };
},

_buildCafePlayer() {
    if (this.cafe.player || !window.YT || !window.YT.Player) return;
    const frame = document.getElementById('radio-frame');
    if (!frame) return;

    this.cafe.player = new window.YT.Player('radio-frame', {
        width: '100%', height: '100%',
        videoId: this.CAFE_TRACKS[this.cafe.idx],
        playerVars: { autoplay: 0, controls: 1, playsinline: 1, rel: 0, iv_load_policy: 3 },
        events: {
            onReady: () => {
                this.cafe.ready = true;
                this.cafe.player.setVolume(this.cafe.volume);
                // Cued only. Playback waits for a click — never for a page load.
                // The one exception: an impatient click that landed before the
                // API finished loading, which is still a real user gesture.
                if (this.cafe.pendingPlay) { this.cafe.pendingPlay = false; this.playCafeRadio(); }
                this._renderRadio();
            },
            onStateChange: e => {
                if (e.data === window.YT.PlayerState.ENDED) { this.nextCafeTrack(); return; }
                if (e.data === window.YT.PlayerState.PLAYING) this.cafe.playing = true;
                if (e.data === window.YT.PlayerState.PAUSED)  this.cafe.playing = false;
                this._renderRadio();
            },
            onError: () => {
                // Dead or region-blocked video — roll on to the next one.
                this.nextCafeTrack();
            }
        }
    });
},

toggleCafeRadio() {
    if (this.cafe.playing) this.stopCafeRadio();
    else this.playCafeRadio();
},

playCafeRadio() {
    const c = this.cafe;
    this._ensureCafePlayer();
    // Not wired up yet — remember the intent and let onReady honour it.
    if (!c.player || !c.ready) { c.pendingPlay = true; this._renderRadio(); return; }
    c.player.setVolume(c.volume);
    c.player.playVideo();
    c.playing = true;
    this._renderRadio();
},

stopCafeRadio() {
    const c = this.cafe;
    c.pendingPlay = false;
    if (c.player && c.ready) c.player.pauseVideo();
    c.playing = false;
    this._renderRadio();
},

nextCafeTrack() {
    const c = this.cafe;
    c.idx = (c.idx + 1) % this.CAFE_TRACKS.length;
    if (!c.player || !c.ready) return;
    if (c.playing) c.player.loadVideoById(this.CAFE_TRACKS[c.idx]);
    else c.player.cueVideoById(this.CAFE_TRACKS[c.idx]);
    this._renderRadio();
},

// Single place that paints radio state, so the button, label and the little
// dot on the Sounds button can never disagree with each other.
_renderRadio() {
    const c = this.cafe;
    if (!c) return;
    const playing = !!c.playing;

    const card = document.getElementById('cafe-radio');
    if (card) card.classList.toggle('is-playing', playing);

    const btn = document.getElementById('radio-play');
    if (btn) {
        btn.classList.toggle('is-playing', playing);
        btn.setAttribute('aria-label', playing ? 'Pause coffee shop ambience' : 'Play coffee shop ambience');
    }

    const status = document.getElementById('radio-status');
    if (status) {
        status.textContent = playing ? 'Now playing · lo-fi cafe'
            : (c.pendingPlay ? 'Connecting to YouTube…' : (c.volume === 0 ? 'Muted' : 'Paused'));
    }

    const volLabel = document.getElementById('radio-vol-label');
    if (volLabel) volLabel.textContent = `${c.volume}%`;

    this._renderSoundsIndicator();
},

switchTab(target) {
    this.elements.tabs.forEach(t => {
        const on = t.dataset.tab === target;
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    this.elements.panels.forEach(p => p.classList.toggle('active', p.id === `panel-${target}`));
    document.body.classList.toggle('hide-logo', target !== 'timer');
    this._syncIndicators();
    if (target === 'stats') {
        this.renderStats();
        this.renderHeatmap();
        this.renderInsights();
        requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, 0)));
    }
    if (target === 'notes') {
        this.initNotebook();
    }
    if (target === 'medical' && window.MedicalModule) {
        window.MedicalModule.init();
    }
    if (target === 'friends') {
        this.loadSocial();
    }
},

    // ===================================
    // TIMER LOGIC
    // ===================================
setMode(mode, preserveTime = false) {
    const wasRunning = this.state.isRunning;
    if (this.state.isRunning) this.stopTimer();
    this.state.mode = mode;
    this.state.timeAdjustment = 0;
    this.state.adjustedTotal = null;
    this.elements.modeBtns.forEach(btn => btn.classList.toggle('active', btn.dataset.mode === mode));
    // Drives --mode-accent: the whole UI cools down on breaks and warms up for focus.
    document.body.dataset.mode = mode;
    this.updateRingGradient();
    this._syncIndicators();

    const m = mode === 'work' ? this.state.settings.work :
              mode === 'shortBreak' ? this.state.settings.short : this.state.settings.long;

    if (mode === 'flow') {
        if (!preserveTime) this.state.timeLeft = 0;
    } else if (!preserveTime || this.state.timeLeft <= 0) {
        this.state.timeLeft = m * 60;
    }
    // In Flow the skip button is "Finish": log what you did and take a break.
    const skipBtn = document.getElementById('btn-skip');
    if (skipBtn) {
        skipBtn.title = mode === 'flow' ? 'Finish — log this session' : 'Skip';
        skipBtn.setAttribute('aria-label', mode === 'flow' ? 'Finish and log this flow session' : 'Skip to next phase');
    }

    this.updateTimeDisplay();
    this.updateRing();

    let label = 'Focus Time';
    if (mode === 'shortBreak') label = 'Short Break';
    else if (mode === 'longBreak') label = 'Long Break';
    else if (mode === 'flow') label = 'Flow · counting up';
    this.elements.label.textContent = label;

    if (wasRunning) {
        const modeLabel = label;
        this.elements.label.textContent = '⏸ Timer paused';
        setTimeout(() => {
            if (this.elements.label.textContent === '⏸ Timer paused') {
                this.elements.label.textContent = modeLabel;
            }
        }, 1500);
    }

    const isTerea = this.state.settings.theme === 'terea';

    // Terea long break: shift ring to hot pink accent
    if (isTerea) {
        if (mode === 'longBreak') {
            document.body.style.setProperty('--accent', '#ff6eb4');
            document.body.style.setProperty('--accent-glow', 'rgba(255,110,180,0.45)');
        } else {
            document.body.style.setProperty('--accent', '#00d4c8');
            document.body.style.setProperty('--accent-glow', 'rgba(0,212,200,0.35)');
        }
    }

    if (mode === 'work') {
        // nothing extra
    } else if (isTerea) {
        // Terea: stretch prompt instead of breathing guide
        this.showTereaStretchPrompt(mode);
    }
},

showTereaStretchPrompt(mode) {
    const prompts = mode === 'longBreak' ? [
        'Stretch those quads 👑',
        'Hip flexors — hold 30s each side 💪',
        'Roll out those shoulders 🔥',
        'Full body stretch. You earned it. 💨'
    ] : [
        'Neck rolls. Left, right. 30 seconds. 💨',
        'Stand up, shake it out. Quick. 💪',
        'Glute squeeze, 10 reps. Right now. 🔥',
        'Deep breath. In... and out. ✨'
    ];
    const msg = prompts[Math.floor(Math.random() * prompts.length)];
    this.showToast(msg, mode === 'longBreak' ? 'Bouzoukia after this. 🎶' : 'Back in a minute.', '🧘‍♀️');
},

toggleTimer() {
    if (this.state.isRunning) {
        this.stopTimer();
        return;
    }

    if (this.state.mode === 'work' && !this.state.currentIntention && document.getElementById('intention-modal')) {
        const mod = document.getElementById('intention-modal');
        if (mod) {
            mod.style.display = 'flex';
            const inp = document.getElementById('intention-input');
            if (inp) inp.focus();
            return;
        }
    }

    this.startTimer();
},

    startTimer(isRestore = false) {
    if (this.state.timeLeft <= 0 && this.state.mode !== 'flow') {
        this.setMode(this.state.mode || 'work');
    }

    this._stopKiamos();

    // Ask for notification permission on a real start only — never on a page-load
    // restore, which isn't a user gesture. Starting the timer never starts audio:
    // the café radio is played from its own button and nowhere else.
    if (!isRestore && 'Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }

    this.state.isRunning = true;

    const reminder = document.getElementById('intention-reminder');
    if (reminder) {
        if (this.state.currentIntention) {
            reminder.textContent = `🎯 ${this.state.currentIntention}`;
            reminder.style.display = 'block';
        } else {
            reminder.style.display = 'none';
        }
    }

    this.renderSubtaskTracker();
    this.elements.container.classList.add('running');
    document.body.classList.add('timer-running');
    // Terea startup cascade animation
    if (this.state.settings.theme === 'terea') {
        const tereaEl = document.getElementById('terea-lights');
        if (tereaEl) {
            tereaEl.classList.add('starting');
            setTimeout(() => tereaEl.classList.remove('starting'), 1500);
        }
    }
		    this.showMotivationPop();
    if (this.elements.iconPlay) this.elements.iconPlay.style.display = 'none'; this.elements.btnStart.classList.add('running');
    if (this.elements.iconPause) this.elements.iconPause.style.display = 'block';

    const intMod = document.getElementById('intention-modal');
    if (intMod) intMod.style.display = 'none';

    this.saveSessionState();

        this.state.sessionStartTime = Date.now();
        this.state.sessionTotalSeconds = this.state.timeLeft;
        clearInterval(this.state.timer);
        if (this.state.mode === 'flow') {
            // Count up from wall-clock time; there is no end, you press Finish.
            this.state.timer = setInterval(() => {
                const elapsed = Math.floor((Date.now() - this.state.sessionStartTime) / 1000);
                this.state.timeLeft = this.state.sessionTotalSeconds + elapsed;
                this.saveSessionState();
                this.updateTimeDisplay();
                this.updateRing();
            }, 500);
            return;
        }
        this.state.timer = setInterval(() => {
            // Derive timeLeft from real wall-clock elapsed time so background
            // tab throttling never causes the timer to drift or run slow.
            const elapsed = Math.floor((Date.now() - this.state.sessionStartTime) / 1000);
            const before = this.state.timeLeft;
            this.state.timeLeft = Math.max(0, this.state.sessionTotalSeconds - elapsed);
            // Heads-up when crossing 5:00 left (never on a session that starts at 5:00 or less).
            if (before > 300 && this.state.timeLeft <= 300 && this.state.timeLeft > 0) this.fiveMinuteChime();
            this.saveSessionState();
            this.updateTimeDisplay();
            this.updateRing();
            if (this.state.timeLeft <= 0) {
                this.onTimerComplete();
            }
        }, 500); // Poll at 500ms so the display snaps within half a second of the real time
},

    stopTimer() {
        if (this.state.isRunning && this.state.mode === 'work' && this.state.sessionStartTime && this.state.timeLeft > 0) {
			      const elapsedSeconds = Math.floor((Date.now() - this.state.sessionStartTime) / 1000);
			      if (elapsedSeconds >= 30) {
					          const elapsedMinutes = Math.round(elapsedSeconds / 60);
					          this.recordSession(elapsedMinutes, 'focus');
					          const xpEarned = Math.max(1, Math.floor((elapsedMinutes / this.state.settings.work) * 15));
					          this.addXp(xpEarned);
					        }
			      this.state.sessionStartTime = null;
			    }
		this.state.isRunning = false;
    clearInterval(this.state.timer);
    this.saveSessionState();
    this.elements.container.classList.remove('running');
    document.body.classList.remove('timer-running');
    if (this.elements.iconPlay) this.elements.iconPlay.style.display = 'block';
    this.elements.btnStart.classList.remove('running');
    if (this.elements.iconPause) this.elements.iconPause.style.display = 'none';
    const reminder = document.getElementById('intention-reminder');
    if (reminder) reminder.style.display = 'none';
},

    resetTimer() {
        this.state.modeTimers[this.state.mode] = null;
        this.stopTimer();
        this.setMode(this.state.mode);
    },

    skipSession() {
        if (this.state.mode === 'flow') { this.finishFlow(); return; }
        const totalSecs = this.state.adjustedTotal || (this.state.settings.work * 60);
        this.state.elapsedFocusMinutes = Math.max(0, Math.round((totalSecs - this.state.timeLeft) / 60));
		this.state.timeLeft = 0;
		        this.stopTimer();
        this.onTimerComplete();
    },

    // Flow (count-up) finish: log the minutes as a focus session, then offer a
    // break sized to the work (Flowtime rule of thumb: about 1/5, 5-30 min).
    finishFlow() {
        const secs = this.state.timeLeft;
        if (this.state.isRunning) this.stopTimer();
        const mins = Math.round(secs / 60);
        if (secs < 60) {
            this.setMode('flow');
            this.showToast('Flow reset', 'Under a minute, so nothing was logged.', '⏱');
            return;
        }
        this.recordSession(mins, 'focus');
        this.addXp(Math.max(1, Math.round(mins / 25 * 15)));
        if (mins >= 10) { this.state.sessionsToday++; this.state.totalSessions++; }
        this.saveStats();
        const user = window.firebaseAuth?.currentUser;
        if (user) { this.saveToFirestore(user.uid); this.publishLeaderboard(user.uid); }
        localStorage.removeItem('pomodoro_session');
        this.playAudio(this.state.settings.sound);
        const brk = Math.min(30, Math.max(5, Math.round(mins / 5)));
        this.state.modeTimers.flow = null;
        this.setMode('shortBreak');
        this.state.timeLeft = brk * 60;
        this.state.adjustedTotal = brk * 60;
        this.updateTimeDisplay(); this.updateRing();
        this.updateSessionCounter();
        this.checkAchievements();
        const h = Math.floor(mins / 60), m = mins % 60;
        this.showToast(`${h ? h + ' h ' : ''}${m} min of flow logged`, `Take a ${brk}-minute break. Press start when you're ready.`, '✓');
        if (this.state.settings.autoStart) setTimeout(() => this.startTimer(), 1500);
    },

    adjustTimer(deltaSecs) {
        // Works paused too: the new time is simply where the timer resumes from.
        let newTime = this.state.timeLeft + deltaSecs;
        if (this.state.mode === 'flow') {
            if (this.state.timeLeft === 0 && deltaSecs < 0) return;
            newTime = Math.max(0, newTime);
            deltaSecs = newTime - this.state.timeLeft;
        }
        if (this.state.mode !== 'flow' && newTime < 10) return;

        if (!this.state.adjustedTotal) {
            this.state.adjustedTotal = (this.state.mode === 'work' ? this.state.settings.work :
                this.state.mode === 'shortBreak' ? this.state.settings.short : this.state.settings.long) * 60;
        }

        this.state.timeLeft = newTime;
        if (this.state.isRunning) {
            // Re-anchor the wall-clock baseline so the next interval tick doesn't overwrite the adjustment.
            this.state.sessionStartTime = Date.now();
            this.state.sessionTotalSeconds = newTime;
        }
        this.state.adjustedTotal += deltaSecs;
        this.state.timeAdjustment = (this.state.timeAdjustment || 0) + deltaSecs;

        this.updateTimeDisplay();
        this.updateRing();
        this.saveSessionState();

        const mins = Math.round(Math.abs(deltaSecs) / 60) || 1;
        const label = deltaSecs > 0 ? `+${mins} min added` : `−${mins} min removed`;
        this.showToast(label, 'Counted in your study time.', deltaSecs > 0 ? '⏩' : '⏪');
    },

    onTimerComplete() {
        this.stopTimer();
        localStorage.removeItem('pomodoro_session');
        this.playAudio(this.state.settings.sound);

        if (this.state.mode === 'work') {
            this.state.sessionsToday++;
            this.state.totalSessions++;
            if (this.state.settings.theme === 'terea') {
                this.state.tereaSessionsStreak = (this.state.tereaSessionsStreak || 0) + 1;
            } else {
                this.state.tereaSessionsStreak = 0;
            }
            this.updateRepCounter();
            this.addXp(15);
            this.saveStats();
	            const user = window.firebaseAuth?.currentUser; if (user) { this.saveToFirestore(user.uid); this.publishLeaderboard(user.uid); }
            const completedIntention = this.state.currentIntention;
            const effectiveMinutes = this.state.elapsedFocusMinutes != null
                ? this.state.elapsedFocusMinutes
                : Math.round((this.state.adjustedTotal || (this.state.settings.work * 60)) / 60);
            this.recordSession(effectiveMinutes, 'focus');

			        this.state.elapsedFocusMinutes = null;
            this.elements.container.classList.add('celebrating');
            this.elements.container.classList.add('timer-pulse');
            setTimeout(() => {
                this.elements.container.classList.remove('celebrating');
                this.elements.container.classList.remove('timer-pulse');
            }, 2000);
            this.createConfetti();
            if (this.state.settings.theme === 'terea') {
                const tereaToasts = [
                    ['25 λεπτά καθαρά. Τέρεα τώρα.', 'Η βασίλισσα τελείωσε.'],
                    ['Bouzoukia δεν χάνονται. Sessions μαζί.', 'Τελείωσες. 💨'],
                    ['Σήκω, τράβα, βγες έξω.', 'Queen mode locked in 👑']
                ];
                const [title, desc] = tereaToasts[Math.floor(Math.random() * tereaToasts.length)];
                this.showToast(title, desc, '💨');
                if (!this.state.settings.tereaLite) {
                    this.createSmokeParticles();
                    this.flashTereaComplete();
                }
                this.playAudio('smoke_break');
                setTimeout(() => this._playKiamos(), 800);

                const tereaLights = document.getElementById('terea-lights');
                if (tereaLights) {
                    tereaLights.classList.add('queen-locked');
                    setTimeout(() => tereaLights.classList.remove('queen-locked'), 5000);
                }
            }
// Auto-open journal with session prompt
setTimeout(() => {
    const journalPrompts = [
        "What did you accomplish this session?",
        "What are you most proud of from this session?",
        "Any blockers you want to note?",
        "One thing done. What's next?"
    ];
    const prompt = journalPrompts[Math.floor(Math.random() * journalPrompts.length)];
    this.openJournalPrompt(prompt);
}, 3000);
            // Fixed: unified 3-arg signature
            this.showSessionRecap(completedIntention, effectiveMinutes, 15);

            const nextMode = (this.state.currentRound % this.state.settings.rounds === 0) ? 'longBreak' : 'shortBreak';
            this.state.modeTimers.work = null;
            this.state.modeTimers[nextMode] = null;
            this.state.currentRound++;
            this.setMode(nextMode);
            this.sendNotification('Focus session complete!', nextMode === 'longBreak' ? 'Take a long break — you earned it.' : 'Take a short break.');
            if (this.state.settings.autoStart) setTimeout(() => this.startTimer(), 1500);
        } else {
            this.recordSession(
                this.state.mode === 'shortBreak' ? this.state.settings.short : this.state.settings.long,
                'break'
            );
            this.state.modeTimers.shortBreak = null;
            this.state.modeTimers.longBreak = null;
            this.state.modeTimers.work = null;
            this.setMode('work');
            this.sendNotification('Break over!', 'Time to focus.');
            if (this.state.settings.autoStart) setTimeout(() => this.startTimer(), 1500);
        }
       this.updateSessionCounter();
this.checkAchievements();

// Show end of day summary when daily goal is hit
if (this.state.mode !== 'work' && this.state.sessionsToday >= this.state.settings.dailyGoal) {
    setTimeout(() => this.showEndOfDaySummary(), 2500);
}
// Also show in evening (after 8pm) if they completed at least 2 sessions
const hour = new Date().getHours();
if (this.state.mode !== 'work' && hour >= 20 && this.state.sessionsToday >= 2) {
    setTimeout(() => this.showEndOfDaySummary(), 2500);
}
    },
saveSessionState() {
    localStorage.setItem('pomodoro_session', JSON.stringify({
        mode: this.state.mode,
        timeLeft: this.state.timeLeft,
        isRunning: this.state.isRunning,
        currentRound: this.state.currentRound,
        currentIntention: this.state.currentIntention,
        currentSubtasks: this.state.currentSubtasks,
        timeAdjustment: this.state.timeAdjustment,
        adjustedTotal: this.state.adjustedTotal,
        savedAt: Date.now()
    }));
},

restoreSessionState() {
    const raw = localStorage.getItem('pomodoro_session');
    if (!raw) return;

    try {
        const s = JSON.parse(raw);
        if (!s || !s.mode) return;

        this.state.mode = s.mode;
        this.state.currentRound = s.currentRound || this.state.currentRound;
        this.state.currentIntention = s.currentIntention || null;
        this.state.currentSubtasks = s.currentSubtasks || [];
        this.state.timeAdjustment = s.timeAdjustment || 0;
        this.state.adjustedTotal = s.adjustedTotal || null;

        // Flow keeps its own elapsed time (0:00 is valid, not "use the default").
        if (s.mode === 'flow') this.state.timeLeft = typeof s.timeLeft === 'number' ? s.timeLeft : 0;
        this.setMode(s.mode, true);

        if (s.mode === 'flow' && s.isRunning && s.savedAt && typeof s.timeLeft === 'number') {
            s.timeLeft += Math.max(0, Math.floor((Date.now() - s.savedAt) / 1000));
        }
        if (typeof s.timeLeft === 'number' && s.timeLeft > 0) {
            this.state.timeLeft = s.timeLeft;
            this.updateTimeDisplay();
            this.updateRing();
            if (s.isRunning) this.startTimer(true);
        }
    } catch (e) {}
},

    // ===================================
    // VISUALS & EFFECTS
    // ===================================
updateTimeDisplay() {
    const t = this.state.timeLeft;
    const s = t % 60;
    if (this.state.mode === 'flow' && t >= 3600) {
        const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60);
        this.elements.time.textContent = `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    } else {
        const m = Math.floor(t / 60);
        this.elements.time.textContent = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    this.elements.time.classList.toggle('time-long', this.elements.time.textContent.length > 5);
    document.title = `${this.elements.time.textContent} - Pomodoro`;
},

    updateRing() {
        const total = this.state.adjustedTotal || ((this.state.mode === 'work' ? this.state.settings.work :
                this.state.mode === 'shortBreak' ? this.state.settings.short : this.state.settings.long) * 60);
        let p = total > 0 ? Math.min(1, this.state.timeLeft / total) : 1;
        if (this.state.mode === 'flow') {
            // Fills up once per focus length (e.g. every 25 min), then starts a new lap.
            const lap = this.state.settings.work * 60;
            p = this.state.timeLeft === 0 ? 0 : ((this.state.timeLeft % lap) || lap) / lap;
        }
        const offset = 753.98 - (p * 753.98);
        this.elements.progress.setAttribute('stroke-dashoffset', offset);
        if (this.elements.glow) this.elements.glow.setAttribute('stroke-dashoffset', offset);

        // Warning pulse in the last 60 seconds of a work session
        if (this.state.mode === 'work' && this.state.timeLeft <= 60 && this.state.isRunning) {
            this.elements.container.classList.add('timer-warning');
        } else {
            this.elements.container.classList.remove('timer-warning');
        }
        this.updateTereaLights();
    },

    updateSessionCounter() {
        const total = this.state.settings.rounds;
        let current = this.state.currentRound % total || total;
        this.elements.sessionText.textContent = `Session ${current} of ${total}`;

        this.elements.sessionDots.innerHTML = '';
        const completedInCycle = (this.state.currentRound - 1) % total;
        const isTerea = this.state.settings.theme === 'terea';
        for (let i = 1; i <= total; i++) {
            if (isTerea) {
                const s = document.createElement('span');
                s.textContent = i <= completedInCycle ? '●' : '○';
                s.style.opacity = i <= completedInCycle ? '1' : '0.3';
                s.style.fontSize = '0.9rem';
                this.elements.sessionDots.appendChild(s);
            } else {
                const d = document.createElement('div');
                d.className = 'dot' + (i <= completedInCycle ? ' active' : '');
                this.elements.sessionDots.appendChild(d);
            }
        }
        this.updateRepCounter();
    },

updateRepCounter() {
    const el = document.getElementById('rep-counter');
    if (!el) return;
    const show = !!this.state.settings.repCounter && !document.body.classList.contains('minimal-mode');
    el.style.display = show ? 'inline-flex' : 'none';
    if (show) el.textContent = `${this.state.sessionsToday} × 💪`;
},
	renderSubtaskTracker() {
    const tracker = document.getElementById('subtask-tracker');
    if (!tracker) return;
    tracker.innerHTML = '';
    if (!this.state.currentSubtasks || this.state.currentSubtasks.length === 0) {
        tracker.classList.remove('visible');
        return;
    }
    tracker.classList.add('visible');
    this.state.currentSubtasks.forEach((task, idx) => {
        const el = document.createElement('div');
        el.className = 'subtask-tracker-item' + (task.done ? ' done' : '');
        el.innerHTML = `
            <div class="subtask-check">${task.done ? '✓' : ''}</div>
            <span>${task.text.replace(/</g,'&lt;')}</span>
        `;
el.addEventListener('click', () => {
    this.state.currentSubtasks[idx].done = !this.state.currentSubtasks[idx].done;
    this.renderSubtaskTracker();
        });
        tracker.appendChild(el);
    });
},

  showMotivationPop() {
		const theme   = this.state.settings.theme;
		const isPink  = theme === 'pink';
		const isTerea = theme === 'terea';

		const msgs = isTerea
			? [
				'Gym mode activated 💨',
				'Lock in. No distractions. 🔥',
				'Bouzoukia after this 🎶',
				'Queen of focus 👑',
				'Deep work energy ✨',
				'Terea mode activated 💨'
			]
			: isPink
			? [
				'Soft focus. Strong results.',
				'You are doing amazing',
				'Gentle mode — fully locked in 🌸',
				'Soft focus, strong heart',
				'You’ve got this — always'
			]
			: [
				'You got this!',
				'Lock in!',
				'Focus mode ON',
				'Deep work time',
				'You are amazing!',
				'In the zone!'
			];

		const el = document.createElement('div');
		el.className = 'motivation-pop';
		el.textContent = msgs[Math.floor(Math.random() * msgs.length)];
		document.body.appendChild(el);

		setTimeout(() => el.remove(), 2800);
	},
    createConfetti() {
        const isTerea = this.state.settings.theme === 'terea';
        const colors = isTerea
            ? ['#00d4c8', '#80fff9', '#00a89e', '#ffffff', '#00e8da']
            : [this.state.accents[this.state.settings.accent], '#ffffff', '#ffca28', '#4ecdc4'];
        for (let i = 0; i < 30; i++) {
            const p = document.createElement('div');
            p.className = 'confetti-particle';
            p.style.background = colors[Math.floor(Math.random() * colors.length)];
            const cx = (Math.random() - 0.5) * 400;
            const cy = (Math.random() - 0.5) * 400 - 100;
            p.style.setProperty('--cx', `${cx}px`);
            p.style.setProperty('--cy', `${cy}px`);
            this.elements.container.appendChild(p);
            setTimeout(() => p.remove(), 1200);
        }
    },

    createSmokeParticles() {
        const container = this.elements.container;
        if (!container) return;
        for (let i = 0; i < 12; i++) {
            const s = document.createElement('div');
            s.className = 'smoke-particle';
            const size = 12 + Math.random() * 20;
            s.style.width = size + 'px';
            s.style.height = size + 'px';
            s.style.left = (30 + Math.random() * 220) + 'px';
            s.style.bottom = '20px';
            s.style.setProperty('--dur', (1.5 + Math.random() * 1.5) + 's');
            s.style.animationDelay = (Math.random() * 0.8) + 's';
            container.appendChild(s);
            setTimeout(() => s.remove(), 3200);
        }
    },

    flashTereaComplete() {
        const el = document.createElement('div');
        el.className = 'terea-flash';
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 1300);
    },

    // ===================================
    // AUDIO & MOODS
    // ===================================

    _playKiamos() {
        if (!this._tereaAudio) {
            this._tereaAudio = new Audio('Kiamos.mp3');
            this._tereaAudio.loop = false;
            this._tereaAudio.volume = 0.78;
            this._tereaAudio.addEventListener('ended', () => this._hideKiamosBar());
        }
        this._tereaAudio.currentTime = 0;
        this._tereaAudio.play().catch(() => {});
        this._showKiamosBar();
    },

    _stopKiamos() {
        if (this._tereaAudio) {
            this._tereaAudio.pause();
            this._tereaAudio.currentTime = 0;
        }
        this._hideKiamosBar();
    },

    _showKiamosBar() {
        let bar = document.getElementById('kiamos-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'kiamos-bar';
            bar.innerHTML = `<span>🎵 Kiamos</span><button id="kiamos-stop" title="Stop">✕</button>`;
            document.body.appendChild(bar);
            document.getElementById('kiamos-stop').addEventListener('click', () => this._stopKiamos());
        }
        bar.classList.add('visible');
    },

    _hideKiamosBar() {
        const bar = document.getElementById('kiamos-bar');
        if (bar) bar.classList.remove('visible');
    },

    playAudio(type) {
    if (type === 'none') return;
    try {
        if (!this.toneCtx) this.toneCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (this.toneCtx.state === 'suspended') this.toneCtx.resume();
        const tCtx = this.toneCtx;
        const t = tCtx.currentTime;

        if (type === 'bell') {
            const o = tCtx.createOscillator(), g = tCtx.createGain();
            o.frequency.setValueAtTime(800, t);
            o.frequency.exponentialRampToValueAtTime(300, t + 1.5);
            g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.01, t + 2);
            o.connect(g).connect(tCtx.destination); o.start(t); o.stop(t + 2);

        } else if (type === 'digital') {
            for (let i = 0; i < 3; i++) {
                const o = tCtx.createOscillator(), g = tCtx.createGain();
                o.type = 'square'; o.frequency.value = 1200;
                g.gain.setValueAtTime(0.1, t + i * 0.15);
                g.gain.exponentialRampToValueAtTime(0.01, t + i * 0.15 + 0.1);
                o.connect(g).connect(tCtx.destination);
                o.start(t + i * 0.15); o.stop(t + i * 0.15 + 0.12);
            }

        } else if (type === 'zen') {
            const o = tCtx.createOscillator(), g = tCtx.createGain();
            o.type = 'sine'; o.frequency.value = 432;
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(0.3, t + 0.5);
            g.gain.exponentialRampToValueAtTime(0.01, t + 4);
            o.connect(g).connect(tCtx.destination); o.start(t); o.stop(t + 4.5);

        } else if (type === 'chime') {
            // Three ascending chime tones
            const freqs = [523, 659, 784];
            freqs.forEach((freq, i) => {
                const o = tCtx.createOscillator(), g = tCtx.createGain();
                o.type = 'sine'; o.frequency.value = freq;
                g.gain.setValueAtTime(0, t + i * 0.25);
                g.gain.linearRampToValueAtTime(0.3, t + i * 0.25 + 0.05);
                g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.25 + 1.2);
                o.connect(g).connect(tCtx.destination);
                o.start(t + i * 0.25); o.stop(t + i * 0.25 + 1.3);
            });

              } else if (type === 'cute') {
        const cuteNotes = [523, 659, 784, 1047, 1319];
        cuteNotes.forEach((freq, i) => {
          const oc = tCtx.createOscillator(), gc = tCtx.createGain();
          oc.type = 'sine';
          oc.frequency.value = freq;
          gc.gain.setValueAtTime(0, t + i * 0.12);
          gc.gain.linearRampToValueAtTime(0.22, t + i * 0.12 + 0.04);
          gc.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.5);
          oc.connect(gc).connect(tCtx.destination);
          oc.start(t + i * 0.12);
          oc.stop(t + i * 0.12 + 0.55);
        });
        const popc = tCtx.createOscillator(), pgc = tCtx.createGain();
        popc.type = 'sine';
        popc.frequency.setValueAtTime(1800, t + 0.7);
        popc.frequency.exponentialRampToValueAtTime(400, t + 0.9);
        pgc.gain.setValueAtTime(0.25, t + 0.7);
        pgc.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
        popc.connect(pgc).connect(tCtx.destination);
        popc.start(t + 0.7);
        popc.stop(t + 1.2);
} else if (type === 'sw_theme') {
            // Short 3-note Force theme motif
            const notes = [
                { f: 246.94, d: 0,    l: 0.4 },
                { f: 329.63, d: 0.45, l: 0.4 },
                { f: 392.00, d: 0.9,  l: 0.8 }
            ];
            notes.forEach(({ f, d, l }) => {
                const o = tCtx.createOscillator(), g = tCtx.createGain();
                o.type = 'sine'; o.frequency.value = f;
                g.gain.setValueAtTime(0, t + d);
                g.gain.linearRampToValueAtTime(0.35, t + d + 0.06);
                g.gain.setValueAtTime(0.35, t + d + l - 0.1);
                g.gain.exponentialRampToValueAtTime(0.001, t + d + l);
                o.connect(g).connect(tCtx.destination);
                o.start(t + d); o.stop(t + d + l + 0.05);
            });

        } else if (type === 'bouzoukia_riff') {
            // Short Phrygian Dominant riff (E F G# A B — Greek/bouzoukia flavour)
            const riff = [
                { f: 329.63, d: 0,    l: 0.22 },
                { f: 349.23, d: 0.24, l: 0.16 },
                { f: 415.30, d: 0.42, l: 0.22 },
                { f: 440.00, d: 0.66, l: 0.18 },
                { f: 493.88, d: 0.86, l: 0.32 },
                { f: 440.00, d: 1.2,  l: 0.20 },
                { f: 329.63, d: 1.44, l: 0.55 }
            ];
            riff.forEach(({ f, d, l }) => {
                const o = tCtx.createOscillator(), filt = tCtx.createBiquadFilter(), g = tCtx.createGain();
                o.type = 'sawtooth'; o.frequency.value = f;
                filt.type = 'lowpass'; filt.frequency.value = 2200; filt.Q.value = 1.5;
                g.gain.setValueAtTime(0, t + d);
                g.gain.linearRampToValueAtTime(0.18, t + d + 0.02);
                g.gain.setValueAtTime(0.18, t + d + l - 0.04);
                g.gain.exponentialRampToValueAtTime(0.001, t + d + l);
                o.connect(filt).connect(g).connect(tCtx.destination);
                o.start(t + d); o.stop(t + d + l + 0.05);
            });

        } else if (type === 'smoke_break') {
            // Lighter flick: short noise burst
            const nBuf = tCtx.createBuffer(1, tCtx.sampleRate * 0.08, tCtx.sampleRate);
            const nd = nBuf.getChannelData(0);
            for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
            const nSrc = tCtx.createBufferSource(), nFilt = tCtx.createBiquadFilter(), nG = tCtx.createGain();
            nSrc.buffer = nBuf; nFilt.type = 'bandpass'; nFilt.frequency.value = 4000; nFilt.Q.value = 0.8;
            nG.gain.setValueAtTime(0.25, t); nG.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
            nSrc.connect(nFilt).connect(nG).connect(tCtx.destination);
            nSrc.start(t); nSrc.stop(t + 0.12);

            // Exhale: low noise swell
            const eBuf = tCtx.createBuffer(1, tCtx.sampleRate * 1.2, tCtx.sampleRate);
            const ed = eBuf.getChannelData(0);
            for (let i = 0; i < ed.length; i++) ed[i] = Math.random() * 2 - 1;
            const eSrc = tCtx.createBufferSource(), eFilt = tCtx.createBiquadFilter(), eG = tCtx.createGain();
            eSrc.buffer = eBuf; eFilt.type = 'lowpass'; eFilt.frequency.value = 400;
            eG.gain.setValueAtTime(0, t + 0.15); eG.gain.linearRampToValueAtTime(0.09, t + 0.5);
            eG.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
            eSrc.connect(eFilt).connect(eG).connect(tCtx.destination);
            eSrc.start(t + 0.15); eSrc.stop(t + 1.5);
        }
    } catch (e) { console.error("Audio error", e); }
},

    // ===================================
    // TOASTS — single canonical versions
    // ===================================
    showToast(title, desc, icon = '✅') {
        const c = document.getElementById('toast-container');
        const t = document.createElement('div');
        t.className = 'toast';
        t.innerHTML = `
            <div class="toast-icon">${icon}</div>
            <div class="toast-content">
                <div class="toast-title">${title}</div>
                <div class="toast-desc">${desc}</div>
            </div>
        `;
        c.appendChild(t);
        setTimeout(() => {
            t.classList.add('hiding');
            setTimeout(() => t.remove(), 300);
        }, 4000);
    },

    showSessionRecap(intention, durationMinutes, xpGained) {
        const quotes = ["Locked in.", "Flow achieved.", "One more?", "Deep work done.", "Focus unlocked."];
        const quote = quotes[Math.floor(Math.random() * quotes.length)];
        const c = document.getElementById('toast-container');
        const t = document.createElement('div');
        t.className = 'toast toast-recap';
        t.innerHTML = `
            <div class="toast-content" style="width: 100%;">
                <div class="toast-title">Session Complete · ${quote}</div>
                <div class="toast-desc">
                    ${intention ? `<strong>Focus:</strong> ${intention.replace(/</g,'&lt;')}<br>` : ''}
                    <strong>Duration:</strong> ${durationMinutes}m<br>
                    <strong>XP:</strong> +${xpGained || 15} XP
                </div>
            </div>
        `;
        c.appendChild(t);
        setTimeout(() => {
            t.classList.add('hiding');
            setTimeout(() => t.remove(), 300);
        }, 6000);
    },

    sendNotification(title, body) {
        if (!('Notification' in window)) return;
        if (Notification.permission === 'granted') {
            new Notification(title, { body, icon: 'data:image/svg+xml,<svg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 100 100\'><text y=\'.9em\' font-size=\'90\'>🍅</text></svg>' });
        } else if (Notification.permission !== 'denied') {
            Notification.requestPermission().then(p => {
                if (p === 'granted') new Notification(title, { body });
            });
        }
    },

    // ===================================
    // SETTINGS & DATA
    // ===================================
    loadSettings() {
        const s = localStorage.getItem('pomodoro_settings');
        if (s) this.state.settings = { ...this.state.settings, ...JSON.parse(s) };
        const v = localStorage.getItem('pomodoro_ambient_vol');
        if (v) this.state.ambientVolume = parseInt(v);

        document.getElementById('setting-work').value = this.state.settings.work;
        document.getElementById('setting-short').value = this.state.settings.short;
        document.getElementById('setting-long').value = this.state.settings.long;
        document.getElementById('setting-rounds').value = this.state.settings.rounds;
        document.getElementById('setting-daily-goal').value = this.state.settings.dailyGoal;
        document.getElementById('setting-sound').value = this.state.settings.sound;

        if (this.elements.swMusicInput) this.elements.swMusicInput.checked = this.state.settings.swMusic;
        if (this.elements.ambientVolInput) this.elements.ambientVolInput.value = this.state.ambientVolume;
        const autoStartEl = document.getElementById('setting-auto-start');
        if (autoStartEl) autoStartEl.checked = !!this.state.settings.autoStart;
        const repEl = document.getElementById('setting-rep-counter');
        if (repEl) repEl.checked = !!this.state.settings.repCounter;
        const tereaLiteEl = document.getElementById('setting-terea-lite');
        if (tereaLiteEl) tereaLiteEl.checked = !!this.state.settings.tereaLite;
        const catGameEl = document.getElementById('setting-cat-game');
        if (catGameEl) catGameEl.checked = !!this.state.settings.catGame;
        const uiSoundsEl = document.getElementById('setting-ui-sounds');
        if (uiSoundsEl) uiSoundsEl.checked = this.state.settings.uiSounds !== false;
        const chimeEl = document.getElementById('setting-five-min-chime');
        if (chimeEl) chimeEl.checked = this.state.settings.fiveMinChime !== false;
        const albumEl = document.getElementById('setting-album-colors');
        if (albumEl) albumEl.checked = this.state.settings.albumColors !== false;
		this.setWallpaper(this.state.settings.wallpaper);
    },

    saveSettings() {
        this.state.settings.work = parseInt(document.getElementById('setting-work').value);
        this.state.settings.short = parseInt(document.getElementById('setting-short').value);
        this.state.settings.long = parseInt(document.getElementById('setting-long').value);
        this.state.settings.rounds = parseInt(document.getElementById('setting-rounds').value);
        this.state.settings.dailyGoal = parseInt(document.getElementById('setting-daily-goal').value);
        this.state.settings.sound = document.getElementById('setting-sound').value;
        if (this.elements.swMusicInput) this.state.settings.swMusic = this.elements.swMusicInput.checked;
        const autoStartEl = document.getElementById('setting-auto-start');
        if (autoStartEl) this.state.settings.autoStart = autoStartEl.checked;
        const repEl = document.getElementById('setting-rep-counter');
        if (repEl) this.state.settings.repCounter = repEl.checked;
        const tereaLiteEl = document.getElementById('setting-terea-lite');
        if (tereaLiteEl) this.state.settings.tereaLite = tereaLiteEl.checked;
        const catGameEl = document.getElementById('setting-cat-game');
        if (catGameEl) this.state.settings.catGame = catGameEl.checked;
        const uiSoundsEl = document.getElementById('setting-ui-sounds');
        if (uiSoundsEl) this.state.settings.uiSounds = uiSoundsEl.checked;
        const chimeEl = document.getElementById('setting-five-min-chime');
        if (chimeEl) this.state.settings.fiveMinChime = chimeEl.checked;
        const albumEl = document.getElementById('setting-album-colors');
        if (albumEl) this.state.settings.albumColors = albumEl.checked;
        if (this._refreshAlbum) this._refreshAlbum();
        this.updateRepCounter();
        localStorage.setItem('pomodoro_settings', JSON.stringify(this.state.settings));
        this.renderStats();
        const user = window.firebaseAuth?.currentUser;
if (user) this.saveToFirestore(user.uid);
    },

    loadStats() {
        const todayStr = new Date().toDateString();
        const savedDate = localStorage.getItem('pomodoro_date');

        if (savedDate !== todayStr) {
            this.state.sessionsToday = 0;
            localStorage.setItem('pomodoro_date', todayStr);
        } else {
            this.state.sessionsToday = parseInt(localStorage.getItem('pomodoro_today')) || 0;
        }

        this.state.totalSessions = parseInt(localStorage.getItem('pomodoro_total')) || 0;
        this.state.xp = parseInt(localStorage.getItem('pomodoro_xp')) || 0;
        this.updateLevel();

        const h = localStorage.getItem('pomodoro_history');
        if (h) this.state.history = JSON.parse(h);
    },

    saveStats() {
        localStorage.setItem('pomodoro_today', this.state.sessionsToday);
        localStorage.setItem('pomodoro_total', this.state.totalSessions);
        localStorage.setItem('pomodoro_xp', this.state.xp);
        this.renderStats();
    },

    recordSession(duration, type) {
this.state.history.push({
    date: new Date().toISOString(),
    duration: duration,
    type: type,
    intention: type === 'focus' ? this.state.currentIntention : null,
    label: type === 'focus' ? this.sessionLabel || null : null
});
        if (type === 'focus') {
            this.state.currentIntention = null;
            // Remember which songs were playing during this session (for share cards).
            if (window.SpotifyAccount) SpotifyAccount.captureFocusSession(Date.now() - duration * 60000, Date.now());
        }
        const inp = document.getElementById('intention-input');
        if (inp) inp.value = '';
		document.querySelectorAll('.subtask-input').forEach(i => i.value = '');
        localStorage.setItem('pomodoro_history', JSON.stringify(this.state.history));
    },

    addXp(amount) {
        this.state.xp += amount;
        this.updateLevel();
        this.saveStats();
    },

    updateLevel() {
        const cl = this.state.level;
        this.state.level = Math.floor(Math.sqrt(this.state.xp / 50)) + 1;
        const currentLevelXpDist = 50 * Math.pow(this.state.level - 1, 2);
        const nextLevelXpDist = 50 * Math.pow(this.state.level, 2);
        const xpInLevel = this.state.xp - currentLevelXpDist;
        const xpRequired = nextLevelXpDist - currentLevelXpDist;
        const pct = (xpInLevel / xpRequired) * 100;

        const ranks = ['Novice', 'Apprentice', 'Adept', 'Expert', 'Master', 'Grandmaster', 'Legend'];
        const tereaRanks = ['Warm Up 🏃‍♀️', 'Lifting Queen 💪', 'Cardio Goddess 🔥', 'Greek Goddess ✨', 'Bouzoukia Star 🎶', 'Queen of Queens 👑', 'Τέρεα Legend 💨'];

        const theme = this.state.settings.theme;
        const rankArr = theme === 'terea' ? tereaRanks : ranks;
        const rankName = rankArr[Math.min(this.state.level - 1, rankArr.length - 1)];

        if (this.elements.lvlRank) this.elements.lvlRank.textContent = `${rankName} (Lvl ${this.state.level})`;
        if (this.elements.lvlXp) this.elements.lvlXp.textContent = `${xpInLevel} / ${xpRequired} XP to Lvl ${this.state.level + 1}`;
        if (this.elements.lvlFill) this.elements.lvlFill.style.width = `${pct}%`;

        const rD = document.getElementById('stat-rank-display');
        if (rD) rD.textContent = rankName;

        if (this.state.level > cl && cl > 0) {
            if (this.state.settings.theme === 'terea') {
                this.showToast('Επίπεδο ανέβηκε! 👑', rankName, '💨');
            } else {
                this.showToast('Level Up!', `You've reached Level ${this.state.level}: ${rankName}`, '⭐');
            }
        }
    },

    // ===================================
    // THEMES & APPEARANCE
    // ===================================
updateTheme() {
		const theme  = this.state.settings.theme;
		const isPink    = theme === 'pink';
		const isTerea   = theme === 'terea';
		const isMedical = theme === 'medical';

		document.body.classList.toggle('theme-pink',     isPink);
		document.body.classList.toggle('theme-terea',    isTerea);
		document.body.classList.toggle('theme-medical',  isMedical);
		document.body.classList.toggle('minimal-mode',   isPink || isTerea);

		// Sync theme-card active state
		document.querySelectorAll('.theme-card').forEach(btn => {
			btn.classList.toggle('active', btn.dataset.theme === theme);
		});

		if (isPink) {
			document.body.style.setProperty('--accent', '#ff6eb4');
			document.body.style.setProperty('--accent-glow', 'rgba(255,110,180,0.5)');
			document.body.style.setProperty('--accent-glow-intense', 'rgba(255,110,180,0.85)');
		} else if (isTerea) {
			document.body.style.setProperty('--accent', '#00d4c8');
			document.body.style.setProperty('--accent-glow', 'rgba(0,212,200,0.35)');
			document.body.style.setProperty('--accent-glow-intense', 'rgba(0,212,200,0.75)');
		} else if (isMedical) {
			document.body.style.removeProperty('--accent');
			document.body.style.removeProperty('--accent-glow');
			document.body.style.removeProperty('--accent-glow-intense');
		} else {
			this.setAccent(this.state.settings.accent);
		}

		this.checkBouzoukiaHours();
		this.setWallpaper(this.state.settings.wallpaper);
		this.updateLogo();
		this.updateLevel();
		this.updateTereaLights();
		this.updateRepCounter();

		// Show Terea Lite option only in Terea mode
		const tereaLiteRow = document.getElementById('row-terea-lite');
		if (tereaLiteRow) tereaLiteRow.style.display = isTerea ? 'flex' : 'none';

		// Medical theme — swap quotes to med student flavour
		const quoteEl = document.getElementById('quote-text');
		if (isMedical && quoteEl) {
			const medQuotes = [
				'The good physician treats the disease. The great physician treats the patient.',
				'Medicine is a science of uncertainty and an art of probability.',
				'Every patient is a teacher. Every case is a lesson.',
				'Study hard. The life you save may depend on it.',
				'Diagnosis is the first step. Understanding is the destination.',
				'Sleep is a luxury. Knowledge is not.',
			];
			const chosen = medQuotes[Math.floor(Math.random() * medQuotes.length)];
			quoteEl.textContent = chosen;
			const bubble = document.getElementById('cat-bubble-text');
			if (bubble) bubble.textContent = chosen;
		}

		// ECG canvas — start in medical, stop otherwise
		if (window.MedicalModule) {
			if (isMedical) window.MedicalModule.startECG();
			else window.MedicalModule.stopECG();
		}

		this._syncIndicators();
		requestAnimationFrame(() => this._syncIndicators());
		// Album colours only belong to the Normal theme.
		if (this._refreshAlbum) this._refreshAlbum();

		// Force button gradient repaint — CSS gradients with vars sometimes don't update smoothly.
		const btn = document.getElementById('btn-play');
		if (btn) {
			btn.style.opacity = '0.99';
			btn.offsetHeight; // force reflow
			btn.style.opacity = '';
		}
	},

checkBouzoukiaHours() {
    const hour = new Date().getHours();
    const isNight = hour >= 22 || hour < 4;
    const isTerea = this.state.settings.theme === 'terea';
    document.body.classList.toggle('bouzoukia-hours', isTerea && isNight);
},

updateTereaLights() {
    const lights = document.getElementById('terea-lights');
    if (!lights) return;
    const isTerea = this.state.settings.theme === 'terea';
    if (!isTerea) { lights.style.display = 'none'; return; }
    lights.style.display = 'flex';

    const els = lights.querySelectorAll('.terea-light');
    const total = (this.state.mode === 'work'
        ? this.state.settings.work
        : this.state.mode === 'shortBreak'
        ? this.state.settings.short
        : this.state.settings.long) * 60;
    let p = total > 0 ? this.state.timeLeft / total : 1;
    if (this.state.mode === 'flow') {
        // Count-up: lights drain once per focus length, then refill.
        const lap = this.state.settings.work * 60;
        p = this.state.timeLeft === 0 ? 1 : 1 - (((this.state.timeLeft % lap) || lap) / lap);
    }

    // Light 0 = top, light 3 = bottom; fill from bottom (3→0) as session starts,
    // dim from top (0→3) as time passes.
    els.forEach((el, i) => {
        // light i is ON while p > i/4  (quarter thresholds from top)
        const threshold = (3 - i) / 4;
        if (p > threshold) {
            el.classList.remove('dimming');
            el.classList.add('lit');
        } else if (p > threshold - 0.15) {
            el.classList.remove('lit');
            el.classList.add('dimming');
        } else {
            el.classList.remove('lit', 'dimming');
        }
    });

    const label = document.getElementById('terea-label');
    if (label) {
        if (!this.state.isRunning && this.state.timeLeft === total) {
            label.textContent = 'Queen Mode 💨';
        } else if (p > 0.75) {
            label.textContent = 'Locked In 🔒';
        } else if (p > 0.5) {
            label.textContent = 'Halfway There 💪';
        } else if (p > 0.25) {
            label.textContent = 'Almost Done 🔥';
        } else {
            label.textContent = 'Final Push 👑';
        }
    }
},

setThemePreview(theme) {
    this.state.settings.theme = theme;
    this.saveSettings();
    this.updateTheme();
},

    setAccent(colorName) {
        if (!this.state.accents[colorName]) return;
        this.state.settings.accent = colorName;
        const hex = this.state.accents[colorName];
        document.body.style.setProperty('--accent', hex);
        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) metaTheme.content = hex;
        		this.elements.colorBtns.forEach(btn => btn.classList.toggle('active', btn.dataset.color === colorName));
				this.updateRingGradient();
    },

    setSaber(colorName) {
        if (!this.state.saberColors || !this.state.saberColors[colorName]) return;
        this.state.settings.saber = colorName;
        if (this.elements.saberBtns) this.elements.saberBtns.forEach(btn => btn.classList.toggle('active', btn.dataset.color === colorName));
        this.saveSettings();
    },

 setWallpaper(wpId) {
    if (!wpId) return; // guard against undefined
    this.state.settings.wallpaper = wpId;
    this.elements.wpBtns.forEach(btn => btn.classList.toggle('active', btn.dataset.wp === wpId));

    const layer = document.getElementById('wallpaper-layer');
    if (!layer) return;

    // Scenes are shown at full strength under a reading scrim (see .has-scene);
    // photos from Unsplash, credited in the corner while shown.
    const presets = {
        scene_cafe: { url: 'https://images.unsplash.com/photo-1775179424139-bd65d79c132e?w=1920&q=80&auto=format&fit=crop', credit: 'Jerry Chen' },
        scene_booth: { url: 'https://images.unsplash.com/photo-1759301495161-31027c795358?w=1920&q=80&auto=format&fit=crop', credit: 'Nimal Mathew' },
        scene_library: { url: 'https://images.unsplash.com/photo-1747515203898-2df8f083f417?w=1920&q=80&auto=format&fit=crop', credit: 'Sir Simo' },
        scene_desk: { url: 'https://images.unsplash.com/photo-1751200065687-a126e7c304da?w=1920&q=80&auto=format&fit=crop', credit: 'Zoshua Colah' },
        scene_night: { url: 'https://images.unsplash.com/photo-1758649863410-2d35a9d36f70?w=1920&q=80&auto=format&fit=crop', credit: 'Maximilian Bungart' },
        preset_forest: { url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=1920&q=80' },
        preset_space:  { url: 'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?w=1920&q=80' }
    };

    layer.style.backgroundImage = 'none';
    document.body.classList.toggle('has-scene', wpId !== 'default');
    const credit = document.getElementById('scene-credit');
    if (credit) {
        const c = presets[wpId] && presets[wpId].credit;
        credit.hidden = !c;
        if (c) credit.innerHTML = `Photo: ${c} / <a href="https://unsplash.com/?utm_source=pomodoro_focus&utm_medium=referral" target="_blank" rel="noopener noreferrer">Unsplash</a>`;
    }

    if (wpId === 'default') {
        // cleared above
    } else if (presets[wpId]) {
        // Fade in only once the photo has actually arrived, so it never pops in half-drawn.
        const url = presets[wpId].url;
        layer.classList.add('is-loading');
        const pre = new Image();
        pre.onload = pre.onerror = () => {
            if (this.state.settings.wallpaper !== wpId) return;
            layer.style.backgroundImage = `url('${url}')`;
            layer.classList.remove('is-loading');
        };
        pre.src = url;
    } else if (wpId.startsWith('wp_')) {
        const req = indexedDB.open('pomodoro_db', 1);
        req.onsuccess = (e) => {
            const db = e.target.result;
            const tx = db.transaction('wallpapers', 'readonly');
            const getReq = tx.objectStore('wallpapers').get(wpId);
            getReq.onsuccess = () => {
                if (getReq.result) layer.style.backgroundImage = `url(${getReq.result.data})`;
            };
        };
    }
    this.saveSettings();
},

    // ===================================
    // UI RENDERING
    // ===================================
    updateLogo() {
        const title = document.getElementById('logo-title');
        const subtitle = document.getElementById('logo-subtitle');
        const theme = this.state.settings.theme;
        if (theme === 'terea') {
            if (title) title.textContent = 'TEREA FOCUS';
            if (subtitle) subtitle.textContent = 'Terea mode. Queen focus only. 💨';
        } else {
            if (title) title.textContent = 'Pomodoro Focus';
            if (subtitle) subtitle.textContent = '';
        }
        this.renderNotes();
    },

    rotateQuote() {
        const text = document.getElementById('quote-text');
        if (!text) return;
        text.style.opacity = 0;
        setTimeout(() => {
            const theme = this.state.settings.theme;
            const arr = theme === 'pink' ? [
                '"Soft heart, strong mind."',
                '"She believed she could, so she did."',
                '"Bloom where you are planted."',
                '"You are enough, always."'
            ] : theme === 'terea' ? [
                '"Η βασίλισσα δεν σταματά." — The queen does not stop.',
                '"Sweat is just your body crying happy tears."',
                '"Lift heavy, dream bigger."',
                '"Bouzoukia πρώτα, ύπνος μετά." — Bouzoukia first, sleep later.',
                '"A queen finishes what she starts."',
                '"Greek goddesses train. Then they celebrate."'
            ] : [
                '"Focus is a matter of deciding what things you\'re not going to do."',
                '"Where your attention goes, your time goes."',
                '"The successful warrior is the average man, with laser-like focus."',
                '"Starve your distractions, feed your focus."'
            ];
            const chosen = arr[Math.floor(Math.random() * arr.length)];
            text.textContent = chosen;
            text.style.opacity = 1;
            const bubble = document.getElementById('cat-bubble-text');
            if (bubble) bubble.textContent = chosen;
        }, 500);
    },

    renderStats() {
        this.updateLevel(); // keep level bar in sync whenever stats repaint
		 // Empty state check
    const emptyState = document.getElementById('stats-empty-state');
    const statsGrid = document.getElementById('stats-overview-grid');
    if (this.state.totalSessions === 0) {
        if (emptyState) emptyState.style.display = 'flex';
        if (statsGrid) statsGrid.style.opacity = '0.3';
    } else {
        if (emptyState) emptyState.style.display = 'none';
        if (statsGrid) statsGrid.style.opacity = '1';
    }
        // Today / This Week / All Time now read as hours actually studied, not a
        // raw session count — the daily-goal ring below still tracks sessions,
        // since the goal itself is configured in Settings as a session count.
        const statToday = document.getElementById('stat-today');
        const statTotal = document.getElementById('stat-total');
        const statWeek = document.getElementById('stat-week');

        const now = new Date();
        const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
        let todayMins = 0, weekMins = 0, totalMins = 0;
        this.state.history.forEach(s => {
            if (s.type !== 'focus') return;
            const d = new Date(s.date);
            totalMins += s.duration;
            if (d.getTime() >= today0) todayMins += s.duration;
            if (d >= weekStart) weekMins += s.duration;
        });
        if (statToday) statToday.textContent = this._hoursLabel(todayMins);
        if (statWeek) statWeek.textContent = this._hoursLabel(weekMins);
        if (statTotal) statTotal.textContent = this._hoursLabel(totalMins);

        const goalP = document.getElementById('goal-progress');
        if (goalP) {
            const pct = Math.min(1, this.state.sessionsToday / this.state.settings.dailyGoal);
            goalP.style.strokeDasharray = `${pct * 176}, 176`;
        }

        // Streak
        let currentStreak = 0;
        const activeDays = new Set();
        this.state.history.forEach(s => {
            if (s.type === 'focus') {
                const d = new Date(s.date);
                activeDays.add(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
            }
        });
        const yesterday0 = today0 - 86400000;
        let checkDate = today0;
        if (!activeDays.has(today0) && activeDays.has(yesterday0)) {
            checkDate = yesterday0;
        }
        while (activeDays.has(checkDate)) {
            currentStreak++;
            checkDate -= 86400000;
        }
        const b = document.getElementById('streak-badge');
        if (b) {
            if (currentStreak > 0) {
                const isTerea = this.state.settings.theme === 'terea';
                b.textContent = isTerea
                    ? `💨 ${currentStreak} day streak`
                    : `🔥 ${currentStreak} Day${currentStreak > 1 ? 's' : ''}`;
                b.style.display = 'inline-flex';
            } else {
                b.style.display = 'none';
            }
        }

        this.renderCharts();
				this.renderTagBreakdown();
        this.renderHistory();
        this.checkAchievements();
    },

    // Compact decimal-hours label for the Today/Week/All-Time stat cards — stays
    // short ("1.5h") no matter how large the total gets, unlike "_formatHM".
    _hoursLabel(totalMinutes) {
        return `${((totalMinutes || 0) / 60).toFixed(1)}h`;
    },

    // Renders a minute count as "1h 30m" (or just "45m" / "2h" when one part is zero).
    _formatHM(totalMinutes) {
        const m = Math.round(totalMinutes || 0);
        const h = Math.floor(m / 60), rem = m % 60;
        if (h === 0) return `${rem}m`;
        if (rem === 0) return `${h}h`;
        return `${h}h ${rem}m`;
    },

    renderCharts() {
        const ctxS = document.getElementById('sessions-chart');
        const ctxM = document.getElementById('minutes-chart');
        if (!ctxS || !ctxM) return;

        const activeRangeBtn = document.querySelector('.chart-range.active');
        const days = activeRangeBtn ? parseInt(activeRangeBtn.dataset.range) : 7;

        const labels = [];
        const hoursData = [];
        const minutesData = [];

        const now = new Date();
        now.setHours(0, 0, 0, 0);

        for (let i = days - 1; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(d.getDate() - i);
            labels.push(d.toLocaleDateString([], { weekday: 'short' }));

            let mCount = 0;
            this.state.history.forEach(s => {
                if (s.type === 'focus') {
                    const sd = new Date(s.date);
                    sd.setHours(0, 0, 0, 0);
                    if (sd.getTime() === d.getTime()) mCount += s.duration;
                }
            });
            hoursData.push(Math.round((mCount / 60) * 100) / 100);
            minutesData.push(mCount);
        }

        const accent = this.state.accents[this.state.settings.accent] || '#4ecdc4';

// Build gradient for bar chart
const sCtx2d = ctxS.getContext('2d');
const barGrad = sCtx2d.createLinearGradient(0, 0, 0, 180);
barGrad.addColorStop(0, accent);
barGrad.addColorStop(1, accent + '44');

// Build gradient for line chart fill
const mCtx2d = ctxM.getContext('2d');
const lineGrad = mCtx2d.createLinearGradient(0, 0, 0, 180);
lineGrad.addColorStop(0, accent + '55');
lineGrad.addColorStop(1, accent + '00');

if (this.chartS) this.chartS.destroy();
this.chartS = new Chart(ctxS, {
    type: 'bar',
    data: {
        labels,
        datasets: [{
            label: 'Hours',
            data: hoursData,
            backgroundColor: barGrad,
            borderRadius: 6,
            borderSkipped: false
        }]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 600, easing: 'easeOutQuart' },
        plugins: { legend: { display: false }, tooltip: {
            backgroundColor: 'rgba(15,23,42,0.9)',
            titleColor: '#fff',
            bodyColor: accent,
            borderColor: accent + '44',
            borderWidth: 1,
            padding: 10,
            callbacks: {
                label: ctx => ` ${this._formatHM(minutesData[ctx.dataIndex])}`
            }
        }},
        scales: {
            y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: 'rgba(255,255,255,0.3)', callback: v => `${v}h` } },
            x: { grid: { display: false }, ticks: { color: 'rgba(255,255,255,0.3)' } }
        }
    }
});

if (this.chartM) this.chartM.destroy();
this.chartM = new Chart(ctxM, {
    type: 'line',
    data: {
        labels,
        datasets: [{
            label: 'Minutes',
            data: minutesData,
            borderColor: accent,
            backgroundColor: lineGrad,
            fill: true,
            tension: 0.45,
            pointBackgroundColor: accent,
            pointRadius: 4,
            pointHoverRadius: 6,
            borderWidth: 2
        }]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 800, easing: 'easeOutQuart' },
        plugins: { legend: { display: false }, tooltip: {
            backgroundColor: 'rgba(15,23,42,0.9)',
            titleColor: '#fff',
            bodyColor: accent,
            borderColor: accent + '44',
            borderWidth: 1,
            padding: 10,
            callbacks: {
                label: ctx => ` ${ctx.parsed.y} min`
            }
        }},
        scales: {
            y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: 'rgba(255,255,255,0.3)' } },
            x: { grid: { display: false }, ticks: { color: 'rgba(255,255,255,0.3)' } }
        }
    }
});
    },

    renderHistory() {
        const list = document.getElementById('history-list');
        if (!list) return;
        list.innerHTML = '';
        if (this.state.history.length === 0) {
            list.innerHTML = '<p class="empty-state">Finished sessions will be listed here.</p>';
            return;
        }
        const recent = [...this.state.history].reverse().slice(0, 50);
        recent.forEach(s => {
            const d = new Date(s.date);
            const el = document.createElement('div');
        el.className = `history-item ${s.type}`;
const labelColors = { work:'#a78bfa', study:'#38bdf8', creative:'#fb923c', admin:'#94a3b8', other:'#4ecdc4' };
const tag = s.label && labelColors[s.label]
    ? `<span class="history-tag" style="--tag:${labelColors[s.label]}">${s.label}</span>` : '';
            el.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:flex-start;">
        <div>
            <div class="history-title">${s.type === 'focus' ? 'Focus' : 'Break'} · ${s.duration} min ${tag}</div>
            <div class="history-meta">${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
            ${s.intention ? `<div class="history-intention">${s.intention.replace(/</g,'&lt;')}</div>` : ''}
        </div>
        <button class="btn-delete-history" onclick="app.deleteHistoryItem('${s.date}')" title="Delete session" aria-label="Delete session"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
    </div>
`;
            list.appendChild(el);
        });
    },

    // Five calendar weeks (Mon–Sun, ending with the current week), shaded by
    // hours studied — consistent with the rest of Stats, which reports hours.
    renderHeatmap() {
        const grid = document.getElementById('heatmap-grid');
        if (!grid) return;

        const mins = {};
        this.state.history.forEach(s => {
            if (s.type !== 'focus') return;
            const d = new Date(s.date);
            d.setHours(0, 0, 0, 0);
            mins[d.getTime()] = (mins[d.getTime()] || 0) + s.duration;
        });

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const mondayOffset = (today.getDay() + 6) % 7;
        const start = new Date(today);
        start.setDate(today.getDate() - mondayOffset - 28);

        const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(l => `<span class="h-label">${l}</span>`).join('');
        const cells = [];
        for (let i = 0; i < 35; i++) {
            const d = new Date(start);
            d.setDate(start.getDate() + i);
            if (d > today) { cells.push('<span class="h-cell is-future"></span>'); continue; }
            const m = mins[d.getTime()] || 0;
            const lvl = m === 0 ? 0 : m < 30 ? 1 : m < 60 ? 2 : m < 120 ? 3 : 4;
            const when = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
            const tip = `${when}: ${m ? this._formatHM(m) : 'no focus'}`;
            cells.push(`<span class="h-cell level-${lvl}${d.getTime() === today.getTime() ? ' is-today' : ''}" title="${tip}" aria-label="${tip}"></span>`);
        }
        grid.innerHTML = labels + cells.join('');
    },

    renderInsights() {
        const hours = new Array(24).fill(0);
        this.state.history.forEach(s => {
            if (s.type === 'focus') {
                const h = new Date(s.date).getHours();
                hours[h] += s.duration;
            }
        });

        const bestH = hours.indexOf(Math.max(...hours));
        const pad = n => String(n % 24).padStart(2, '0');
        const hourTxt = Math.max(...hours) > 0 ? `${pad(bestH)}:00–${pad(bestH + 1)}:00` : '—';
        const insightHour = document.getElementById('insight-hour');
        if (insightHour) insightHour.textContent = hourTxt;

        // Real number instead of the old made-up "productivity score".
        const focusSessions = this.state.history.filter(s => s.type === 'focus');
        const avgMins = focusSessions.length
            ? Math.round(focusSessions.reduce((sum, s) => sum + s.duration, 0) / focusSessions.length)
            : 0;
        const insightScore = document.getElementById('insight-score');
        if (insightScore) insightScore.textContent = avgMins ? `${avgMins} min` : '—';

        const now = new Date();
        const startOfThisWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
        const startOfLastWeek = new Date(startOfThisWeek);
        startOfLastWeek.setDate(startOfLastWeek.getDate() - 7);

        let thisWeekMins = 0, lastWeekMins = 0;
        this.state.history.forEach(s => {
            if (s.type === 'focus') {
                const d = new Date(s.date);
                if (d >= startOfThisWeek) thisWeekMins += s.duration;
                else if (d >= startOfLastWeek && d < startOfThisWeek) lastWeekMins += s.duration;
            }
        });

        const trendEl = document.getElementById('insight-trend');
        if (trendEl) {
            if (lastWeekMins === 0) {
                trendEl.textContent = thisWeekMins > 0 ? 'First week' : '—';
                trendEl.style.color = thisWeekMins > 0 ? 'var(--success)' : 'var(--text-primary)';
            } else {
                const pct = Math.round(((thisWeekMins - lastWeekMins) / lastWeekMins) * 100);
                trendEl.textContent = pct > 0 ? `+${pct}%` : pct < 0 ? `${pct}%` : 'Flat';
                trendEl.style.color = pct > 0 ? 'var(--success)' : pct < 0 ? 'var(--danger)' : 'var(--text-primary)';
            }
        }

        const tipEl = document.getElementById('insight-tip');
        if (tipEl) {
            // Tips are drawn from the user's own history — no generic filler.
            const hasHours = Math.max(...hours) > 0;
            if (!focusSessions.length) {
                tipEl.textContent = 'Finish a few sessions and tips based on your own patterns will show up here.';
            } else if (this.state.sessionsToday >= this.state.settings.dailyGoal) {
                tipEl.textContent = `Daily goal reached (${this.state.settings.dailyGoal} sessions). Anything more today is a bonus.`;
            } else if (hasHours && new Date().getHours() === bestH) {
                tipEl.textContent = 'This is the hour you usually focus best — a good time for your hardest task.';
            } else if (hasHours) {
                tipEl.textContent = `You focus most between ${hourTxt}. Try scheduling demanding work then.`;
            } else {
                tipEl.textContent = `${this.state.settings.dailyGoal - this.state.sessionsToday} sessions to go for today's goal.`;
            }
        }
    },

    // ===================================
    // NOTES LOGIC
    // ===================================
    // ===================================
    // JOURNAL — behaves like a book: a cover, an endpaper, a title page, one
    // entry per page in the order they were written, and a fresh page at the
    // end to write on. Entries live in localStorage ('pomodoro_notes', newest first).
    // ===================================
    JOURNAL_THEMES: {
        normal:  { title: 'Journal',      epigraph: 'Where your attention goes,<br>your time goes.', emblem: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>' },
        pink:    { title: 'Rose Diary',   epigraph: 'Bloom where you are planted.', emblem: '<path d="M12 20.5s-7.5-4.6-9.3-9.4C1.4 7.5 3.6 4.5 6.8 4.5c2 0 3.8 1.1 5.2 3 1.4-1.9 3.2-3 5.2-3 3.2 0 5.4 3 4.1 6.6-1.8 4.8-9.3 9.4-9.3 9.4z"/>' },
        terea:   { title: 'Training Log', epigraph: 'Η βασίλισσα δεν σταματά.', emblem: '<path d="M6.5 7.5v9M3.5 10v4M17.5 7.5v9M20.5 10v4M6.5 12h11"/>' },
        medical: { title: 'Case Notes',   epigraph: 'Every patient is a teacher.<br>Every case is a lesson.', emblem: '<path d="M2 12h5l2-6 4 12 2-6h7"/>' },
    },

    _journalNotes() {
        try { return JSON.parse(localStorage.getItem('pomodoro_notes') || '[]'); } catch (e) { return []; }
    },

    _esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); },

    initNotebook() { this.renderNotes(); },

    openJournalToWrite() {
        this.switchTab('notes');
        if (!this.journal) this.renderNotes();
        this.journal.open = true;
        this.journal.jumpToEnd = true;
        this.renderNotes();
        const input = document.getElementById('note-input');
        if (input) input.focus();
    },

    renderNotes() {
        const root = document.getElementById('journal');
        if (!root) return;
        if (!this.journal) {
            this.journal = { open: false, view: null, draft: '', filterKey: '' };
            this._bindJournal(root);
        }
        const J = this.journal;
        const theme = this.JOURNAL_THEMES[this.state.settings.theme] || this.JOURNAL_THEMES.normal;
        const notes = this._journalNotes();
        const chrono = [...notes].reverse();
        const fmtDay = d => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

        // Cover
        const set = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
        set('journal-cover-title', theme.title);
        set('journal-cover-emblem', `<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${theme.emblem}</svg>`);
        set('journal-cover-sub', String(chrono.length ? new Date(chrono[0].date).getFullYear() : new Date().getFullYear()));

        // Tag chips
        const tags = [...new Set(notes.flatMap(n => n.tags || []))];
        const active = this.state.activeNoteFilter || null;
        set('tags-filter', tags.length
            ? [`<button type="button" class="j-chip${active ? '' : ' active'}" data-filter="">All</button>`,
               ...tags.map(t => `<button type="button" class="j-chip${active === t ? ' active' : ''}" data-filter="${this._esc(t)}">#${this._esc(t)}</button>`)].join('')
            : '');

        // Pages
        const searchEl = document.getElementById('note-search');
        const q = searchEl ? searchEl.value.trim().toLowerCase() : '';
        let shown = chrono.map((n, i) => ({ n, num: i + 1 }));
        if (active) shown = shown.filter(e => (e.n.tags || []).includes(active));
        if (q) shown = shown.filter(e => e.n.text.toLowerCase().includes(q));

        const single = window.matchMedia('(max-width: 720px)').matches;
        const pages = [];
        if (!single) pages.push({ type: 'endpaper' });
        pages.push({ type: 'title', theme, count: notes.length, begun: chrono[0] ? fmtDay(chrono[0].date) : null });
        const noHits = (q || active) && !shown.length;
        // The writing page always sits on the right, facing the latest entry. When
        // the page count would put it on the left, an epigraph page evens it out.
        if (!single && (shown.length + (noHits ? 1 : 0)) % 2 === 0) pages.push({ type: 'epigraph', theme });
        if (noHits) pages.push({ type: 'empty', q: q || `#${active}` });
        shown.forEach(e => pages.push({ type: 'entry', ...e }));
        pages.push({ type: 'write' });

        J.pages = pages;
        J.per = single ? 1 : 2;
        J.views = Math.ceil(pages.length / J.per);
        const viewOf = type => Math.floor(Math.max(0, pages.findIndex(p => p.type === type)) / J.per);
        const filterKey = `${q}|${active || ''}`;
        if (filterKey !== J.filterKey) {
            // A new search starts at its first hit; clearing it returns to the writing page.
            J.view = (q || active) ? viewOf(shown.length ? 'entry' : 'empty') : viewOf('write');
            J.filterKey = filterKey;
        } else if (J.view == null || J.view >= J.views || J.jumpToEnd) {
            J.view = viewOf('write');
        }
        J.jumpToEnd = false;

        root.dataset.state = J.open ? 'open' : 'closed';
        root.classList.toggle('single', single);
        this._journalPaint();

        const foot = document.getElementById('journal-foot');
        if (foot) {
            const n = notes.length;
            if (!J.open) foot.textContent = n ? `${n} ${n === 1 ? 'entry' : 'entries'} · last written ${fmtDay(notes[0].date)}` : 'Empty so far — open it and write the first page';
            else if (q || active) foot.textContent = `${shown.length} of ${n} ${n === 1 ? 'entry' : 'entries'} match`;
            else foot.textContent = '';
        }
    },

    _journalPageHTML(p) {
        if (!p) return '';
        const esc = s => this._esc(s);
        const longDate = d => d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        switch (p.type) {
            case 'title':
                return `<div class="jp-title">
                    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p.theme.emblem}</svg>
                    <h2>${p.theme.title}</h2>
                    <span class="jp-orn" aria-hidden="true"></span>
                    <p>${p.count ? `${p.count} ${p.count === 1 ? 'entry' : 'entries'}` : 'No entries yet'}</p>
                    <p class="jp-dim">${p.begun ? `Begun ${p.begun}` : 'Turn the page to begin'}</p>
                </div>`;
            case 'entry': {
                const d = new Date(p.n.date);
                const body = esc(p.n.text).replace(/#(\w+)/g, (m, t) => `<button type="button" class="jp-tag" data-filter="${t.toLowerCase()}">#${t}</button>`);
                return `<header class="jp-head"><span class="jp-date">${longDate(d)}</span><span class="jp-time">${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></header>
                    <div class="j-body" tabindex="0">${body}</div>
                    <footer class="jp-foot">
                        <button type="button" class="jp-del" data-del="${p.n.id}" title="Delete this entry" aria-label="Delete this entry"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg><span></span></button>
                        <span class="jp-num">${p.num}</span>
                    </footer>`;
            }
            case 'write':
                return `<header class="jp-head"><span class="jp-date">${longDate(new Date())}</span><span class="jp-time">New entry</span></header>
                    <textarea id="note-input" class="j-body j-input" aria-label="New journal entry" placeholder="${esc(this.journalPrompt || 'Write here…')}">${esc(this.journal.draft || '')}</textarea>
                    <footer class="jp-foot">
                        <span class="jp-hint">Ctrl + Enter saves · #tags are searchable</span>
                        <button type="button" class="j-save" id="btn-add-note">Save entry</button>
                    </footer>`;
            case 'empty':
                return `<div class="jp-title"><p>No entries match “${esc(p.q)}”.</p></div>`;
            case 'epigraph':
                return `<div class="jp-title jp-epigraph"><p>${p.theme.epigraph}</p></div>`;
            default:
                return '';
        }
    },

    _journalPaint() {
        const J = this.journal;
        const L = document.getElementById('j-left'), R = document.getElementById('j-right');
        if (!L || !R) return;
        const a = J.pages[J.view * J.per], b = J.per === 2 ? J.pages[J.view * J.per + 1] : null;
        L.dataset.type = a ? a.type : 'blank';
        L.innerHTML = this._journalPageHTML(a);
        R.dataset.type = b ? b.type : 'blank';
        R.innerHTML = this._journalPageHTML(b);
        const prev = document.getElementById('j-prev'), next = document.getElementById('j-next');
        if (prev) prev.disabled = J.view <= 0;
        if (next) next.disabled = J.view >= J.views - 1;
        const count = document.getElementById('j-count');
        if (count) count.textContent = `${J.view + 1} / ${J.views}`;
    },

    async _journalFlip(dir) {
        const J = this.journal;
        if (!J || !J.open || J.flipping) return;
        const target = J.view + dir;
        if (target < 0 || target >= J.views) return;
        const L = document.getElementById('j-left'), R = document.getElementById('j-right');
        this.uiSound('page');
        if (!L.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            J.view = target; this._journalPaint(); return;
        }
        J.flipping = true;
        // Never let a stalled animation (background tab) leave the book stuck mid-turn.
        const run = (el, frames, opts) => Promise.race([el.animate(frames, opts).finished, new Promise(r => setTimeout(r, opts.duration + 250))]);
        const sign = dir > 0 ? -1 : 1;
        const out = 'cubic-bezier(0.22, 1, 0.36, 1)';
        try {
            if (J.per === 1) {
                await run(L, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${sign * 28}px)` }], { duration: 130, easing: 'ease-in' });
                J.view = target; this._journalPaint();
                await run(L, [{ opacity: 0, transform: `translateX(${-sign * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 210, easing: out });
            } else {
                // The leaving page folds up toward the spine; the arriving one unfolds from it.
                const leaving = dir > 0 ? R : L, arriving = dir > 0 ? L : R;
                leaving.style.transformOrigin = dir > 0 ? 'left center' : 'right center';
                await run(leaving, [{ transform: 'perspective(1800px) rotateY(0deg)' }, { transform: `perspective(1800px) rotateY(${sign * 88}deg)` }], { duration: 170, easing: 'ease-in' });
                J.view = target; this._journalPaint();
                arriving.style.transformOrigin = dir > 0 ? 'right center' : 'left center';
                await run(arriving, [{ transform: `perspective(1800px) rotateY(${-sign * 88}deg)` }, { transform: 'perspective(1800px) rotateY(0deg)' }], { duration: 240, easing: out });
            }
        } finally {
            J.flipping = false;
        }
    },

    _bindJournal(root) {
        const J = this.journal;
        const book = document.getElementById('journal-book');
        if (book) book.addEventListener('click', () => {
            if (root.classList.contains('opening')) return;
            this.uiSound('page');
            const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            root.classList.add('opening');
            setTimeout(() => {
                root.classList.remove('opening');
                J.open = true;
                J.jumpToEnd = true;
                this.renderNotes();
            }, reduce ? 0 : 360);
        });

        root.addEventListener('click', e => {
            const t = e.target;
            if (t.closest('#journal-close')) { J.open = false; this.renderNotes(); return; }
            if (t.closest('#j-prev')) { this._journalFlip(-1); return; }
            if (t.closest('#j-next')) { this._journalFlip(1); return; }
            if (t.closest('#btn-add-note')) { this.addNote(); return; }
            const filter = t.closest('[data-filter]');
            if (filter) { this.setNoteFilter(filter.dataset.filter || null); return; }
            const del = t.closest('.jp-del');
            if (del) {
                // Two taps to tear a page out — one is too easy to do by accident.
                if (del.classList.contains('armed')) { this.deleteNote(Number(del.dataset.del)); return; }
                del.classList.add('armed');
                del.querySelector('span').textContent = 'Delete?';
                setTimeout(() => { if (del.isConnected) { del.classList.remove('armed'); del.querySelector('span').textContent = ''; } }, 3000);
            }
        });
        root.addEventListener('input', e => { if (e.target.id === 'note-input') J.draft = e.target.value; });
        root.addEventListener('keydown', e => {
            if (e.target.id === 'note-input' && (e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); this.addNote(); }
        });

        // Swipe to turn pages on touch screens.
        let x0 = null;
        const spread = document.getElementById('journal-spread');
        if (spread) {
            spread.addEventListener('touchstart', e => { x0 = e.target.closest('textarea') ? null : e.touches[0].clientX; }, { passive: true });
            spread.addEventListener('touchend', e => {
                if (x0 == null) return;
                const dx = e.changedTouches[0].clientX - x0;
                x0 = null;
                if (Math.abs(dx) > 50) this._journalFlip(dx < 0 ? 1 : -1);
            }, { passive: true });
        }

        // One page on phones, two on wider screens.
        let lastSingle = window.matchMedia('(max-width: 720px)').matches;
        window.addEventListener('resize', () => {
            const single = window.matchMedia('(max-width: 720px)').matches;
            if (single !== lastSingle) { lastSingle = single; J.view = null; this.renderNotes(); }
        });
    },

    addNote() {
        const input = document.getElementById('note-input');
        const text = input ? input.value.trim() : '';
        if (!text) { if (input) input.focus(); return; }

        const tags = [];
        text.replace(/#(\w+)/g, (match, tag) => {
            if (!tags.includes(tag.toLowerCase())) tags.push(tag.toLowerCase());
            return match;
        });

        const notes = this._journalNotes();
        notes.unshift({ id: Date.now(), text, date: new Date().toISOString(), tags });
        localStorage.setItem('pomodoro_notes', JSON.stringify(notes));

        this.journal.draft = '';
        this.journal.jumpToEnd = true;
        this.journalPrompt = null;
        this.uiSound('select');
        this.renderNotes();
    },

    setNoteFilter(tag) {
        this.state.activeNoteFilter = tag;
        this.renderNotes();
    },

    deleteNote(id) {
        const notes = this._journalNotes().filter(n => n.id !== id);
        localStorage.setItem('pomodoro_notes', JSON.stringify(notes));
        this.renderNotes();
    },

deleteHistoryItem(date) {
    this.state.history = this.state.history.filter(s => s.date !== date);
    localStorage.setItem('pomodoro_history', JSON.stringify(this.state.history));
    this.renderHistory();
    this.renderHeatmap();
    this.renderInsights();
    this.renderStats();
},

  openJournalPrompt(prompt) {
    const c = document.getElementById('toast-container');
    if (!c) return;

    const t = document.createElement('div');
    t.className = 'toast toast-journal-prompt';
    t.innerHTML = `
        <div class="toast-icon">📖</div>
        <div class="toast-content">
            <div class="toast-title">${prompt}</div>
            <div class="toast-desc" style="margin-top:6px;">
                <button class="toast-journal-btn" onclick="app.openJournalToWrite(); this.closest('.toast').remove();">Write it down</button>
            </div>
        </div>
    `;
    c.appendChild(t);

    this.journalPrompt = prompt;
    this.renderNotes();

    setTimeout(() => {
        t.classList.add('hiding');
        setTimeout(() => t.remove(), 300);
        if (noteInput) noteInput.placeholder = 'Write your thought...';
    }, 8000);
},
async downloadAsDocx(title, textContent) {
    if (!window.docx) {
        // Fallback: plain .txt
        const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = (title || 'notes').replace(/[^a-z0-9 ]/gi, '_') + '.txt';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(a.href);
        return;
    }
    try {
        const { Document, Packer, Paragraph, TextRun, HeadingLevel } = window.docx;
        const lines = textContent.split('\n');
        const doc = new Document({
            sections: [{
                children: [
                    new Paragraph({ text: title, heading: HeadingLevel.HEADING_1 }),
                    new Paragraph({ text: '' }),
                    ...lines.map(l => new Paragraph({ children: [new TextRun(l)] }))
                ]
            }]
        });
        const blob = await Packer.toBlob(doc);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = (title || 'notes').replace(/[^a-z0-9 ]/gi, '_') + '.docx';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(a.href);
    } catch(err) {
        console.warn('docx export error', err);
        this.showToast('Export error', String(err), '⚠️');
    }
},

downloadNotes() {
    const notes = JSON.parse(localStorage.getItem('pomodoro_notes') || '[]');
    if (!notes.length) { this.showToast('Nothing to export yet', 'Write an entry first.', '📄'); return; }
    const text = notes.map((n, i) => {
        const date = n.date ? new Date(n.date).toLocaleDateString() : '';
        const header = `Entry ${i + 1}${date ? ' — ' + date : ''}`;
        return `${header}\n${n.text || ''}`;
    }).join('\n\n---\n\n');
    this.downloadAsDocx((this.JOURNAL_THEMES[this.state.settings.theme] || this.JOURNAL_THEMES.normal).title, text);
},

    // ===================================
    // DB & WALLPAPERS
    // ===================================
    initDB() {
        return new Promise((resolve) => {
            const req = indexedDB.open('pomodoro_db', 1);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('wallpapers')) {
                    db.createObjectStore('wallpapers', { keyPath: 'id' });
                }
            };
            req.onsuccess = (e) => resolve(e.target.result);
        });
    },

    async handleImageUpload(e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (ev) => {
            const id = 'wp_' + Date.now();
            const db = await this.initDB();
            const tx = db.transaction('wallpapers', 'readwrite');
            tx.objectStore('wallpapers').put({ id, data: ev.target.result });
            tx.oncomplete = () => {
                this.loadCustomWallpapers();
                this.setWallpaper(id);
            };
        };
        reader.readAsDataURL(file);
    },

    async loadCustomWallpapers() {
        const db = await this.initDB();
        const tx = db.transaction('wallpapers', 'readonly');
        const req = tx.objectStore('wallpapers').getAll();
        req.onsuccess = () => {
            const gallery = document.getElementById('wallpaper-gallery');
            if (!gallery) return;
            gallery.innerHTML = '';
            req.result.forEach(wp => {
                const img = document.createElement('img');
                img.src = wp.data;
                img.className = 'gallery-img' + (this.state.settings.wallpaper === wp.id ? ' active' : '');
                img.onclick = () => {
                    this.setWallpaper(wp.id);
                    document.querySelectorAll('.gallery-img').forEach(i => i.classList.remove('active'));
                    img.classList.add('active');
                };
                gallery.appendChild(img);
            });
        };
    },

    // ===================================
    // ACHIEVEMENTS
    // ===================================
	showEndOfDaySummary() {
    const todaySessions = this.state.history.filter(s => {
        if (s.type !== 'focus') return false;
        const d = new Date(s.date);
        const today = new Date();
        return d.toDateString() === today.toDateString();
    });

    if (todaySessions.length === 0) return;

    const totalMins = todaySessions.reduce((sum, s) => sum + s.duration, 0);
    const xpToday = todaySessions.length * 15;
    const goalPct = Math.min(100, (todaySessions.length / this.state.settings.dailyGoal) * 100);

    // Best hour today
    const hourMap = {};
    todaySessions.forEach(s => {
        const h = new Date(s.date).getHours();
        hourMap[h] = (hourMap[h] || 0) + s.duration;
    });
    const bestH = Object.keys(hourMap).reduce((a, b) => hourMap[a] > hourMap[b] ? a : b, 0);
    const bestHourStr = Object.keys(hourMap).length > 0 ? `${bestH}:00` : '—';

    // Subtitle based on performance
    const goal = this.state.settings.dailyGoal;
    const pct = todaySessions.length / goal;
    const subtitles = pct >= 1
        ? ["Crushed it today! 🔥", "Goal achieved. Legend.", "You showed up. Every. Single. Time."]
        : pct >= 0.5
        ? ["Solid effort today.", "More than half way there!", "Good progress. Tomorrow, more."]
        : ["Every session counts.", "You started. That matters.", "Small steps, big results."];
    const subtitle = subtitles[Math.floor(Math.random() * subtitles.length)];

    document.getElementById('eod-sessions').textContent = todaySessions.length;
    document.getElementById('eod-minutes').textContent = `${totalMins}m`;
    document.getElementById('eod-xp').textContent = `+${xpToday}`;
    document.getElementById('eod-hour').textContent = bestHourStr;
    document.getElementById('eod-goal-text').textContent = `${todaySessions.length} / ${goal}`;
    document.getElementById('eod-subtitle').textContent = subtitle;

    // Animate bar after short delay so transition fires
    const fill = document.getElementById('eod-bar-fill');
    if (fill) {
        fill.style.width = '0%';
        setTimeout(() => { fill.style.width = `${goalPct}%`; }, 100);
    }

    document.getElementById('eod-modal').style.display = 'flex';
},
initOnboarding() {
    const seen = localStorage.getItem('pomodoro_onboarded');
    if (seen) return;

    const steps = [
        {
            icon: '🍅',
            title: 'Welcome to Pomodoro Focus',
            desc: 'The Pomodoro technique helps you focus in short, powerful bursts. Work 25 minutes, then take a 5-minute break. Repeat 4 times, then take a longer break.'
        },
        {
            icon: '⏱️',
            title: 'The Session Dots',
            desc: 'The dots below the timer show your progress through a cycle. Each dot is one focus session. After 4 sessions you earn a long break — you\'ve earned it.'
        },
        {
            icon: '🎛️',
            title: 'Ambient Mixer',
            desc: 'Blend background sounds to create your perfect focus environment. Drag the sliders to mix rain, café noise, jazz and more. Your mix is saved automatically.'
        },
        {
            icon: '🎯',
            title: 'Set Your Intention',
            desc: 'Before each session, write what you\'re working on. Add subtasks to check off as you go. Your focus history builds over time — track your progress in the Stats tab.'
        }
    ];

    let current = 0;
    const overlay = document.getElementById('onboarding-overlay');
    const icon = document.getElementById('onboarding-icon');
    const title = document.getElementById('onboarding-title');
    const desc = document.getElementById('onboarding-desc');
    const dots = document.querySelectorAll('.ob-dot');
    const btnNext = document.getElementById('btn-ob-next');
    const btnSkip = document.getElementById('btn-ob-skip');

    if (!overlay) return;
    overlay.style.display = 'flex';

    const goTo = (idx) => {
        current = idx;
        const s = steps[idx];
        icon.style.opacity = '0';
        title.style.opacity = '0';
        desc.style.opacity = '0';
        setTimeout(() => {
            icon.textContent = s.icon;
            title.textContent = s.title;
            desc.textContent = s.desc;
            icon.style.opacity = '1';
            title.style.opacity = '1';
            desc.style.opacity = '1';
        }, 150);
        dots.forEach((d, i) => d.classList.toggle('active', i === idx));
        btnNext.textContent = idx === steps.length - 1 ? 'Get Started 🚀' : 'Next →';
    };

    // Add fade transitions
    [icon, title, desc].forEach(el => {
        el.style.transition = 'opacity 0.15s ease';
    });

    btnNext.addEventListener('click', () => {
        if (current < steps.length - 1) {
            goTo(current + 1);
        } else {
            overlay.style.display = 'none';
            localStorage.setItem('pomodoro_onboarded', '1');
        }
    });

    btnSkip.addEventListener('click', () => {
        overlay.style.display = 'none';
        localStorage.setItem('pomodoro_onboarded', '1');
    });
},
    checkAchievements() {
        const aList = [
            { id: 'first_blood', name: 'First Focus', desc: 'Complete 1 session', req: () => this.state.totalSessions > 0, icon: '🎯' },
            { id: 'streak_3', name: 'On a Roll', desc: 'Complete 3 sessions today', req: () => this.state.sessionsToday >= 3, icon: '🔥' },
            { id: 'daily_goal', name: 'Goal Crusher', desc: 'Hit your daily goal', req: () => this.state.sessionsToday >= this.state.settings.dailyGoal, icon: '👑' },
            { id: 'century', name: 'Centurion', desc: '100 total sessions', req: () => this.state.totalSessions >= 100, icon: '🏛️' },
        ];

        let unlocked = JSON.parse(localStorage.getItem('pomodoro_ach_v2') || '[]');
        const grid = document.getElementById('achievements-grid');
        if (grid) grid.innerHTML = '';

        aList.forEach(a => {
            const isUn = unlocked.includes(a.id);
            if (!isUn && a.req()) {
                unlocked.push(a.id);
                localStorage.setItem('pomodoro_ach_v2', JSON.stringify(unlocked));
                this.showToast('Achievement Unlocked!', a.name, a.icon);
            }
            if (grid) {
                const el = document.createElement('div');
                el.className = `achievement-card ${unlocked.includes(a.id) ? 'unlocked' : ''}`;
                el.innerHTML = `<span class="achievement-icon">${a.icon}</span><div class="achievement-name">${a.name}</div><div class="achievement-desc">${a.desc}</div>`;
                grid.appendChild(el);
            }
        });
    },
		renderTagBreakdown() {
		const container = document.getElementById('tag-breakdown-list');
		if (!container) return;
		const tagCounts = {};
		this.state.history.forEach(s => {
			if (s.type === 'focus' && s.label) {
				const tag = s.label.trim();
				if (tag) tagCounts[tag] = (tagCounts[tag] || 0) + 1;
			}
		});
		const entries = Object.entries(tagCounts).sort((a,b) => b[1] - a[1]);
		if (!entries.length) {
			container.innerHTML = '<p class="empty-state">No tagged sessions yet.</p>';
			return;
		}
		const maxCount = entries[0][1];
		container.innerHTML = entries.map(([tag, count]) => {
			const pct = Math.round((count / maxCount) * 100);
			return `<div class="tag-row"><span class="tag-label">${tag}</span><div class="tag-bar-wrap"><div class="tag-bar" style="width:${pct}%"></div></div><span class="tag-count">${count}</span></div>`;
		}).join('');
	},
    // ===================================
    // FRIEND REQUESTS
    // ===================================
    listenForFriendRequests(user) {
        if (this._reqUnsub) this._reqUnsub();
        if (!window.firebaseDb || !window.firestoreQuery || !window.firestoreWhere) return;
        const q = window.firestoreQuery(
            window.firestoreCollection(window.firebaseDb, 'friendRequests'),
            window.firestoreWhere('to', '==', user.uid)
        );
        let firstLoad = true;
        this._reqUnsub = window.firestoreOnSnapshot(q, (snap) => {
            this._pendingRequests = [];
            snap.forEach(d => this._pendingRequests.push({ id: d.id, ...d.data() }));
            this._renderFriendRequests();
            this._updateFriendRequestBadge();
            if (!firstLoad && this._pendingRequests.length > 0) {
                const newest = this._pendingRequests[this._pendingRequests.length - 1];
                const sender = newest.fromUsername ? `@${newest.fromUsername}` : newest.fromName || 'Someone';
                this.showToast(`Friend request from ${sender}!`, 'Go to Friends tab to accept.', '👋');
                this.sendNotification(`Friend request from ${sender}!`, 'Open the app to accept.');
            }
            firstLoad = false;
        }, () => {});
    },

    _renderFriendRequests() {
        const section = document.getElementById('friend-requests-section');
        const list = document.getElementById('friend-requests-list');
        const badge = document.getElementById('req-count-badge');
        const reqs = this._pendingRequests || [];
        if (section) section.style.display = reqs.length ? '' : 'none';
        if (badge) badge.textContent = reqs.length > 0 ? reqs.length : '';
        if (!list) return;
        list.innerHTML = reqs.map(r => {
            const name = r.fromUsername ? `@${this.escapeHtml(r.fromUsername)}` : this.escapeHtml(r.fromName || 'Someone');
            return `<div class="friend-req-row">
                <span class="friend-req-name">${name}</span>
                <div class="friend-req-btns">
                    <button class="friend-req-accept" data-uid="${this.escapeHtml(r.from)}">Accept</button>
                    <button class="friend-req-decline" data-uid="${this.escapeHtml(r.from)}">Decline</button>
                </div>
            </div>`;
        }).join('');
        list.querySelectorAll('.friend-req-accept').forEach(btn =>
            btn.addEventListener('click', () => this.acceptFriendRequest(btn.dataset.uid)));
        list.querySelectorAll('.friend-req-decline').forEach(btn =>
            btn.addEventListener('click', () => this.declineFriendRequest(btn.dataset.uid)));
    },

    _updateFriendRequestBadge() {
        const count = (this._pendingRequests || []).length;
        const badge = document.getElementById('friends-tab-badge');
        if (badge) {
            badge.textContent = count > 0 ? count : '';
            badge.style.display = count > 0 ? 'inline-flex' : 'none';
        }
    },

    async acceptFriendRequest(fromUid) {
        const user = window.firebaseAuth?.currentUser;
        if (!user || !fromUid) return;
        try {
            const pairRef = window.firestoreDoc(window.firebaseDb, 'friendships', this._friendshipId(user.uid, fromUid));
            const reqRef = window.firestoreDoc(window.firebaseDb, 'friendRequests', `${fromUid}_${user.uid}`);
            await window.firestoreSetDoc(pairRef, { users: [user.uid, fromUid] });
            await window.firestoreDeleteDoc(reqRef);
            this._pendingRequests = (this._pendingRequests || []).filter(r => r.from !== fromUid);
            this._renderFriendRequests();
            this._updateFriendRequestBadge();
            await this.loadSocial();
        } catch (e) { /* non-fatal */ }
    },

    async declineFriendRequest(fromUid) {
        const user = window.firebaseAuth?.currentUser;
        if (!user || !fromUid) return;
        try {
            const reqRef = window.firestoreDoc(window.firebaseDb, 'friendRequests', `${fromUid}_${user.uid}`);
            await window.firestoreDeleteDoc(reqRef);
            this._pendingRequests = (this._pendingRequests || []).filter(r => r.from !== fromUid);
            this._renderFriendRequests();
            this._updateFriendRequestBadge();
        } catch (e) { /* non-fatal */ }
    },

    // ===================================
    // DIRECT MESSAGES
    // ===================================
    openChat(friendUid, friendUsername) {
        const user = window.firebaseAuth?.currentUser;
        if (!user) { this.showToast('Sign in first', 'You need to be signed in to chat.', '🔒'); return; }
        const modal = document.getElementById('chat-modal');
        const title = document.getElementById('chat-modal-title');
        if (!modal) return;
        const name = friendUsername ? `@${friendUsername}` : 'Friend';
        if (title) title.textContent = name;
        this._activeChatPairId = this._friendshipId(user.uid, friendUid);
        this._activeChatMyUid = user.uid;
        modal.style.display = 'flex';
        // Unsubscribe any previous chat listener
        if (this._chatUnsub) { this._chatUnsub(); this._chatUnsub = null; }
        const chatRef = window.firestoreDoc(window.firebaseDb, 'chat', this._activeChatPairId);
        this._chatUnsub = window.firestoreOnSnapshot(chatRef, (snap) => {
            const msgs = snap.exists() ? (snap.data().messages || []) : [];
            this._renderChatMessages(msgs);
        }, () => this._renderChatMessages([]));
        setTimeout(() => document.getElementById('chat-input')?.focus(), 80);
    },

    async sendChatMessage() {
        const user = window.firebaseAuth?.currentUser;
        if (!user || !this._activeChatPairId) return;
        const input = document.getElementById('chat-input');
        const text = (input?.value || '').trim();
        if (!text) return;
        input.value = '';
        const msg = {
            sender: user.uid,
            senderName: user.displayName?.split(' ')[0] || this.state.username || 'You',
            text,
            sentAt: new Date().toISOString()
        };
        try {
            const chatRef = window.firestoreDoc(window.firebaseDb, 'chat', this._activeChatPairId);
            await window.firestoreUpdateDoc(chatRef, {
                messages: window.firestoreArrayUnion(msg)
            }).catch(async () => {
                await window.firestoreSetDoc(chatRef, { messages: [msg] });
            });
        } catch (e) { /* non-fatal */ }
    },

    _renderChatMessages(msgs) {
        const container = document.getElementById('chat-messages');
        if (!container) return;
        if (!msgs.length) {
            container.innerHTML = '<div class="chat-empty">No messages yet. Say hi! 👋</div>';
            return;
        }
        const sorted = [...msgs].sort((a, b) => (a.sentAt || '').localeCompare(b.sentAt || ''));
        const myUid = this._activeChatMyUid;
        container.innerHTML = sorted.map(m => {
            const isMe = m.sender === myUid;
            const time = m.sentAt ? new Date(m.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
            return `<div class="chat-msg ${isMe ? 'chat-msg-me' : 'chat-msg-them'}">
                <div class="chat-bubble">${this.escapeHtml(m.text)}</div>
                <div class="chat-time">${isMe ? '' : this.escapeHtml(m.senderName || '') + ' · '}${time}</div>
            </div>`;
        }).join('');
        container.scrollTop = container.scrollHeight;
    },

    // ===================================
    // VOLUME DIAL KNOBS
    // ===================================
    // ===================================
    // CAT MEOW SOUND
    // ===================================
    playMeow() {
        try {
            if (!this.toneCtx) this.toneCtx = new (window.AudioContext || window.webkitAudioContext)();
            if (this.toneCtx.state === 'suspended') this.toneCtx.resume();
            const ctx = this.toneCtx;
            const t = ctx.currentTime;

            // Fundamental "mee-ow" pitch sweep.
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            const filt = ctx.createBiquadFilter();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(580, t);
            osc.frequency.linearRampToValueAtTime(880, t + 0.11);
            osc.frequency.exponentialRampToValueAtTime(420, t + 0.45);
            osc.frequency.exponentialRampToValueAtTime(360, t + 0.78);
            filt.type = 'bandpass';
            filt.frequency.setValueAtTime(1400, t);
            filt.frequency.linearRampToValueAtTime(650, t + 0.4);
            filt.Q.value = 3.5;
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(0.28, t + 0.07);
            g.gain.setValueAtTime(0.28, t + 0.38);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.82);
            osc.connect(filt).connect(g).connect(ctx.destination);
            osc.start(t); osc.stop(t + 0.85);

            // Softer upper harmonic.
            const osc2 = ctx.createOscillator();
            const g2 = ctx.createGain();
            osc2.type = 'sine';
            osc2.frequency.setValueAtTime(1160, t);
            osc2.frequency.linearRampToValueAtTime(1760, t + 0.11);
            osc2.frequency.exponentialRampToValueAtTime(840, t + 0.45);
            g2.gain.setValueAtTime(0, t);
            g2.gain.linearRampToValueAtTime(0.1, t + 0.07);
            g2.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
            osc2.connect(g2).connect(ctx.destination);
            osc2.start(t); osc2.stop(t + 0.6);
        } catch (e) { /* non-fatal */ }
    },

    // ===================================
    // ALBUM COLORS — the app takes its accent, a soft glow and a blurred copy
    // of the cover from whatever Spotify is playing. Two sources:
    //   account — the song playing on the connected Spotify account (exact)
    //   link    — the item loaded in the no-login link player (its cover)
    // The account wins when both exist. Normal theme only; Settings can turn
    // it off, and the status line there says what it's matching or why not.
    // ===================================
    setAlbumColors(url, label) { this.setAlbumSource('account', url, label); },

    setAlbumSource(kind, url, label) {
        this._albumSrc = this._albumSrc || {};
        this._albumSrc[kind] = url ? { url, label: label || '' } : null;
        this._refreshAlbum();
    },

    _refreshAlbum() {
        const srcs = this._albumSrc || {};
        const src = srcs.account || srcs.link || null;
        const s = this.state.settings;
        const reason = s.albumColors === false ? 'off' : s.theme !== 'normal' ? 'theme' : !src ? 'idle' : null;
        this._renderAlbumStatus(reason, src);
        const eff = reason ? null : src.url;
        if (eff === this._albumApplied) return;
        this._albumApplied = eff;
        if (!eff) { this._applyAlbumPalette(null); return; }
        this._extractPalette(eff)
            .then(p => {
                if (this._albumApplied !== eff) return;
                this._applyAlbumPalette(p, eff);
                this._renderAlbumStatus(null, src, p);
            })
            .catch(err => {
                console.warn('[album] could not read cover', err);
                this._renderAlbumStatus('unreadable', src);
            });
    },

    _renderAlbumStatus(reason, src, pal) {
        const el = document.getElementById('album-status');
        if (!el) return;
        const msg = {
            off: 'Off.',
            theme: 'Album colors only apply in the Normal theme.',
            idle: window.SpotifyAccount && SpotifyAccount.connected
                ? 'Spotify is connected, but nothing is playing on your account right now (checked every few seconds).'
                : 'Spotify isn’t connected, so the app can’t see what the Spotify app is playing. Open Sounds → Connect Spotify.',
            unreadable: 'Couldn’t read this cover’s colors.'
        }[reason];
        if (msg) { el.textContent = msg; return; }
        const dots = pal ? `<span class="album-dot" style="background:${pal.primary}"></span><span class="album-dot" style="background:${pal.secondary}"></span>` : '';
        el.innerHTML = `${dots}Matching <b>${this._esc(src.label || 'what’s playing')}</b>`;
    },

    // Picks the colour that covers the most of the cover (not merely the
    // loudest pixel), keeping its hue and saturation and only adjusting
    // lightness enough to read on the dark UI. Black-and-white covers stay
    // neutral instead of being pushed into a colour they don't have.
    _extractPalette(url) {
        this._paletteCache = this._paletteCache || {};
        if (this._paletteCache[url]) return Promise.resolve(this._paletteCache[url]);
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                try {
                    const N = 48, cv = document.createElement('canvas');
                    cv.width = cv.height = N;
                    const ctx = cv.getContext('2d', { willReadFrequently: true });
                    ctx.drawImage(img, 0, 0, N, N);
                    const px = ctx.getImageData(0, 0, N, N).data;
                    const BINS = 24;
                    const bins = Array.from({ length: BINS }, () => ({ w: 0, x: 0, y: 0, s: 0, l: 0 }));
                    let chroma = 0, total = 0, lumSum = 0;
                    for (let i = 0; i < px.length; i += 4) {
                        const [h, s, l] = this._rgbToHsl(px[i], px[i + 1], px[i + 2]);
                        total++; lumSum += l;
                        // Dark areas count (a night-sky cover *is* that blue), but only
                        // when clearly coloured — very dark pixels have unreliable hue.
                        if (l > 0.92 || l < 0.05 || s < (l < 0.15 ? 0.3 : 0.16)) continue;
                        chroma++;
                        const b = bins[Math.floor(h / (360 / BINS)) % BINS];
                        const w = 0.5 + s;
                        b.w += w; b.s += s * w; b.l += l * w;
                        b.x += Math.cos(h * Math.PI / 180) * w; b.y += Math.sin(h * Math.PI / 180) * w;
                    }
                    let pal;
                    if (chroma / total < 0.06) {
                        pal = { primary: 'hsl(220 8% 74%)', secondary: `hsl(220 6% ${Math.round(Math.min(0.5, Math.max(0.3, lumSum / total)) * 100)}%)` };
                    } else {
                        const score = i => bins[(i + BINS - 1) % BINS].w * 0.5 + bins[i].w + bins[(i + 1) % BINS].w * 0.5;
                        const group = i => {
                            const g = { w: 0, x: 0, y: 0, s: 0, l: 0 };
                            [-1, 0, 1].forEach(d => { const b = bins[(i + d + BINS) % BINS]; for (const k in g) g[k] += b[k]; });
                            return { h: (Math.atan2(g.y, g.x) * 180 / Math.PI + 360) % 360, s: g.s / g.w, l: g.l / g.w, score: score(i) };
                        };
                        const order = [...bins.keys()].sort((a, b) => score(b) - score(a));
                        const main = group(order[0]);
                        const gap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
                        const otherIdx = order.find(i => bins[i].w > 0 && gap(group(i).h, main.h) >= 40 && score(i) >= main.score * 0.15);
                        const other = otherIdx != null ? group(otherIdx) : { ...main, l: main.l * 0.7 };
                        const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
                        // Lifting a dark colour to a readable lightness makes it look
                        // more saturated than the cover, so give back some saturation.
                        const lift = (c, lMin, lMax, sMin, sMax) => {
                            const l = clamp(c.l, lMin, lMax);
                            const s = clamp(c.s * (1 - Math.max(0, l - c.l) * 0.9), sMin, sMax);
                            return this._hsl(c.h, s, l);
                        };
                        pal = {
                            primary: lift(main, 0.54, 0.7, 0.26, 0.68),
                            secondary: lift(other, 0.35, 0.55, 0.22, 0.7)
                        };
                    }
                    this._paletteCache[url] = pal;
                    resolve(pal);
                } catch (e) { reject(e); }
            };
            img.onerror = () => reject(new Error('image failed to load'));
            img.src = url;
        });
    },

    _rgbToHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
        if (max === min) return [0, 0, l];
        const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return [h * 60, s, l];
    },

    _hsl(h, s, l) { return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`; },

    _applyAlbumPalette(p, url) {
        const b = document.body;
        const back = document.getElementById('album-backdrop');
        clearTimeout(this._albumOffTimer);
        clearTimeout(this._albumSwapTimer);
        const base = this.state.accents[this.state.settings.accent] || '#ff6b6b';
        if (p) {
            if (!b.classList.contains('album-mode')) {
                // Start the transition from the current accent, not from black.
                b.style.setProperty('--album-accent', base);
                b.style.setProperty('--album-2', base);
                void b.offsetWidth;
                b.classList.add('album-mode');
            }
            requestAnimationFrame(() => {
                b.style.setProperty('--album-accent', p.primary);
                b.style.setProperty('--album-2', p.secondary);
            });
            if (url) b.style.setProperty('--album-cover', `url("${url}")`);
            // The cover itself, blurred, behind everything: unmistakably "this album".
            if (back && url) {
                back.classList.remove('show');
                this._albumSwapTimer = setTimeout(() => {
                    back.style.backgroundImage = `url("${url}")`;
                    back.classList.add('show');
                }, back.style.backgroundImage ? 450 : 0);
            }
        } else if (b.classList.contains('album-mode')) {
            b.style.setProperty('--album-accent', base);
            b.style.setProperty('--album-2', base);
            if (back) back.classList.remove('show');
            this._albumOffTimer = setTimeout(() => {
                if (this._albumApplied) return;
                b.classList.remove('album-mode');
                b.style.removeProperty('--album-cover');
                if (back) back.style.backgroundImage = '';
            }, 1500);
        }
    },

    // ===================================
    // INTERFACE SOUNDS — a few very short tones from one chord (C–E–G), so the
    // app has a single sonic identity. Quiet, under 200 ms, and optional
    // (Settings › Interface sounds). Every sound accompanies a visible change.
    // ===================================
    // Soft two-bell chime at 5 minutes left. Independent of interface sounds,
    // switchable in Settings.
    fiveMinuteChime() {
        if (this.state.settings.fiveMinChime === false) return;
        try {
            if (!this.toneCtx) this.toneCtx = new (window.AudioContext || window.webkitAudioContext)();
            if (this.toneCtx.state === 'suspended') this.toneCtx.resume();
            const ctx = this.toneCtx, t = ctx.currentTime;
            const bell = (freq, at) => {
                // Fundamental + a quiet inharmonic partial = small bell, long gentle decay.
                [[1, 0.09], [2.76, 0.025]].forEach(([mul, gain]) => {
                    const o = ctx.createOscillator(), g = ctx.createGain();
                    o.type = 'sine';
                    o.frequency.setValueAtTime(freq * mul, t + at);
                    g.gain.setValueAtTime(0.0001, t + at);
                    g.gain.exponentialRampToValueAtTime(gain, t + at + 0.012);
                    g.gain.exponentialRampToValueAtTime(0.0001, t + at + (mul === 1 ? 1.6 : 0.6));
                    o.connect(g).connect(ctx.destination);
                    o.start(t + at); o.stop(t + at + 1.7);
                });
            };
            bell(659.25, 0);      // E5
            bell(987.77, 0.28);   // B5
        } catch (e) { /* audio is never essential */ }
    },

    uiSound(name) {
        if (this.state.settings.uiSounds === false) return;
        try {
            if (!this.toneCtx) this.toneCtx = new (window.AudioContext || window.webkitAudioContext)();
            if (this.toneCtx.state === 'suspended') this.toneCtx.resume();
            const ctx = this.toneCtx, t = ctx.currentTime;
            const blip = (freq, at, dur, gain, type = 'sine') => {
                const o = ctx.createOscillator(), g = ctx.createGain();
                o.type = type;
                o.frequency.setValueAtTime(freq, t + at);
                g.gain.setValueAtTime(0.0001, t + at);
                g.gain.exponentialRampToValueAtTime(gain, t + at + 0.006);
                g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
                o.connect(g).connect(ctx.destination);
                o.start(t + at); o.stop(t + at + dur + 0.02);
            };
            const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5;
            switch (name) {
                case 'tap':    blip(C6, 0, 0.045, 0.03, 'triangle'); break;
                case 'select': blip(G5, 0, 0.07, 0.045); break;
                case 'start':  blip(C5, 0, 0.09, 0.05); blip(G5, 0.07, 0.13, 0.05); break;
                case 'pause':  blip(G5, 0, 0.09, 0.045); blip(C5, 0.07, 0.13, 0.045); break;
                case 'on':     blip(C6, 0, 0.06, 0.04); break;
                case 'off':    blip(E5, 0, 0.06, 0.04); break;
                case 'page': {
                    const len = Math.round(ctx.sampleRate * 0.17);
                    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
                    const d = buf.getChannelData(0);
                    for (let i = 0; i < len; i++) {
                        const x = i / len;
                        d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * x) * (1 - x);
                    }
                    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
                    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.6; g.gain.value = 0.07;
                    src.connect(f).connect(g).connect(ctx.destination); src.start(t);
                    break;
                }
            }
        } catch (e) { /* audio is never essential */ }
    },

    // Sliding pill behind the active item of a segmented control.
    _moveIndicator(container) {
        if (!container) return;
        let ind = container.querySelector(':scope > .seg-indicator');
        if (!ind) {
            ind = document.createElement('span');
            ind.className = 'seg-indicator';
            ind.setAttribute('aria-hidden', 'true');
            container.prepend(ind);
            container.classList.add('has-indicator');
        }
        const active = container.querySelector(':scope > .active');
        if (!active || !active.offsetWidth) { ind.style.opacity = '0'; return; }
        ind.style.opacity = '1';
        ind.style.width = `${active.offsetWidth}px`;
        ind.style.height = `${active.offsetHeight}px`;
        ind.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
    },

    _syncIndicators() {
        this._moveIndicator(document.querySelector('.tabs'));
        this._moveIndicator(document.querySelector('.mode-selector'));
    },

    // ===================================
    // CAT DASH — optional focus warm-up mini-game, opt-in via Settings > Cat Game.
    // A tiny canvas endless-runner: jump the distraction icons, get a fast reset
    // before diving into a session. Entirely decoupled from the timer.
    // ===================================
    openCatGame() {
        const modal = document.getElementById('cat-game-modal');
        if (!modal) return;
        modal.style.display = 'flex';

        const best = parseInt(localStorage.getItem('pomodoro_catgame_best'), 10) || 0;
        const bestEl = document.getElementById('cat-game-best');
        if (bestEl) bestEl.textContent = best;
        const scoreEl = document.getElementById('cat-game-score');
        if (scoreEl) scoreEl.textContent = '0';

        this._catGameReset();
        this._catGameShowOverlay('ready');
    },

    closeCatGame() {
        const modal = document.getElementById('cat-game-modal');
        if (modal) modal.style.display = 'none';
        this._catGameStop();
    },

    _catGameShowOverlay(state) {
        const overlay = document.getElementById('cat-game-overlay');
        if (!overlay) return;
        const best = parseInt(localStorage.getItem('pomodoro_catgame_best'), 10) || 0;

        if (state === 'ready') {
            overlay.innerHTML = `
                <p class="cat-game-overlay-title">Tap, click, or press Space to jump</p>
                <button class="btn-cat-game-start" id="btn-cat-game-start">▶ Start</button>`;
        } else {
            const g = this._catGame;
            const score = g ? g.score : 0;
            overlay.innerHTML = `
                <p class="cat-game-overlay-title">Game Over 🐾</p>
                <p class="cat-game-overlay-score">Score: ${score}${score >= best && score > 0 ? ' — New Best! 🎉' : ` · Best: ${best}`}</p>
                <button class="btn-cat-game-start" id="btn-cat-game-start">↻ Play Again</button>`;
        }
        overlay.style.display = 'flex';

        const btn = document.getElementById('btn-cat-game-start');
        if (btn) btn.addEventListener('click', () => {
            // "Play Again" needs a clean slate — the old game object still has
            // last run's score and, worse, the obstacle that just killed the cat.
            if (state === 'over') this._catGameReset();
            this._catGameStart();
        });
    },

    // (Re)builds the canvas + game state. Called every time the modal opens, so
    // sizing always matches the canvas's current on-screen width.
    _catGameReset() {
        const canvas = document.getElementById('cat-game-canvas');
        if (!canvas) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssW = canvas.clientWidth || 480, cssH = 220;
        canvas.width = cssW * dpr;
        canvas.height = cssH * dpr;
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const styles = getComputedStyle(document.body);
        let accent = styles.getPropertyValue('--mode-accent').trim();
        if (!accent || accent.startsWith('var(')) accent = styles.getPropertyValue('--accent').trim();

        const groundY = cssH - 34;
        this._catGame = {
            canvas, ctx, cssW, cssH, accent: accent || '#ff6b6b',
            groundY, catY: groundY, catVy: 0, catX: 46, jumping: false,
            obstacles: [], speed: 4.2, elapsed: 0,
            spawnTimer: 0, nextSpawn: 900,
            score: 0, running: false, raf: null, lastTs: null
        };
        this._catGameDrawFrame();
    },

    _catGameStart() {
        const g = this._catGame;
        if (!g) return;
        const overlay = document.getElementById('cat-game-overlay');
        if (overlay) overlay.style.display = 'none';
        g.running = true;
        g.lastTs = null;
        g.raf = requestAnimationFrame(ts => this._catGameLoop(ts));
    },

    _catGameJump() {
        const g = this._catGame;
        if (!g || !g.running || g.jumping) return;
        g.jumping = true;
        g.catVy = -9.2;
    },

    _catGameLoop(ts) {
        const g = this._catGame;
        if (!g || !g.running) return;
        if (g.lastTs == null) g.lastTs = ts;
        const dt = Math.min(32, ts - g.lastTs); // clamp so a backgrounded tab can't leap the cat through a wall
        g.lastTs = ts;
        const dtF = dt / 16.6667; // normalize physics to ~60fps steps

        const gravity = 0.55;
        g.catVy += gravity * dtF;
        g.catY += g.catVy * dtF;
        if (g.catY >= g.groundY) { g.catY = g.groundY; g.catVy = 0; g.jumping = false; }

        g.elapsed += dt;
        g.speed = Math.min(9.5, 4.2 + g.elapsed / 4000);

        g.spawnTimer += dt;
        if (g.spawnTimer >= g.nextSpawn) {
            g.spawnTimer = 0;
            g.nextSpawn = Math.max(430, 750 + Math.random() * 650 - (g.speed - 4.2) * 30);
            const icons = ['📱', '🛋️', '🍿'];
            g.obstacles.push({ x: g.cssW + 10, icon: icons[Math.floor(Math.random() * icons.length)], cleared: false });
        }

        const catBox = { x: g.catX - 12, y: g.catY - 24, w: 30, h: 26 };
        for (let i = g.obstacles.length - 1; i >= 0; i--) {
            const o = g.obstacles[i];
            o.x -= g.speed * dtF;
            if (!o.cleared && o.x < g.catX) { o.cleared = true; g.score += 10; }
            const oBox = { x: o.x - 11, y: g.groundY - 22, w: 24, h: 24 };
            if (this._catGameCollide(catBox, oBox)) { this._catGameOver(); return; }
            if (o.x < -20) g.obstacles.splice(i, 1);
        }

        g.score += dtF * 0.12; // slow trickle for survival time, on top of the +10 per clear

        this._catGameDrawFrame();
        const scoreEl = document.getElementById('cat-game-score');
        if (scoreEl) scoreEl.textContent = Math.floor(g.score);

        g.raf = requestAnimationFrame(t => this._catGameLoop(t));
    },

    _catGameCollide(a, b) {
        return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    },

    _catGameOver() {
        const g = this._catGame;
        if (!g) return;
        g.running = false;
        if (g.raf) cancelAnimationFrame(g.raf);
        g.score = Math.floor(g.score);

        const best = parseInt(localStorage.getItem('pomodoro_catgame_best'), 10) || 0;
        if (g.score > best) localStorage.setItem('pomodoro_catgame_best', String(g.score));
        const bestEl = document.getElementById('cat-game-best');
        if (bestEl) bestEl.textContent = Math.max(g.score, best);

        this._catGameShowOverlay('over');
    },

    _catGameStop() {
        const g = this._catGame;
        if (g && g.raf) cancelAnimationFrame(g.raf);
        if (g) g.running = false;
    },

    _catGameDrawFrame() {
        const g = this._catGame;
        if (!g) return;
        const { ctx, cssW, cssH, groundY } = g;

        // Opaque fill, not clearRect — the modal card is semi-transparent glass,
        // so a cleared canvas lets the blurred page behind it show through.
        ctx.fillStyle = '#0c1120';
        ctx.fillRect(0, 0, cssW, cssH);

        ctx.strokeStyle = 'rgba(255,255,255,0.15)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, groundY + 2);
        ctx.lineTo(cssW, groundY + 2);
        ctx.stroke();

        ctx.textBaseline = 'alphabetic';
        ctx.font = '28px sans-serif';
        ctx.save();
        ctx.translate(g.catX, g.catY);
        if (g.jumping) ctx.rotate(-0.08);
        ctx.fillText('🐱', -14, 4);
        ctx.restore();

        ctx.font = '22px sans-serif';
        g.obstacles.forEach(o => ctx.fillText(o.icon, o.x - 11, groundY + 2));
    },

	// Paints the progress arc with the current phase colour, fading along its length
	// so the ring reads as a sweep rather than a flat band.
	updateRingGradient() {
		const grad = document.getElementById('timer-grad');
		const progressEl = document.getElementById('timer-progress');
		const glowEl = document.getElementById('timer-glow');
		if (!grad || !progressEl) return;

		const styles = getComputedStyle(document.body);
		let accent = styles.getPropertyValue('--mode-accent').trim();
		// Older engines hand back the unsubstituted var() — fall back to the raw accent.
		if (!accent || accent.startsWith('var(')) accent = styles.getPropertyValue('--accent').trim();
		if (!accent) return;

		const stops = grad.querySelectorAll('stop');
		if (stops[0]) { stops[0].setAttribute('stop-color', accent); stops[0].setAttribute('stop-opacity', '0.55'); }
		if (stops[1]) { stops[1].setAttribute('stop-color', accent); stops[1].setAttribute('stop-opacity', '1'); }

		progressEl.setAttribute('stroke', 'url(#timer-grad)');
		if (glowEl) glowEl.setAttribute('stroke', 'url(#timer-grad)');
	},

	};

app.init();
